#!/usr/bin/env node
// Shrinking Big Data CLI: shrink files on your computer, upload them, or squeeze a bucket that is already full.
// Run `node scripts/shrink.mjs --help` for everything it can do.
//
// Images need `sharp` (installed with `npm install`). Video and audio need ffmpeg on your PATH (optional).
// Everything else uses Node's built-in gzip.

import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { gzipSync } from "node:zlib"

import { classify, extOf, fitSize, formatBytes, parseBytes, withExt } from "../shared/shrink.js"
import { DEFAULT_BUCKET, bucketSql, usageSql } from "../shared/storage-sql.js"

const HELP = `
Shrinking Big Data: make files small before they go to Supabase.

  Shrink files or folders (originals are never touched; results go to ./shrunk):
    node scripts/shrink.mjs photos/ report.json clip.mov

  Shrink and upload to a bucket:
    node scripts/shrink.mjs photos/ --upload --bucket images --prefix gallery/

  Squeeze images already in a bucket (keeps every path, so links in your database still work):
    node scripts/shrink.mjs --squeeze images              dry run: shows what it would save
    node scripts/shrink.mjs --squeeze images --apply      does it (originals are backed up first)

  Print SQL:
    node scripts/shrink.mjs --sql [--bucket images --max-size 1MB --private --who own-folder]
    node scripts/shrink.mjs --usage-sql                   where your 1 GB is going

Options
  --out <dir>         Where shrunk files go (default: shrunk)
  --format <f>        webp (default), avif or jpeg
  --quality <0-100>   Image quality (default 80)
  --max-side <px>     Longest side of images (default 1920, 0 = keep) and videos (default 1280)
  --target <size>     Size budget per image, e.g. 300kb: quality, then size, go down until it fits
  --no-gzip           Don't gzip text files (json, csv, svg, ...)
  --no-media          Don't re-encode video/audio even if ffmpeg is installed
  --prefix <folder/>  Folder inside the bucket (upload and squeeze)
  --upsert            Overwrite files that already exist in the bucket (upload)

Supabase settings come from the environment or a .env file:
  SUPABASE_URL=https://xxxx.supabase.co
  SUPABASE_KEY=...      the anon/publishable key is enough to upload if your bucket policy allows it;
                        --squeeze needs the secret (service_role) key. Never commit it or put it in a website.
`

// ------------------------------------------------------------------ args

function parseArgs(argv) {
  const flags = { _: [] }
  const takesValue = new Set(["out", "format", "quality", "max-side", "target", "bucket", "prefix", "squeeze", "max-size", "who", "mime-types"])
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith("--")) {
      flags._.push(a)
      continue
    }
    const [k, inline] = a.slice(2).split(/=(.*)/s)
    if (takesValue.has(k)) flags[k] = inline ?? argv[++i]
    else flags[k] = true
  }
  return flags
}

const args = parseArgs(process.argv.slice(2))
const log = (...m) => console.log(...m)
const fail = (msg) => {
  console.error(`\n  ✖ ${msg}\n`)
  process.exitCode = 1
}

const opts = {
  format: ["webp", "avif", "jpeg"].includes(args.format) ? args.format : "webp",
  quality: clamp(Number(args.quality ?? 80), 1, 100),
  maxSide: args["max-side"] === undefined ? 1920 : Math.max(0, Number(args["max-side"]) || 0),
  maxBytes: parseBytes(args.target),
  gzip: !args["no-gzip"],
  media: !args["no-media"],
  minSavings: 0.1,
}
/** Videos: 1280px on the longest side unless --max-side is given. Plenty for a phone or a laptop screen. */
opts.videoSide = args["max-side"] === undefined || !opts.maxSide ? 1280 : opts.maxSide

function clamp(n, lo, hi) {
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : hi
}

// ------------------------------------------------------------------ shrinkers

let sharpModule
async function getSharp() {
  if (sharpModule !== undefined) return sharpModule
  try {
    sharpModule = (await import("sharp")).default
  } catch {
    sharpModule = null
  }
  return sharpModule
}

let ffmpegFound
function hasFfmpeg() {
  if (ffmpegFound === undefined) ffmpegFound = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0
  return ffmpegFound
}

const outExt = () => (opts.format === "jpeg" ? "jpg" : opts.format)
const mimeOf = { webp: "image/webp", avif: "image/avif", jpg: "image/jpeg", mp4: "video/mp4", m4a: "audio/mp4", gz: "application/gzip" }

