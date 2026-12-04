// Shrinking Big Data: make files small *before* they reach Supabase Storage.
//
// One file, no dependencies. Copy it into any web app (React, Vue, Svelte, plain JS).
// Everything runs in the user's browser: nothing is sent anywhere until you upload the result.
//
//   import { shrinkFile, uploadShrunk } from "./shrink.js"
//   const result = await shrinkFile(file)                    // { file, before, after, saved, kind, note }
//   await uploadShrunk(supabase, "images", "avatars/", file)  // shrink + upload in one call
//
// What happens to each kind of file:
//   photos and screenshots (png, jpg, bmp, webp, avif)  -> resized to fit, re-encoded as WebP (or AVIF / JPEG)
//   text-like files (json, csv, txt, svg, html, md, ...) -> gzip, saved as "name.ext.gz"
//   other files (pdf, exe, unknown)                      -> gzip only if that saves at least 10%
//   already-compressed files (zip, mp4, mp3, docx, ...)  -> kept as they are (use the CLI + ffmpeg for video)
// A result is never bigger than the original: if shrinking doesn't help, the original is returned.

/** Default options. Every one can be overridden per call. */
export const DEFAULTS = Object.freeze({
  /** Output image format: "webp" (best support), "avif" (smallest, Chrome/Firefox decode, few browsers encode) or "jpeg". */
  format: "webp",
  /** Image quality 0..1. 0.8 looks the same as the original to most eyes. */
  quality: 0.8,
  /** Longest side in pixels. 1920 is plenty for a full-screen photo; 512 for avatars; 0 = keep the size. */
  maxSide: 1920,
  /** Optional size budget in bytes for images (e.g. 300 * 1024). Quality, then dimensions, go down until it fits. */
  maxBytes: 0,
  /** gzip text-like files (json, csv, svg, ...). Remember to un-gzip them when you read them back (see readShrunk). */
  gzipText: true,
  /** Try gzip on unknown binaries too, kept only when it saves at least `minSavings`. */
  gzipOther: true,
  /** The smallest saving (0..1) worth changing a file for. */
  minSavings: 0.1,
})

const TEXT_EXT = new Set(
  "txt csv tsv json geojson ndjson md markdown html htm css js mjs cjs ts tsx jsx xml svg sql log yml yaml toml ini srt vtt rtf".split(" "),
)
/** Formats that are already compressed: gzip won't help, and re-encoding needs tools a browser doesn't have. */
const PACKED_EXT = new Set(
  "zip gz tgz 7z rar br zst xz bz2 mp4 m4v mov webm mkv avi mp3 m4a aac ogg oga opus flac wav docx xlsx pptx odt ods odp epub apk jar woff woff2 heic heif jxl".split(
    " ",
  ),
)
const IMAGE_EXT = new Set("png jpg jpeg jfif bmp webp avif tif tiff ico".split(" "))
const VIDEO_EXT = new Set("mp4 m4v mov webm mkv avi wmv flv".split(" "))
const AUDIO_EXT = new Set("mp3 m4a aac ogg oga opus flac wav wma".split(" "))
const MIME = { webp: "image/webp", avif: "image/avif", jpeg: "image/jpeg" }

// ------------------------------------------------------------------ small helpers (also used by the CLI)

export function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(String(name || ""))
  return m ? m[1].toLowerCase() : ""
}

/** "holiday.PNG" + "webp" -> "holiday.webp" */
export function withExt(name, ext) {
  const base = String(name || "file").replace(/\.[a-z0-9]+$/i, "")
  return `${base}.${ext}`
}

/**
 * What kind of file is this, for shrinking purposes?
 * @returns {"image"|"gif"|"text"|"video"|"audio"|"packed"|"other"}
 */
export function classify(name, type = "") {
  const ext = extOf(name)
  type = String(type || "").toLowerCase()
  if (ext === "gif" || type === "image/gif") return "gif"
  if (ext === "svg" || type === "image/svg+xml") return "text"
  if (IMAGE_EXT.has(ext) || (type.startsWith("image/") && !type.includes("heic") && !type.includes("heif"))) return "image"
  if (VIDEO_EXT.has(ext) || type.startsWith("video/")) return "video"
  if (AUDIO_EXT.has(ext) || type.startsWith("audio/")) return "audio"
  if (TEXT_EXT.has(ext) || type.startsWith("text/") || /json|xml|csv|javascript/.test(type)) return "text"
  if (PACKED_EXT.has(ext)) return "packed"
  return "other"
}

