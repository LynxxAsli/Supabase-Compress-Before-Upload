import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CloudUpload,
  Download,
  FileArchive,
  FileText,
  Film,
  ImageIcon,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { client, explainUploadError, inspectKey, normalizeUrl } from "@/lib/upload"
import { cn } from "@/lib/utils"
import { formatBytes, shrinkFile, type ShrinkResult } from "@shared/shrink.js"

type Settings = { format: "webp" | "avif" | "jpeg"; quality: number; maxSide: number; budgetKb: string; gzipText: boolean }
type Conn = { url: string; key: string; bucket: string; folder: string; upsert: boolean }
type UploadState = { state: "uploading" | "done" | "error"; message?: string; url?: string; path?: string }
type Item = { id: string; original: File; run: number; result?: ShrinkResult; before?: string; after?: string; upload?: UploadState; open?: boolean }

const SETTINGS_KEY = "sbd:settings"
const CONN_KEY = "sbd:conn"
const GB = 1024 ** 3
const DEFAULT_SETTINGS: Settings = { format: "webp", quality: 80, maxSide: 1920, budgetKb: "", gzipText: true }
const SIDES = [
  [0, "Keep"],
  [1920, "1920"],
  [1280, "1280"],
  [1024, "1024"],
  [512, "512"],
] as const

function load<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) || "{}") }
  } catch {
    return fallback
  }
}

const uid = () => Math.random().toString(36).slice(2, 10)
const isImage = (f: File) => f.type.startsWith("image/") && f.type !== "image/svg+xml"

function KindIcon({ kind, className }: { kind?: string; className?: string }) {
  const Icon = kind === "image" || kind === "gif" ? ImageIcon : kind === "text" ? FileText : kind === "video" || kind === "audio" ? Film : FileArchive
  return <Icon className={className} />
}