async function encodeImage(sharp, buf, { animated = false } = {}) {
  const meta = await sharp(buf, { animated }).metadata()
  let { width, height } = fitSize(meta.width || 0, meta.pageHeight || meta.height || 0, opts.maxSide)
  let quality = opts.quality
  const run = () => {
    let img = sharp(buf, { animated }).rotate().resize({ width, height, fit: "inside", withoutEnlargement: true })
    if (opts.format === "avif" && !animated) img = img.avif({ quality: Math.round(quality * 0.75), effort: 4 })
    else if (opts.format === "jpeg" && !animated) img = img.flatten({ background: "#fff" }).jpeg({ quality, mozjpeg: true })
    else img = img.webp({ quality, effort: 5 })
    return img.toBuffer()
  }
  let out = await run()
  for (let step = 0; opts.maxBytes && out.length > opts.maxBytes && step < 16; step++) {
    if (quality > 50) quality = Math.max(50, quality - 10)
    else if (Math.max(width, height) > 160) ((width = Math.round(width * 0.85)), (height = Math.round(height * 0.85)))
    else break
    out = await run()
  }
  const ext = animated ? "webp" : outExt()
  return { buf: out, ext, type: mimeOf[ext], note: `${width}×${height} ${ext.toUpperCase()} q${quality}` }
}