/** 1536 -> "1.5 KB", 5_400_000 -> "5.15 MB" */
export function formatBytes(n) {
  n = Number(n) || 0
  if (n < 1024) return `${n} B`
  const units = ["KB", "MB", "GB", "TB"]
  let i = -1
  do {
    n /= 1024
    i++
  } while (n >= 1024 && i < units.length - 1)
  return `${n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)} ${units[i]}`
}

/** "300kb" -> 307200, "1.5 MB" -> 1572864, "2048" -> 2048. Returns 0 for empty / invalid. */
export function parseBytes(input) {
  const m = /^\s*([\d.]+)\s*(b|kb|k|mb|m|gb|g)?\s*$/i.exec(String(input ?? ""))
  if (!m) return 0
  const n = parseFloat(m[1])
  const unit = (m[2] || "b").toLowerCase()[0]
  const mult = unit === "k" ? 1024 : unit === "m" ? 1024 ** 2 : unit === "g" ? 1024 ** 3 : 1
  return Math.round(n * mult) || 0
}

/** Width/height that fit inside maxSide on the longest side (never upscales). */
export function fitSize(width, height, maxSide) {
  if (!maxSide || (width <= maxSide && height <= maxSide)) return { width, height }
  const scale = maxSide / Math.max(width, height)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

// ------------------------------------------------------------------ browser: shrinking

/**
 * Shrinks one File/Blob in the browser.
 * @param {File|Blob} input
 * @param {Partial<typeof DEFAULTS> & { name?: string }} [options]
 * @returns {Promise<{ file: File, name: string, type: string, before: number, after: number, saved: number,
 *   ratio: number, kind: string, changed: boolean, note: string, width?: number, height?: number, gzip?: boolean }>}
 */
export async function shrinkFile(input, options = {}) {
  const o = { ...DEFAULTS, ...options }
  const name = o.name || input.name || "file"
  const original = input instanceof File ? input : new File([input], name, { type: input.type })
  const kind = classify(name, original.type)

  const keep = (note) => report(original, original, kind, note, false)

  try {
    if (kind === "image") {
      const out = await shrinkImage(original, o)
      if (out.blob.size <= original.size * (1 - o.minSavings) || (o.maxBytes && original.size > o.maxBytes && out.blob.size < original.size)) {
        const file = new File([out.blob], withExt(name, out.ext), { type: out.blob.type, lastModified: Date.now() })
        const note = `${out.width}×${out.height} ${out.ext.toUpperCase()} at ${Math.round(out.quality * 100)}%${out.fits === false ? " (still above your size budget)" : ""}`
        return { ...report(original, file, kind, note, true), width: out.width, height: out.height }
      }
      return keep("Already well compressed")
    }
    if (kind === "gif") return keep("GIF kept (animations would be lost). Convert to MP4/WebP with the CLI.")
    if (kind === "video" || kind === "audio") return keep(`${kind === "video" ? "Video" : "Audio"} kept. Use the CLI with ffmpeg to re-encode it.`)
    if (kind === "packed") return keep("Already compressed format")
    if ((kind === "text" && o.gzipText) || (kind === "other" && o.gzipOther)) {
      const gz = await gzip(original)
      if (gz.size <= original.size * (1 - o.minSavings)) {
        const file = new File([gz], `${name}.gz`, { type: "application/gzip", lastModified: Date.now() })
        return { ...report(original, file, kind, "gzip (read it back with readShrunk)", true), gzip: true }
      }
      return keep("gzip wouldn't save enough")
    }
    return keep("Left as is")
  } catch (e) {
    return keep(`Couldn't shrink: ${e?.message || e}`)
  }
}

/** Shrinks many files, a few at a time. onProgress(done, total, result) is called after each one. */
export async function shrinkFiles(files, options = {}, onProgress) {
  const list = Array.from(files)
  const results = new Array(list.length)
  let next = 0
  let done = 0
  const worker = async () => {
    while (next < list.length) {
      const i = next++
      results[i] = await shrinkFile(list[i], options)
      onProgress?.(++done, list.length, results[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, list.length) }, worker))
  return results
}

function report(original, file, kind, note, changed) {
  const before = original.size
  const after = file.size
  return {
    file,
    name: file.name,
    type: file.type || "application/octet-stream",
    before,
    after,
    saved: before - after,
    ratio: before ? after / before : 1,
    kind,
    changed,
    note,
  }
}

async function shrinkImage(file, o) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  try {
    let { width, height } = fitSize(bitmap.width, bitmap.height, o.maxSide)
    let quality = Math.min(1, Math.max(0.05, o.quality))
    let blob = await encode(bitmap, width, height, o.format, quality)
    if (!o.maxBytes) return { blob, width, height, quality, ext: extFromType(blob.type) }

    // Size budget: lower quality down to 0.5, then shrink dimensions by 15% a step.
    for (let step = 0; step < 16 && blob.size > o.maxBytes; step++) {
      if (quality > 0.5) quality = Math.max(0.5, quality - 0.1)
      else if (Math.max(width, height) > 160) ({ width, height } = { width: Math.round(width * 0.85), height: Math.round(height * 0.85) })
      else break
      blob = await encode(bitmap, width, height, o.format, quality)
    }
    return { blob, width, height, quality, ext: extFromType(blob.type), fits: blob.size <= o.maxBytes }
  } finally {
    bitmap.close?.()
  }
}

