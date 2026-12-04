import { useMemo, useState, type CSSProperties, type ReactNode } from "react"
import { useSearchParams } from "react-router-dom"
import { Bot, Code2, Database, Search, Terminal } from "lucide-react"

import { CodeBlock, CommandLine } from "@/components/code-block"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { LIB_RAW_URL, REPO_URL } from "@/lib/site"
import { cn } from "@/lib/utils"
import { DEFAULT_BUCKET, bucketSql, checkBucketName, usageSql } from "@shared/storage-sql.js"

const TABS = [
  { id: "bucket", label: "Bucket", icon: Database },
  { id: "app", label: "In your app", icon: Code2 },
  { id: "cli", label: "CLI", icon: Terminal },
  { id: "prompt", label: "AI prompt", icon: Bot },
  { id: "usage", label: "Find the fat", icon: Search },
]

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="grid gap-3 border-t pt-6 first:border-t-0 first:pt-0 sm:grid-cols-[48px_1fr]">
      <span className="font-heading text-3xl font-semibold text-foreground/15">0{n}</span>
      <div className="flex min-w-0 flex-col gap-3">
        <h3 className="text-lg font-semibold">{title}</h3>
        <div className="flex flex-col gap-3 text-sm text-muted-foreground [&_b]:text-foreground [&_code]:rounded-md [&_code]:bg-secondary [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.75rem] [&_code]:text-foreground">
          {children}
        </div>
      </div>
    </div>
  )
}

function Choice<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string, string][] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {options.map(([v, title, text]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          aria-pressed={value === v}
          className={cn("rounded-[16px] border p-3 text-left transition-colors", value === v ? "border-foreground bg-card" : "hover:bg-card/60")}
        >
          <span className="block text-sm font-semibold">{title}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{text}</span>
        </button>
      ))}
    </div>
  )
}

function BucketTab() {
  const [bucket, setBucket] = useState(DEFAULT_BUCKET.bucket)
  const [isPublic, setPublic] = useState<"public" | "private">("public")
  const [maxSize, setMaxSize] = useState(DEFAULT_BUCKET.maxSize)
  const [mimeTypes, setMimeTypes] = useState(DEFAULT_BUCKET.mimeTypes)
  const [who, setWho] = useState<"authenticated" | "own-folder" | "anyone">("authenticated")

  const nameError = checkBucketName(bucket)
  const sql = useMemo(() => {
    try {
      return bucketSql({ bucket, isPublic: isPublic === "public", maxSize, mimeTypes, who })
    } catch (e) {
      return `-- ${(e as Error).message}`
    }
  }, [bucket, isPublic, maxSize, mimeTypes, who])

  return (
    <div className="flex flex-col gap-8">
      <Step n={1} title="Describe your bucket">
        <p>
          The size limit is the important part: Supabase itself refuses any file above it, so a big un-shrunk upload can never eat your 1 GB, even if
          someone skips the shrinking step.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="b-name">Bucket name</Label>
            <Input id="b-name" value={bucket} onChange={(e) => setBucket(e.target.value.toLowerCase())} aria-invalid={!!nameError} />
            {nameError && <p className="text-xs text-bad">{nameError}</p>}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="b-size">Max file size</Label>
            <Input id="b-size" value={maxSize} placeholder="e.g. 500KB, 1MB (empty = no limit)" onChange={(e) => setMaxSize(e.target.value)} />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="b-types">Allowed types</Label>
            <Input id="b-types" value={mimeTypes} placeholder="empty = any type" onChange={(e) => setMimeTypes(e.target.value)} />
            <p className="text-xs">
              Leaving out <code>image/png</code> means only shrunk images get in. Add <code>video/mp4</code> or <code>application/pdf</code> if you need them.
            </p>
          </div>
        </div>
        <Label>Who can see the files?</Label>
        <Choice
          value={isPublic}
          onChange={setPublic}
          options={[
            ["public", "Public", "Plain URLs. Avatars, product photos, blog images."],
            ["private", "Private", "Signed URLs only. Receipts, IDs, homework."],
          ]}
        />
        <Label>Who can upload?</Label>
        <Choice
          value={who}
          onChange={setWho}
          options={[
            ["authenticated", "Signed-in users", "Any logged-in user of your app."],
            ["own-folder", "Own folder only", "Users only touch files under <their id>/."],
            ["anyone", "Anyone (demo)", "Anyone with your public key. For demos and this site's Upload button."],
          ]}
        />
      </Step>
      <Step n={2} title="Run it in Supabase">
        <p>
          Dashboard → <b>SQL Editor</b> → <b>New query</b> → paste → <b>Run</b>. It's safe to run again whenever you change something above.
        </p>
        <CodeBlock code={sql} filename="supabase/storage-setup.sql" />
      </Step>
    </div>
  )
}