function ffmpeg(input, ext, kind) {
  const dir = path.join(tmpdir(), `sbd-${process.pid}-${Date.now()}`)
  mkdirSync(dir, { recursive: true })
  const src = path.join(dir, `in.${extOf(input.name) || "bin"}`)
  const dst = path.join(dir, `out.${ext}`)
  writeFileSync(src, input.buf)
  const side = opts.videoSide
  const video = [
    "-vf",
    `scale='if(gt(iw,ih),min(${side},iw),-2)':'if(gt(iw,ih),-2,min(${side},ih))'`,
    "-c:v",
    "libx264",
    "-crf",
    "28",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-movflags",
    "+faststart",
  ]
  const audio = ["-vn", "-c:a", "aac", "-b:a", "96k"]
  const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", src, ...(kind === "audio" ? audio : video), dst], { stdio: ["ignore", "ignore", "pipe"] })
  try {
    if (r.status !== 0) throw new Error(String(r.stderr || "ffmpeg failed").trim().split("\n").pop())
    return readFileSync(dst)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * Shrinks one file held in memory.
 * @param {{ name: string, buf: Buffer, type?: string }} input
 * @param {{ keepName?: boolean, imagesOnly?: boolean }} [mode] keepName: same name (for squeeze); imagesOnly: skip text/other
 */
async function shrinkBuffer(input, mode = {}) {
  const kind = classify(input.name, input.type)
  const result = (buf, name, type, note) => ({ kind, buf, name, type, note, before: input.buf.length, after: buf.length, changed: buf !== input.buf })
  const keep = (note) => result(input.buf, input.name, input.type || "application/octet-stream", note)
  const better = (buf) => buf.length <= input.buf.length * (1 - opts.minSavings) || (opts.maxBytes && input.buf.length > opts.maxBytes && buf.length < input.buf.length)

  try {
    if (kind === "image" || kind === "gif") {
      const sharp = await getSharp()
      if (!sharp) return keep("needs sharp: run npm install")
      const out = await encodeImage(sharp, input.buf, { animated: kind === "gif" })
      if (!better(out.buf)) return keep("already well compressed")
      return result(out.buf, mode.keepName ? input.name : withExt(input.name, out.ext), out.type, out.note)
    }
    if (mode.imagesOnly) return keep("not an image")
    if (kind === "video" || kind === "audio") {
      if (!opts.media) return keep("media skipped (--no-media)")
      if (!hasFfmpeg()) return keep("install ffmpeg to shrink video/audio")
      const ext = kind === "audio" ? "m4a" : "mp4"
      const buf = ffmpeg(input, ext, kind)
      if (!better(buf)) return keep("already well compressed")
      return result(buf, withExt(input.name, ext), mimeOf[ext], kind === "audio" ? "AAC 96k" : `H.264 CRF 28, max ${opts.videoSide}px`)
    }
    if (kind === "packed") return keep("already compressed format")
    if (kind === "text" && !opts.gzip) return keep("gzip off")
    const gz = gzipSync(input.buf, { level: 9 })
    if (!better(gz)) return keep("gzip wouldn't save enough")
    return result(gz, `${input.name}.gz`, mimeOf.gz, "gzip")
  } catch (e) {
    return keep(`couldn't shrink: ${e.message}`)
  }
}

// ------------------------------------------------------------------ local files

function walk(target, root, out) {
  const st = statSync(target)
  if (st.isDirectory()) {
    for (const entry of readdirSync(target)) {
      if (entry.startsWith(".") || entry === "node_modules") continue
      walk(path.join(target, entry), root, out)
    }
  } else if (st.isFile()) {
    out.push({ abs: target, rel: path.relative(root, target) || path.basename(target) })
  }
}

function collect(inputs, outDir) {
  const files = []
  const outAbs = path.resolve(outDir)
  for (const input of inputs) {
    if (!existsSync(input)) {
      console.warn(`  ! not found: ${input}`)
      continue
    }
    const abs = path.resolve(input)
    walk(abs, statSync(abs).isDirectory() ? abs : path.dirname(abs), files)
  }
  return files.filter((f) => !f.abs.startsWith(outAbs + path.sep))
}

function row(name, before, after, note) {
  const pct = before ? Math.min(99, Math.round((1 - after / before) * 100)) : 0
  const saved = after < before ? `-${pct}%` : "  ="
  log(`  ${saved.padStart(5)}  ${formatBytes(before).padStart(9)} → ${formatBytes(after).padEnd(9)}  ${name}  ${note ? `· ${note}` : ""}`)
}

function summary(before, after, count) {
  const pct = before ? Math.min(99, Math.round((1 - after / before) * 100)) : 0
  log(`\n  ${count} file(s): ${formatBytes(before)} → ${formatBytes(after)}  (saved ${formatBytes(before - after)}, ${pct}%)`)
  if (before > after) {
    const gb = 1024 ** 3
    log(`  On the free plan's 1 GB, that's room for ~${Math.floor(gb / Math.max(1, after / count)).toLocaleString()} files like these instead of ~${Math.floor(gb / Math.max(1, before / count)).toLocaleString()}.`)
  }
}

async function shrinkLocal() {
  const outDir = args.out || "shrunk"
  const files = collect(args._, outDir)
  if (!files.length) return fail("No files found. Give me files or folders: node scripts/shrink.mjs photos/")
  if (!(await getSharp())) console.warn("  ! sharp isn't installed, so images will be kept as they are. Run: npm install")

  const upload = args.upload ? supabaseConfig() : null
  if (args.upload && !upload) return
  log(`\n  Shrinking ${files.length} file(s) → ${outDir}/${upload ? `, then uploading to "${upload.bucket}"` : ""}\n`)

  let before = 0
  let after = 0
  for (const f of files) {
    const r = await shrinkBuffer({ name: path.basename(f.rel), buf: readFileSync(f.abs) })
    const relOut = path.join(path.dirname(f.rel), r.name)
    const dest = path.join(outDir, relOut)
    mkdirSync(path.dirname(dest), { recursive: true })
    writeFileSync(dest, r.buf)
    before += r.before
    after += r.after
    row(relOut, r.before, r.after, r.note)
    if (upload) {
      const key = `${upload.prefix}${relOut.split(path.sep).join("/")}`
      const res = await storage(upload, "POST", `object/${upload.bucket}/${encodePath(key)}`, r.buf, { "content-type": r.type, "x-upsert": args.upsert ? "true" : "false" })
      log(res.ok ? `         ↑ uploaded ${key}` : `         ✖ upload failed: ${await errorText(res)}`)
      if (!res.ok) process.exitCode = 1
    }
  }
  summary(before, after, files.length)
  log(`  Shrunk copies are in ${path.resolve(outDir)} (your originals were not changed).\n`)
}

// ------------------------------------------------------------------ Supabase Storage (REST, no SDK needed)

function loadDotEnv() {
  if (!existsSync(".env")) return
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2")
  }
}

function keyRole(key) {
  if (key.startsWith("sb_secret_")) return "secret"
  if (key.startsWith("sb_publishable_")) return "publishable"
  try {
    return JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role || "unknown"
  } catch {
    return "unknown"
  }
}

function supabaseConfig(bucket = args.bucket) {
  loadDotEnv()
  const rawUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  if (!rawUrl || !key) return fail("Set SUPABASE_URL and SUPABASE_KEY (in your shell or a .env file). See --help.")
  if (!bucket) return fail("Which bucket? Add --bucket <name>.")
  let url
  try {
    url = new URL(/^https?:\/\//.test(rawUrl) ? rawUrl : `https://${rawUrl}`).origin
  } catch {
    return fail(`SUPABASE_URL doesn't look right: ${rawUrl}`)
  }
  let prefix = String(args.prefix || "").replace(/^\/+/, "")
  if (prefix && !prefix.endsWith("/")) prefix += "/"
  return { url, key: key.trim(), bucket, prefix, role: keyRole(key.trim()) }
}

const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/")

function storage(cfg, method, route, body, headers = {}) {
  return fetch(`${cfg.url}/storage/v1/${route}`, {
    method,
    headers: { apikey: cfg.key, authorization: `Bearer ${cfg.key}`, "cache-control": "max-age=31536000", ...headers },
    body,
  })
}

async function errorText(res) {
  const text = await res.text().catch(() => "")
  try {
    const j = JSON.parse(text)
    return `${res.status} ${j.message || j.error || text}`
  } catch {
    return `${res.status} ${text.slice(0, 200)}`
  }
}

async function listAll(cfg, prefix = cfg.prefix, out = []) {
  for (let offset = 0; ; offset += 100) {
    const res = await storage(cfg, "POST", `object/list/${cfg.bucket}`, JSON.stringify({ prefix, limit: 100, offset, sortBy: { column: "name", order: "asc" } }), {
      "content-type": "application/json",
    })
    if (!res.ok) throw new Error(`Couldn't list the bucket: ${await errorText(res)}`)
    const items = await res.json()
    for (const it of items) {
      const full = `${prefix}${it.name}`
      if (it.id === null) await listAll(cfg, `${full}/`, out) // a folder
      else out.push({ name: full, size: it.metadata?.size ?? 0, type: it.metadata?.mimetype || "" })
    }
    if (items.length < 100) return out
  }
}

async function squeeze() {
  const cfg = supabaseConfig(args.squeeze)
  if (!cfg) return
  if (cfg.role !== "secret" && cfg.role !== "service_role")
    log(`\n  ! SUPABASE_KEY is a ${cfg.role} key. Listing and replacing files usually needs the secret (service_role) key.`)
  if (!(await getSharp())) return fail("Squeezing images needs sharp. Run: npm install")

  log(`\n  ${args.apply ? "Squeezing" : "Dry run on"} bucket "${cfg.bucket}"${cfg.prefix ? ` / ${cfg.prefix}` : ""} …\n`)
  const all = await listAll(cfg)
  const images = all.filter((f) => classify(f.name, f.type) === "image")
  log(`  ${all.length} file(s), ${images.length} image(s) to check.\n`)

  const backupRoot = path.join("squeeze-backup", cfg.bucket)
  let before = 0
  let after = 0
  let changed = 0
  for (const f of images) {
    const res = await storage(cfg, "GET", `object/authenticated/${cfg.bucket}/${encodePath(f.name)}`)
    if (!res.ok) {
      log(`     ✖  ${f.name}: download failed (${await errorText(res)})`)
      continue
    }
    const buf = Buffer.from(await res.arrayBuffer())
    const r = await shrinkBuffer({ name: f.name, buf, type: f.type }, { keepName: true, imagesOnly: true })
    before += r.before
    after += r.after
    row(f.name, r.before, r.after, r.note)
    if (!r.changed) continue
    changed++
    if (!args.apply) continue

    // Back up the original before replacing it. Same path, new content type: links in your database keep working.
    const backup = path.join(backupRoot, ...f.name.split("/"))
    mkdirSync(path.dirname(backup), { recursive: true })
    writeFileSync(backup, buf)
    const put = await storage(cfg, "PUT", `object/${cfg.bucket}/${encodePath(f.name)}`, r.buf, { "content-type": r.type, "x-upsert": "true" })
    if (!put.ok) {
      log(`         ✖ replace failed: ${await errorText(put)}`)
      process.exitCode = 1
    }
  }
  summary(before, after, images.length)
  if (!args.apply && changed) log(`\n  Nothing was changed. Run again with --apply to replace ${changed} file(s). Originals are saved to ./${backupRoot} first.\n`)
  else if (args.apply && changed) log(`  Originals were backed up to ./${backupRoot}. Files kept their paths; only their content type changed.\n`)
  else log("")
}

// ------------------------------------------------------------------ main

async function main() {
  if (args.help || args.h) return log(HELP)
  if (args.sql) {
    return process.stdout.write(
      bucketSql({
        bucket: args.bucket || DEFAULT_BUCKET.bucket,
        isPublic: !args.private,
        maxSize: args["max-size"] ?? DEFAULT_BUCKET.maxSize,
        mimeTypes: args["mime-types"] ?? DEFAULT_BUCKET.mimeTypes,
        who: args.who || DEFAULT_BUCKET.who,
      }),
    )
  }
  if (args["usage-sql"]) return process.stdout.write(usageSql())
  if (args.squeeze) return squeeze()
  if (!args._.length) return log(HELP)
  return shrinkLocal()
}

main().catch((e) => fail(e.message))
