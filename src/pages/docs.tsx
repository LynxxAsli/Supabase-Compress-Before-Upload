import type { CSSProperties, ReactNode } from "react"
import { Link } from "react-router-dom"

import { REPO_URL } from "@/lib/site"

const SECTIONS = [
  { id: "why", title: "Why shrink first?" },
  { id: "how", title: "What happens to a file" },
  { id: "quality", title: "Will it look worse?" },
  { id: "gzip", title: "The .gz files" },
  { id: "database", title: "Files in the database" },
  { id: "transforms", title: "Doesn't Supabase do this?" },
  { id: "safety", title: "Is it safe?" },
  { id: "squeeze", title: "Squeezing a full bucket" },
  { id: "trouble", title: "Troubleshooting" },
  { id: "contribute", title: "Self-host & contribute" },
]

function Doc({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t py-8 first:border-t-0 first:pt-0">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <div className="mt-3 flex flex-col gap-3 text-muted-foreground [&_b]:text-foreground [&_:not(pre)>code]:rounded-md [&_:not(pre)>code]:bg-secondary [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-[0.75rem] [&_:not(pre)>code]:text-foreground [&_li]:ml-5 [&_ul]:list-disc [&_ul]:space-y-1.5">
        {children}
      </div>
    </section>
  )
}

export default function DocsPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-8">
      <div className="rise mb-10">
        <p className="eyebrow" style={{ "--i": 0 } as CSSProperties}>
          Docs
        </p>
        <h1 className="mt-2 text-4xl font-semibold sm:text-5xl" style={{ "--i": 1 } as CSSProperties}>
          Everything, briefly.
        </h1>
      </div>

      <div className="grid items-start gap-10 lg:grid-cols-[220px_1fr]">
        <nav className="hidden flex-col gap-0.5 lg:sticky lg:top-24 lg:flex" aria-label="On this page">
          {SECTIONS.map((s) => (
            <Link key={s.id} to={`#${s.id}`} className="rounded-full px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground">
              {s.title}
            </Link>
          ))}
        </nav>

        <article className="soft-card max-w-3xl p-6 sm:p-10">
          <Doc id="why" title="Why shrink first?">
            <p>
              At the time of writing, the Supabase <b>Free plan</b> includes <b>1 GB of file storage</b>, a <b>500 MB database</b> and a 50 MB limit per
              uploaded file (check Supabase's pricing page for the current numbers). A single phone photo is 3 to 5 MB as a JPG, and a screenshot saved as
              PNG can be 10 MB or more, so a class project with a photo feed can hit the limit in a week.
            </p>
            <p>
              Nobody needs a 4000-pixel, 5 MB photo to show a 400-pixel card. Shrinking it to 1920 pixels in WebP gives a file around <b>100 to 300 KB</b>{" "}
              that looks the same on screen. That's the whole trick: do it <b>before</b> the upload, so the big version never takes up space.
            </p>
          </Doc>

          <Doc id="how" title="What happens to a file">
            <ul>
              <li>
                <b>Photos and screenshots</b> (PNG, JPG, BMP, WebP, AVIF): the phone's rotation is applied, the image is resized so its longest side fits
                (1920px by default, never enlarged) and saved as WebP (or AVIF / JPEG) at 80% quality. With a <b>size budget</b>, quality goes down to 50%,
                then the size goes down 15% at a time, until it fits.
              </li>
              <li>
                <b>Text and data</b> (JSON, CSV, SVG, TXT, HTML, SQL, …): gzip, saved as <code>name.json.gz</code>.
              </li>
              <li>
                <b>GIFs</b>: kept in the browser (animations would be lost). The CLI turns them into animated WebP.
              </li>
              <li>
                <b>Video and audio</b>: kept in the browser. The CLI re-encodes them with ffmpeg (H.264 at 1280px, AAC 96 kbit/s) if ffmpeg is installed.
              </li>
              <li>
                <b>Already-compressed files</b> (ZIP, DOCX, XLSX, MP3, …): kept. Other files (PDF, unknown) are gzipped only if that saves at least 10%.
              </li>
            </ul>
            <p>
              <b>A file is never made bigger.</b> If shrinking saves less than 10%, the original is kept.
            </p>
          </Doc>

          <Doc id="quality" title="Will it look worse?">
            <p>
              At 80% quality and 1920px, almost nobody can tell on a phone or laptop screen. Open a file on the{" "}
              <Link to="/shrink" className="font-semibold text-foreground hover:underline">
                Shrink
              </Link>{" "}
              page and drag the compare slider to check for yourself. Things that need every pixel (medical scans, artwork for print, files you must keep
              exactly) should not be shrunk: upload those as they are.
            </p>
            <p>
              Shrinking a WebP or JPEG again loses a little more quality each time, so shrink the original once and keep it on your computer if you'll ever
              need it.
            </p>
          </Doc>

          <Doc id="gzip" title="The .gz files">
            <p>
              Storage keeps the gzipped bytes, so when your app downloads <code>grades.csv.gz</code> it gets gzip, not CSV. Read it back with{" "}
              <code>readShrunk(blob, name)</code> from <code>shrink.js</code>, which un-gzips with the browser's built-in <code>DecompressionStream</code>.
              From Python: <code>gzip.decompress(data)</code>; from Node: <code>zlib.gunzipSync(buf)</code>.
            </p>
            <p>
              If the file has to open directly in a browser tab from its public URL, turn gzip off on the Shrink page (or pass <code>gzipText: false</code>).
            </p>
          </Doc>

          <Doc id="database" title="Files in the database">
            <p>
              Don't save images as base64 text or <code>bytea</code> in a table column. Base64 makes a file a third bigger, it counts against the 500 MB
              database limit, and every <code>select *</code> drags it along. Put the file in <b>Storage</b> and keep only its <b>path</b> in the table:
            </p>
            <pre className="overflow-auto rounded-[14px] bg-secondary p-3 font-mono text-xs text-foreground">{`const { path } = await uploadShrunk(supabase, "images", "posts/", file)
await supabase.from("posts").insert({ title, image_path: path })`}</pre>
            <p>
              The{" "}
              <Link to="/setup?tab=usage" className="font-semibold text-foreground hover:underline">
                Find the fat
              </Link>{" "}
              queries show your biggest tables, so you can spot this.
            </p>
          </Doc>

          <Doc id="transforms" title="Doesn't Supabase do this already?">
            <p>
              Supabase has <b>image transformations</b> that resize images when they're <i>served</i>, but at the time of writing they're only on paid
              plans, and they don't change what's <i>stored</i>: the big original still uses your space. This project shrinks the file before it's stored,
              which works on every plan.
            </p>
          </Doc>

          <Doc id="safety" title="Is it safe?">
            <ul>
              <li>
                <b>Your files stay on your device.</b> Shrinking runs in your browser tab (canvas and <code>CompressionStream</code>). Nothing is sent to us;
                there is no server of ours.
              </li>
              <li>
                <b>Uploads go only to your project</b>, from your browser, with supabase-js.
              </li>
              <li>
                <b>Public keys only on the website.</b> The anon / publishable key is designed to be public; what it may do is decided by your bucket's
                policies. The site refuses secret and service_role keys. Your URL and public key are saved in your browser's local storage only.
              </li>
              <li>
                <b>The CLI</b> runs on your computer. It needs the secret key only for <code>--squeeze</code>; keep it in <code>.env</code>, which is
                git-ignored. Never put a secret key in frontend code.
              </li>
              <li>
                <b>"Anyone (demo)" upload policies</b> let anyone who has your public key upload to that bucket. Use them for demos, with a size limit, and
                switch to "Signed-in users" for anything real.
              </li>
            </ul>
          </Doc>

          <Doc id="squeeze" title="Squeezing a bucket that's already full">
            <p>
              <code>npm run shrink -- --squeeze images</code> lists every image in the bucket, downloads it, shrinks it and shows what you'd save. Nothing
              changes until you add <code>--apply</code>. Then each original is saved to <code>./squeeze-backup/</code> first and the shrunk version is put
              back <b>at the same path</b>, so the paths and URLs in your database keep working. Only the file's content type changes (a{" "}
              <code>.png</code> path now holds WebP), which browsers handle fine because they go by content type, not by the name.
            </p>
            <p>
              Public URLs may be cached by the CDN for a while, so the old version can show for a bit. If your bucket only allows certain types, make sure
              <code>image/webp</code> is one of them first.
            </p>
          </Doc>

          <Doc id="trouble" title="Troubleshooting">
            <ul>
              <li>
                <b>"new row violates row-level security policy"</b>: the bucket's policies don't let this key upload. On Set up → Bucket choose who can
                upload and run the SQL again. Signed-in only? Then upload from your app after the user signs in.
              </li>
              <li>
                <b>"Bucket not found"</b>: the name is wrong or the bucket doesn't exist yet. Run the bucket SQL.
              </li>
              <li>
                <b>"mime type … is not supported"</b>: the bucket doesn't allow that type. Add it to the allowed types.
              </li>
              <li>
                <b>"The object exceeded the maximum allowed size"</b>: still above the bucket's limit. Lower the quality or the longest side, or set a size
                budget.
              </li>
              <li>
                <b>AVIF comes out as WebP</b>: your browser can't create AVIF yet. The CLI can (<code>--format avif</code>).
              </li>
              <li>
                <b>A file is "kept"</b>: it's already well compressed, or it's a kind the browser can't shrink (video, GIF, ZIP). Try the CLI.
              </li>
            </ul>
          </Doc>

          <Doc id="contribute" title="Self-host & contribute">
            <p>
              It's a static Vite + React site: <code>npm install</code>, <code>npm run dev</code>, and deploy <code>dist/</code> anywhere (Vercel, Netlify,
              Cloudflare Pages, GitHub Pages). The library is <code>shared/shrink.js</code>; the CLI is <code>scripts/shrink.mjs</code>.
            </p>
            <p>
              Ideas, bugs and pull requests are welcome on{" "}
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="font-semibold text-foreground hover:underline">
                GitHub
              </a>
              .
            </p>
          </Doc>
        </article>
      </div>
    </div>
  )
}