const REACT_EXAMPLE = `import { createClient } from "@supabase/supabase-js"
import { uploadShrunk } from "./lib/shrink.js"

const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)

export function AvatarPicker() {
  async function onChange(e) {
    const file = e.target.files[0]
    if (!file) return
    // 4.8 MB phone photo -> ~60 KB WebP, then uploaded
    const { path, publicUrl, result } = await uploadShrunk(supabase, "images", "avatars/", file, {
      maxSide: 512,
      quality: 0.8,
    })
    console.log(\`Saved \${result.before} -> \${result.after} bytes at \${path}\`)
    // Keep only the path (or URL) in your table. Never the file itself.
    await supabase.from("profiles").update({ avatar_path: path }).eq("id", userId)
  }
  return <input type="file" accept="image/*" onChange={onChange} />
}`

const MANUAL_EXAMPLE = `import { shrinkFile } from "./lib/shrink.js"

const result = await shrinkFile(file, {
  format: "webp",      // "webp" | "avif" | "jpeg"
  quality: 0.8,        // 0..1
  maxSide: 1920,       // longest side in px, 0 = keep
  maxBytes: 200 * 1024 // optional size budget: lower quality, then size, until it fits
})

result.file    // the small File, ready for supabase.storage.from(bucket).upload(...)
result.before  // 5242880
result.after   // 187392
result.note    // "1920×1440 WEBP at 80%"

await supabase.storage.from("images").upload(\`posts/\${result.name}\`, result.file, {
  contentType: result.type,
})`

const READ_EXAMPLE = `import { readShrunk } from "./lib/shrink.js"

// Text files (JSON, CSV, ...) are stored gzipped as "name.json.gz". Read them back like this:
const { data } = await supabase.storage.from("data").download("exports/grades.csv.gz")
const csv = await (await readShrunk(data, "grades.csv.gz")).text()`

function AppTab() {
  return (
    <div className="flex flex-col gap-8">
      <Step n={1} title="Copy one file into your project">
        <p>
          <code>shrink.js</code> has no dependencies and works with React, Vue, Svelte, Next.js (client side) or plain HTML. Put it next to your Supabase
          client, e.g. <code>src/lib/shrink.js</code>. TypeScript types are in <code>shrink.d.ts</code> next to it.
        </p>
        <CommandLine command={`curl -o src/lib/shrink.js ${LIB_RAW_URL}`} />
        <p>
          Or open{" "}
          <a href={`${REPO_URL}/blob/main/shared/shrink.js`} target="_blank" rel="noreferrer" className="font-semibold text-foreground hover:underline">
            shared/shrink.js on GitHub
          </a>{" "}
          and copy it.
        </p>
      </Step>
      <Step n={2} title="Shrink and upload in one call">
        <CodeBlock code={REACT_EXAMPLE} filename="AvatarPicker.jsx" />
      </Step>
      <Step n={3} title="Or shrink first, upload yourself">
        <CodeBlock code={MANUAL_EXAMPLE} title="shrinkFile" />
      </Step>
      <Step n={4} title="Reading gzipped text back">
        <CodeBlock code={READ_EXAMPLE} title="readShrunk" />
      </Step>
    </div>
  )
}

