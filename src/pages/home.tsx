import type { CSSProperties } from "react"
import { Link } from "react-router-dom"
import { ArrowRight, Bot, Code2, Database, FileText, ImageIcon, Search, ShieldCheck, Terminal, Upload } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { KEEP_AWAKE_URL } from "@/lib/site"

const i = (n: number) => ({ "--i": n }) as CSSProperties

/** The hero picture: real numbers from the CLI on sample files, and how full the free 1 GB gets. */
function SqueezeCard() {
  const files = [
    { icon: ImageIcon, from: "IMG_2041.png", to: "IMG_2041.webp", before: "31.5 MB", after: "109 KB", pct: 99 },
    { icon: ImageIcon, from: "camera.jpg", to: "camera.webp", before: "5.29 MB", after: "110 KB", pct: 98 },
    { icon: FileText, from: "grades.csv", to: "grades.csv.gz", before: "2.20 MB", after: "372 KB", pct: 84 },
  ]
  return (
    <div className="panel p-3 sm:p-4">
      <div className="soft-card p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-secondary">
            <Database className="size-[18px]" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-heading text-sm font-semibold">my-thesis-app</p>
            <p className="truncate font-mono text-xs text-muted-foreground">storage / images</p>
          </div>
          <Badge variant="ok" className="ml-auto">
            −95% in total
          </Badge>
        </div>

        <ul className="mt-5 flex flex-col gap-2.5">
          {files.map((f, n) => (
            <li key={f.from} className="rounded-[16px] bg-secondary/60 p-3">
              <div className="flex items-center gap-2.5 text-sm">
                <f.icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate font-semibold">{f.to}</span>
                <span className="font-mono text-xs text-muted-foreground line-through">{f.before}</span>
                <ArrowRight className="size-3 text-muted-foreground" />
                <span className="font-mono text-xs font-semibold">{f.after}</span>
              </div>
              <div className="hatch mt-2 h-2 overflow-hidden rounded-full">
                <div className="squeeze h-full rounded-full bg-foreground" style={{ width: `${Math.max(2, 100 - f.pct)}%`, ...i(n) }} />
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-3">
        {[
          ["~250", "4 MB phone photos fit in 1 GB"],
          ["~9,000", "after shrinking to ~110 KB"],
          ["$0", "no server, no sign-up"],
        ].map(([big, small], n) => (
          <div key={n} className="rounded-[18px] bg-card/60 px-4 py-3">
            <p className="font-heading text-lg font-semibold">{big}</p>
            <p className="text-xs text-muted-foreground">{small}</p>
          </div>
        ))}
      </div>
    </div>
  )
}

const WAYS = [
  {
    icon: Upload,
    title: "Shrink in the browser",
    tag: "Start here",
    text: "Drop photos, screenshots, JSON or CSV. Compare before and after, then download or upload straight to your bucket.",
    to: "/shrink",
    cta: "Open Shrink",
  },
  {
    icon: Code2,
    title: "One file in your app",
    text: "Copy shrink.js into your project. uploadShrunk() shrinks every file your users upload before it reaches Supabase.",
    to: "/setup?tab=app",
    cta: "See the code",
  },
  {
    icon: Database,
    title: "A bucket that says no",
    text: "Generated SQL gives your bucket a size limit and allowed types, so a 12 MB upload is refused instead of stored.",
    to: "/setup?tab=bucket",
    cta: "Build the SQL",
  },
  {
    icon: Terminal,
    title: "CLI for folders and video",
    text: "Shrink whole folders with sharp and ffmpeg, upload them, or squeeze a bucket that's already full without breaking links.",
    to: "/setup?tab=cli",
    cta: "See the commands",
  },
  {
    icon: Bot,
    title: "AI prompt",
    text: "Paste one prompt into Claude, ChatGPT, Cursor or Copilot and let it wire shrinking into every upload in your app.",
    to: "/setup?tab=prompt",
    cta: "Get the prompt",
  },
  {
    icon: Search,
    title: "Find the fat",
    text: "Read-only SQL that lists your biggest buckets, files and tables, so you know what to shrink first.",
    to: "/setup?tab=usage",
    cta: "Get the queries",
  },
]

const KINDS = [
  ["Photos & screenshots", "PNG, JPG, BMP, WebP", "Resized to fit (1920px by default) and saved as WebP or AVIF", "90–99%"],
  ["Text & data", "JSON, CSV, SVG, TXT, HTML", "gzip, stored as name.json.gz and read back with readShrunk()", "70–90%"],
  ["Video & audio", "MP4, MOV, MP3, WAV", "CLI with ffmpeg: H.264 at 1280px, AAC 96k", "60–95%"],
  ["Already packed", "ZIP, DOCX, MP4 in the browser", "Kept as they are. A file is never made bigger.", "0%"],
]

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pt-10 pb-20 lg:grid-cols-[1.05fr_1fr] lg:pt-16">
        <div className="rise">
          <p className="eyebrow" style={i(0)}>
            For students and hobby projects
          </p>
          <h1 className="mt-4 text-[2.6rem] leading-[1.02] font-semibold sm:text-6xl" style={i(1)}>
            Megabytes in. Kilobytes to Supabase.
          </h1>
          <p className="mt-5 max-w-lg text-lg text-muted-foreground" style={i(2)}>
            The free plan gives you 1 GB of file storage, and one phone photo is 3 to 30 MB. Shrinking Big Data turns PNGs and JPGs into small WebP files
            and gzips your data files <i>before</i> they're uploaded, so the same 1 GB holds hundreds of times more.
          </p>
          <div className="mt-8 flex flex-wrap gap-3" style={i(3)}>
            <Button asChild size="lg">
              <Link to="/shrink">
                Shrink some files <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/setup?tab=app">
                <Code2 /> Add it to my app
              </Link>
            </Button>
          </div>
          <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground" style={i(4)}>
            <ShieldCheck className="size-4" /> Open source · runs on your device · files go only to your own project
          </p>
        </div>
        <div className="rise">
          <div style={i(2)}>
            <SqueezeCard />
          </div>
        </div>
      </section>

      {/* Ways */}
      <section className="mx-auto max-w-6xl px-5 py-12">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Six ways to use it</p>
            <h2 className="mt-2 text-3xl font-semibold sm:text-4xl">Shrink once, by hand, or on every upload.</h2>
          </div>
          <p className="max-w-sm text-muted-foreground">
            They all use the same rules, so a file shrunk on this site looks the same as one shrunk by your app or the CLI.
          </p>
        </div>
        <div className="panel grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
          {WAYS.map((w) => (
            <Link key={w.title} to={w.to} className="soft-card group flex flex-col p-6 transition-transform duration-300 hover:-translate-y-0.5">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-full bg-secondary transition-colors group-hover:bg-foreground group-hover:text-background">
                  <w.icon className="size-[18px]" />
                </span>
                {w.tag && <Badge>{w.tag}</Badge>}
              </div>
              <h3 className="mt-5 text-lg font-semibold">{w.title}</h3>
              <p className="mt-1.5 flex-1 text-sm text-muted-foreground">{w.text}</p>
              <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold">
                {w.cta} <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* What happens to each file */}
      <section className="mx-auto max-w-6xl px-5 py-12">
        <p className="eyebrow">What happens to each file</p>
        <h2 className="mt-2 max-w-xl text-3xl font-semibold sm:text-4xl">The right squeeze for each kind of file.</h2>
        <div className="soft-card mt-8 overflow-x-auto p-2">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="p-3 font-semibold">Kind</th>
                <th className="p-3 font-semibold">For example</th>
                <th className="p-3 font-semibold">What it becomes</th>
                <th className="p-3 text-right font-semibold">Typical saving</th>
              </tr>
            </thead>
            <tbody>
              {KINDS.map(([kind, ex, what, saving]) => (
                <tr key={kind} className="border-t">
                  <td className="p-3 font-semibold">{kind}</td>
                  <td className="p-3 text-muted-foreground">{ex}</td>
                  <td className="p-3 text-muted-foreground">{what}</td>
                  <td className="p-3 text-right font-mono font-semibold">{saving}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Savings depend on the file. Big phone photos and screenshots save the most; small, already-optimised images save little.</p>
      </section>

      {/* CTA band */}
      <section className="mx-auto max-w-6xl px-5 py-12">
        <div className="relative overflow-hidden rounded-[30px] bg-foreground px-8 py-12 text-background sm:px-12">
          <div className="absolute -top-24 -right-24 size-72 rounded-[60px] border border-background/10" aria-hidden />
          <div className="absolute -top-8 -right-8 size-40 rounded-[36px] border border-background/15" aria-hidden />
          <h2 className="max-w-lg text-3xl font-semibold sm:text-4xl">No more “storage limit exceeded” halfway through your semester.</h2>
          <p className="mt-3 max-w-md text-background/70">
            Free and open source. And if your project also pauses when nobody uses it, its sister project{" "}
            <a href={KEEP_AWAKE_URL} target="_blank" rel="noreferrer" className="font-semibold text-background underline-offset-4 hover:underline">
              Sending Little Data
            </a>{" "}
            keeps it awake.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" variant="secondary" className="bg-background text-foreground hover:bg-background/90">
              <Link to="/shrink">
                Start shrinking <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost" className="text-background hover:bg-background/10">
              <Link to="/docs">Read the docs</Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  )
}