function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1 rounded-full bg-secondary p-1">
      {options.map(([v, text]) => (
        <button
          key={String(v)}
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "flex-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
            value === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

/** Drag the handle to compare the original (left) with the shrunk image (right). */
function Compare({ before, after }: { before: string; after: string }) {
  const [pos, setPos] = useState(50)
  return (
    <div className="relative overflow-hidden rounded-[16px] bg-secondary select-none">
      <img src={after} alt="Shrunk" className="block max-h-[60vh] w-full object-contain" />
      <img src={before} alt="Original" className="absolute inset-0 h-full w-full object-contain" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
      <span className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.25)]" style={{ left: `${pos}%` }} />
      <span className="pointer-events-none absolute top-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white">Original</span>
      <span className="pointer-events-none absolute top-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white">Shrunk</span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        onChange={(e) => setPos(Number(e.target.value))}
        aria-label="Compare original and shrunk"
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  )
}

function download(file: File) {
  const url = URL.createObjectURL(file)
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ShrinkPage() {
  const [settings, setSettings] = useState<Settings>(() => load(SETTINGS_KEY, DEFAULT_SETTINGS))
  const [conn, setConn] = useState<Conn>(() => load(CONN_KEY, { url: "", key: "", bucket: "images", folder: "", upsert: false }))
  const [items, setItems] = useState<Item[]>([])
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(() => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)), [settings])
  useEffect(() => localStorage.setItem(CONN_KEY, JSON.stringify(conn)), [conn])

  const options = useMemo(
    () => ({
      format: settings.format,
      quality: settings.quality / 100,
      maxSide: settings.maxSide,
      maxBytes: Math.round((parseFloat(settings.budgetKb) || 0) * 1024),
      gzipText: settings.gzipText,
    }),
    [settings],
  )

  /** Shrinks the given items with the current options, 3 at a time. Stale results (settings changed meanwhile) are dropped. */
  const runShrink = useCallback(
    async (targets: Item[]) => {
      const queue = [...targets]
      const work = async () => {
        for (let it = queue.shift(); it; it = queue.shift()) {
          const { id, run, original } = it
          const result = await shrinkFile(original, options)
          setItems((list) =>
            list.map((x) => {
              if (x.id !== id || x.run !== run) return x
              if (x.after) URL.revokeObjectURL(x.after)
              const after = result.changed && result.type.startsWith("image/") ? URL.createObjectURL(result.file) : undefined
              return { ...x, result, after, upload: undefined }
            }),
          )
        }
      }
      await Promise.all([work(), work(), work()])
    },
    [options],
  )

  // Settings changed: shrink everything again (after a short pause, so dragging the slider stays smooth).
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false
      return
    }
    const t = setTimeout(() => {
      const next = itemsRef.current.map((x) => ({ ...x, run: x.run + 1, result: undefined }))
      setItems(next)
      runShrink(next)
    }, 350)
    return () => clearTimeout(t)
  }, [runShrink])

  const add = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => f.size > 0)
      if (!list.length) return
      const fresh: Item[] = list.map((original) => ({ id: uid(), original, run: 0, before: isImage(original) ? URL.createObjectURL(original) : undefined }))
      setItems((xs) => [...fresh, ...xs])
      runShrink(fresh)
    },
    [runShrink],
  )

  // Paste images straight from the clipboard.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files || [])
      if (files.length) add(files.map((f, n) => (f.name === "image.png" ? new File([f], `pasted-${Date.now()}-${n}.png`, { type: f.type }) : f)))
    }
    window.addEventListener("paste", onPaste)
    return () => window.removeEventListener("paste", onPaste)
  }, [add])

  // Free object URLs when leaving the page.
  useEffect(
    () => () =>
      itemsRef.current.forEach((x) => {
        if (x.before) URL.revokeObjectURL(x.before)
        if (x.after) URL.revokeObjectURL(x.after)
      }),
    [],
  )

  const remove = (id: string) =>
    setItems((xs) =>
      xs.filter((x) => {
        if (x.id !== id) return true
        if (x.before) URL.revokeObjectURL(x.before)
        if (x.after) URL.revokeObjectURL(x.after)
        return false
      }),
    )
  const clear = () => itemsRef.current.forEach((x) => remove(x.id))
  const toggle = (id: string) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, open: !x.open } : x)))

  const done = items.filter((x) => x.result)
  const busy = items.length - done.length
  const before = done.reduce((s, x) => s + x.result!.before, 0)
  const after = done.reduce((s, x) => s + x.result!.after, 0)
  const pct = before ? Math.min(99, Math.round((1 - after / before) * 100)) : 0

  const url = normalizeUrl(conn.url)
  const keyCheck = conn.key ? inspectKey(conn.key) : null
  const canUpload = !!url && !!keyCheck?.ok && !!conn.bucket.trim() && done.length > 0 && !busy

  const uploadAll = async () => {
    if (!canUpload || !url) return
    setUploading(true)
    const sb = client(url, conn.key.trim())
    const bucket = conn.bucket.trim()
    let folder = conn.folder.trim().replace(/^\/+/, "")
    if (folder && !folder.endsWith("/")) folder += "/"
    let ok = 0
    for (const it of itemsRef.current.filter((x) => x.result && x.upload?.state !== "done")) {
      const r = it.result!
      const path = `${folder}${r.name}`
      setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, upload: { state: "uploading" } } : x)))
      const { data, error } = await sb.storage.from(bucket).upload(path, r.file, { contentType: r.type, upsert: conn.upsert, cacheControl: "31536000" })
      const upload: UploadState = error
        ? { state: "error", message: explainUploadError(error.message, bucket) }
        : { state: "done", path: data.path, url: sb.storage.from(bucket).getPublicUrl(data.path).data.publicUrl }
      if (!error) ok++
      setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, upload } : x)))
    }
    setUploading(false)
    if (ok) toast.success(`Uploaded ${ok} file${ok === 1 ? "" : "s"} to “${bucket}”`)
  }

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings((s) => ({ ...s, [k]: v }))

  return (
    <div className="mx-auto max-w-6xl px-5 pt-8">
      <div className="rise mb-8">
        <p className="eyebrow" style={{ "--i": 0 } as CSSProperties}>
          Shrink
        </p>
        <h1 className="mt-2 text-4xl font-semibold sm:text-5xl" style={{ "--i": 1 } as CSSProperties}>
          Drop big files. Get small ones.
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground" style={{ "--i": 2 } as CSSProperties}>
          Everything happens in this browser tab: your files are not sent anywhere unless you press Upload, and then only to your own Supabase project.
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* Drop zone */}
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              add(e.dataTransfer.files)
            }}
            className={cn(
              "hatch flex flex-col items-center justify-center gap-3 rounded-[26px] border-2 border-dashed px-6 py-12 text-center transition-colors",
              dragging ? "border-foreground" : "border-transparent hover:border-foreground/30",
            )}
          >
            <span className="grid size-14 place-items-center rounded-full bg-card shadow-sm">
              <Upload className="size-6" />
            </span>
            <span className="font-heading text-lg font-semibold">Drop files here, click to choose, or paste an image</span>
            <span className="text-sm text-muted-foreground">Photos and screenshots → WebP · JSON, CSV, SVG, text → gzip · many files at once</span>
          </button>
          <input ref={input} type="file" multiple hidden onChange={(e) => (e.target.files && add(e.target.files), (e.target.value = ""))} />

          {/* Totals */}
          {items.length > 0 && (
            <div className="panel flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
              <div>
                <p className="text-xs font-semibold text-muted-foreground">Before</p>
                <p className="font-heading text-xl font-semibold">{formatBytes(before)}</p>
              </div>
              <ArrowRight className="size-4 text-muted-foreground" />
              <div>
                <p className="text-xs font-semibold text-muted-foreground">After</p>
                <p className="font-heading text-xl font-semibold">{formatBytes(after)}</p>
              </div>
              <Badge variant={pct > 0 ? "ok" : "secondary"} className="text-sm">
                {pct > 0 ? `−${pct}%` : "no change"}
              </Badge>
              {after > 0 && before > after && (
                <p className="text-sm text-muted-foreground">
                  1 GB fits <b className="text-foreground">~{Math.floor(GB / (after / done.length)).toLocaleString()}</b> of these instead of ~
                  {Math.floor(GB / (before / done.length)).toLocaleString()}
                </p>
              )}
              <div className="ml-auto flex gap-2">
                {busy > 0 && (
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> {busy} left
                  </span>
                )}
                <Button size="sm" variant="secondary" disabled={!done.length || busy > 0} onClick={() => done.forEach((x, n) => setTimeout(() => download(x.result!.file), n * 250))}>
                  <Download /> All
                </Button>
                <Button size="sm" variant="ghost" onClick={clear} aria-label="Remove all files">
                  <Trash2 />
                </Button>
              </div>
            </div>
          )}

          {/* Files */}
          <ul className="flex flex-col gap-2">
            {items.map((x) => {
              const r = x.result
              const saved = r && r.before ? Math.min(99, Math.round((1 - r.after / r.before) * 100)) : 0
              const canCompare = !!(x.before && x.after)
              return (
                <li key={x.id} className="soft-card p-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-[12px] bg-secondary">
                      {x.after || x.before ? (
                        <img src={x.after || x.before} alt="" className="size-full object-cover" />
                      ) : (
                        <KindIcon kind={r?.kind} className="size-5 text-muted-foreground" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold" title={r?.name || x.original.name}>
                        {r?.name || x.original.name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {!r ? (
                          <span className="inline-flex items-center gap-1">
                            <Loader2 className="size-3 animate-spin" /> Shrinking…
                          </span>
                        ) : (
                          <>
                            {formatBytes(r.before)} → <b className="text-foreground">{formatBytes(r.after)}</b> · {r.note}
                          </>
                        )}
                      </p>
                      {x.upload && (
                        <p
                          className={cn(
                            "mt-0.5 flex items-center gap-1 truncate text-xs",
                            x.upload.state === "error" ? "text-bad" : x.upload.state === "done" ? "text-ok" : "text-muted-foreground",
                          )}
                        >
                          {x.upload.state === "uploading" && <Loader2 className="size-3 animate-spin" />}
                          {x.upload.state === "done" && <CheckCircle2 className="size-3" />}
                          {x.upload.state === "error" && <XCircle className="size-3" />}
                          {x.upload.state === "uploading" ? "Uploading…" : x.upload.state === "done" ? (
                            <a href={x.upload.url} target="_blank" rel="noreferrer" className="truncate hover:underline">
                              Uploaded: {x.upload.path}
                            </a>
                          ) : (
                            x.upload.message
                          )}
                        </p>
                      )}
                    </div>
                    {r && <Badge variant={r.changed ? "ok" : "secondary"}>{r.changed ? `−${saved}%` : "kept"}</Badge>}
                    <div className="flex">
                      {canCompare && (
                        <Button size="icon-sm" variant="ghost" onClick={() => toggle(x.id)} aria-label="Compare" aria-expanded={!!x.open}>
                          <ChevronDown className={cn("transition-transform", x.open && "rotate-180")} />
                        </Button>
                      )}
                      <Button size="icon-sm" variant="ghost" disabled={!r} onClick={() => r && download(r.file)} aria-label="Download">
                        <Download />
                      </Button>
                      <Button size="icon-sm" variant="ghost" onClick={() => remove(x.id)} aria-label="Remove">
                        <X />
                      </Button>
                    </div>
                  </div>
                  {x.open && canCompare && (
                    <div className="mt-3">
                      <Compare before={x.before!} after={x.after!} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>

        {/* Side panel */}
        <aside className="flex flex-col gap-4 lg:sticky lg:top-24">
          <div className="soft-card flex flex-col gap-4 p-5">
            <h2 className="text-lg font-semibold">Settings</h2>
            <div className="grid gap-2">
              <Label>Image format</Label>
              <Segmented
                label="Image format"
                value={settings.format}
                onChange={(v) => set("format", v)}
                options={[
                  ["webp", "WebP"],
                  ["avif", "AVIF"],
                  ["jpeg", "JPEG"],
                ]}
              />
              <p className="text-xs text-muted-foreground">
                WebP works everywhere. AVIF is smaller, but only some browsers can create it (falls back to WebP).
              </p>
            </div>
            <div className="grid gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="quality">Quality</Label>
                <span className="font-mono text-xs">{settings.quality}%</span>
              </div>
              <input id="quality" type="range" min={30} max={95} step={5} value={settings.quality} onChange={(e) => set("quality", Number(e.target.value))} className="accent-foreground" />
              <p className="text-xs text-muted-foreground">80 looks the same as the original to most people. 60 for thumbnails.</p>
            </div>
            <div className="grid gap-2">
              <Label>Longest side (px)</Label>
              <Segmented label="Longest side" value={settings.maxSide} onChange={(v) => set("maxSide", v)} options={SIDES} />
              <p className="text-xs text-muted-foreground">Phone photos are ~4000px. 1920 fills a laptop screen; 512 for avatars.</p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="budget">Size budget per image (KB, optional)</Label>
              <Input id="budget" inputMode="decimal" placeholder="e.g. 200" value={settings.budgetKb} onChange={(e) => set("budgetKb", e.target.value.replace(/[^\d.]/g, ""))} />
            </div>
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 accent-foreground" checked={settings.gzipText} onChange={(e) => set("gzipText", e.target.checked)} />
              <span>
                gzip text files <span className="text-muted-foreground">(JSON, CSV, SVG…). Saved as .gz; read them back with readShrunk().</span>
              </span>
            </label>
            <Button variant="ghost" size="sm" className="self-start" onClick={() => setSettings(DEFAULT_SETTINGS)}>
              Reset to defaults
            </Button>
          </div>

          <div className="soft-card flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Upload to Supabase</h2>
              <CloudUpload className="size-5 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground">
              Optional. Needs a bucket whose policy lets this key upload: get the SQL on{" "}
              <Link to="/setup" className="font-semibold text-foreground hover:underline">
                Set up → Bucket
              </Link>
              .
            </p>
            <div className="grid gap-1.5">
              <Label htmlFor="url">Project URL</Label>
              <Input id="url" placeholder="https://abcd.supabase.co" value={conn.url} onChange={(e) => setConn({ ...conn, url: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="key">Public key (anon / publishable)</Label>
              <Input id="key" type="password" autoComplete="off" placeholder="sb_publishable_… or eyJ…" value={conn.key} onChange={(e) => setConn({ ...conn, key: e.target.value })} />
              {keyCheck && <p className={cn("text-xs", keyCheck.ok ? "text-ok" : "text-bad")}>{keyCheck.message}</p>}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="grid gap-1.5">
                <Label htmlFor="bucket">Bucket</Label>
                <Input id="bucket" value={conn.bucket} onChange={(e) => setConn({ ...conn, bucket: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="folder">Folder</Label>
                <Input id="folder" placeholder="optional/" value={conn.folder} onChange={(e) => setConn({ ...conn, folder: e.target.value })} />
              </div>
            </div>
            <label className="flex items-center gap-2.5 text-sm">
              <input type="checkbox" className="accent-foreground" checked={conn.upsert} onChange={(e) => setConn({ ...conn, upsert: e.target.checked })} />
              Replace existing files with the same name
            </label>
            <Button disabled={!canUpload || uploading} onClick={uploadAll}>
              {uploading ? <Loader2 className="animate-spin" /> : <CloudUpload />}
              {done.length ? `Upload ${done.filter((x) => x.upload?.state !== "done").length} file(s)` : "Upload"}
            </Button>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <ShieldCheck className="mt-px size-3.5 shrink-0" /> Your URL and public key are saved in this browser only. Secret keys are refused.
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