function CliTab() {
  return (
    <div className="flex flex-col gap-8">
      <Step n={1} title="Get the CLI">
        <p>
          Needs Node 18+. Images use <b>sharp</b> (installed for you). Video and audio use <b>ffmpeg</b> if it's on your PATH; without it they're left as is.
        </p>
        <CommandLine command={`git clone ${REPO_URL}.git && cd ${REPO_URL.split("/").pop()} && npm install`} />
      </Step>
      <Step n={2} title="Shrink a folder">
        <p>Your originals are never touched; small copies go to <code>./shrunk</code>.</p>
        <CommandLine command="npm run shrink -- photos/ data.json clip.mov" />
        <CommandLine command="npm run shrink -- photos/ --format avif --max-side 1280 --target 200kb" />
      </Step>
      <Step n={3} title="Shrink and upload">
        <p>
          Put <code>SUPABASE_URL</code> and <code>SUPABASE_KEY</code> in a <code>.env</code> file (see <code>.env.example</code>). The public key works when
          the bucket's policy allows it.
        </p>
        <CommandLine command="npm run shrink -- photos/ --upload --bucket images --prefix gallery/" />
      </Step>
      <Step n={4} title="Bucket already full? Squeeze it.">
        <p>
          Downloads every image in a bucket, shrinks it and puts it back <b>at the same path</b>, so every link and every path in your database keeps working
          (only the content type changes, e.g. <code>photo.png</code> now holds WebP, which browsers show fine). Needs the <b>secret key</b> in{" "}
          <code>.env</code>, on your own computer only.
        </p>
        <CommandLine command="npm run shrink -- --squeeze images" />
        <p>That's a dry run: it only shows what you'd save. When you're happy:</p>
        <CommandLine command="npm run shrink -- --squeeze images --apply" />
        <p>
          Every original is saved to <code>./squeeze-backup</code> before it's replaced.
        </p>
      </Step>
    </div>
  )
}

const PROMPT = `I use Supabase on the free plan (1 GB file storage, 500 MB database) and want every file my app uploads to be shrunk first.

Use the open-source library from ${REPO_URL} :
1. Download ${LIB_RAW_URL} into my project next to my Supabase client (e.g. src/lib/shrink.js). It has no dependencies.
2. Find every place my app uploads files (supabase.storage.from(...).upload) and change it to use
   uploadShrunk(supabase, bucket, path, file, options) or shrinkFile(file, options) before uploading.
   Use maxSide 512 for avatars/profile pictures, 1920 for normal photos, quality 0.8.
3. If any table stores files as base64 / bytea in a column, move them to Storage and keep only the path in the table.
4. Wherever my app downloads a file whose name ends in .gz, read it with readShrunk(blob, name).
5. Give me the SQL to set a file_size_limit and allowed_mime_types on my buckets (storage.buckets), so big files are refused.
   Don't run anything against my database yourself; show me the SQL and I'll run it.
Never use or ask for my service_role / secret key in frontend code.`

function PromptTab() {
  return (
    <div className="flex flex-col gap-8">
      <Step n={1} title="Paste this into Claude, ChatGPT, Cursor or Copilot">
        <p>Open your project in the assistant first, so it can find your upload code.</p>
        <CodeBlock code={PROMPT} title="Prompt" />
      </Step>
    </div>
  )
}

function UsageTab() {
  return (
    <div className="flex flex-col gap-8">
      <Step n={1} title="See where your space is going">
        <p>
          Read-only queries: storage per bucket, the 25 biggest files, your database size and the biggest tables. Run them one at a time in the{" "}
          <b>SQL Editor</b>.
        </p>
        <CodeBlock code={usageSql()} filename="supabase/storage-usage.sql" />
      </Step>
      <Step n={2} title="Then shrink the biggest ones">
        <p>
          Download them and drop them on the Shrink page, or squeeze the whole bucket with the CLI. A big table usually means images saved as text in a
          column: move them to Storage and keep only the path.
        </p>
      </Step>
    </div>
  )
}

export default function SetupPage() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab")! : "bucket"

  return (
    <div className="mx-auto max-w-6xl px-5 pt-8">
      <div className="rise mb-8">
        <p className="eyebrow" style={{ "--i": 0 } as CSSProperties}>
          Set up
        </p>
        <h1 className="mt-2 text-4xl font-semibold sm:text-5xl" style={{ "--i": 1 } as CSSProperties}>
          Make small files the only option.
        </h1>
        <p className="mt-3 max-w-2xl text-muted-foreground" style={{ "--i": 2 } as CSSProperties}>
          A bucket that refuses big files, one file in your app that shrinks before upload, and a CLI for everything already uploaded.
        </p>
      </div>
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList>
          {TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              <t.icon /> {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="soft-card mt-2 p-6 sm:p-8">
          <TabsContent value="bucket">
            <BucketTab />
          </TabsContent>
          <TabsContent value="app">
            <AppTab />
          </TabsContent>
          <TabsContent value="cli">
            <CliTab />
          </TabsContent>
          <TabsContent value="prompt">
            <PromptTab />
          </TabsContent>
          <TabsContent value="usage">
            <UsageTab />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  )
}