const extFromType = (type) => (type === "image/avif" ? "avif" : type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : "webp")

/** Encodes to the asked format, falling back to WebP, then JPEG, when the browser can't write it. */
async function encode(bitmap, width, height, format, quality) {
  const tried = [MIME[format] || MIME.webp, MIME.webp, MIME.jpeg].filter((t, i, a) => a.indexOf(t) === i)
  for (const type of tried) {
    const blob = await draw(bitmap, width, height, type, quality)
    if (blob && blob.type === type) return blob
  }
  throw new Error("This browser can't encode images")
}

async function draw(bitmap, width, height, type, quality) {
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(width, height) : Object.assign(document.createElement("canvas"), { width, height })
  const ctx = canvas.getContext("2d", { alpha: type !== MIME.jpeg })
  if (type === MIME.jpeg) {
    ctx.fillStyle = "#fff" // JPEG has no transparency
    ctx.fillRect(0, 0, width, height)
  }
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(bitmap, 0, 0, width, height)
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality })
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** gzip a Blob with the browser's built-in CompressionStream. */
export async function gzip(blob) {
  const stream = blob.stream().pipeThrough(new CompressionStream("gzip"))
  return new Response(stream).blob()
}

/** Reverse of gzip(). */
export async function gunzip(blob) {
  const stream = blob.stream().pipeThrough(new DecompressionStream("gzip"))
  return new Response(stream).blob()
}

/**
 * Reads a file you stored with this library. ".gz" files are un-gzipped; anything else is returned as is.
 * Pair it with supabase.storage.from(bucket).download(path):
 *   const { data } = await supabase.storage.from("docs").download("notes.json.gz")
 *   const text = await (await readShrunk(data, "notes.json.gz")).text()
 */
export async function readShrunk(blob, name = "") {
  const isGz = /\.gz$/i.test(name) || blob.type === "application/gzip"
  return isGz ? gunzip(blob) : blob
}

// ------------------------------------------------------------------ browser: upload to Supabase Storage

/**
 * Shrinks a file, then uploads it with supabase-js.
 * @param {import("@supabase/supabase-js").SupabaseClient} supabase
 * @param {string} bucket  e.g. "images"
 * @param {string} path    a folder ending in "/" (the new file name is added) or a full path
 * @param {File|Blob} file
 * @param {Partial<typeof DEFAULTS> & { upsert?: boolean, cacheControl?: string }} [options]
 * @returns {Promise<{ path: string, publicUrl: string, result: Awaited<ReturnType<typeof shrinkFile>> }>}
 */
export async function uploadShrunk(supabase, bucket, path, file, options = {}) {
  const result = await shrinkFile(file, options)
  let target = String(path || "")
  if (!target || target.endsWith("/")) target += result.name // "avatars/" -> "avatars/me.webp"
  else if (result.gzip) target = /\.gz$/i.test(target) ? target : `${target}.gz` // "data/notes.json" -> "data/notes.json.gz"
  else if (result.changed && extOf(target) !== extOf(result.name)) target = withExt(target, extOf(result.name)) // "me.png" -> "me.webp"

  const { data, error } = await supabase.storage.from(bucket).upload(target, result.file, {
    contentType: result.type,
    cacheControl: options.cacheControl ?? "31536000",
    upsert: options.upsert ?? false,
  })
  if (error) throw error
  const { data: pub } = supabase.storage.from(bucket).getPublicUrl(data.path)
  return { path: data.path, publicUrl: pub.publicUrl, result }
}
