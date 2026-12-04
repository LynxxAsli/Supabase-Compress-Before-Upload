<div align="center">

# Shrinking Big Data

### Compress images and files before uploading to Supabase Storage.

Megabytes in. Kilobytes to Supabase.

Shrink photos, screenshots and data files **before** they're uploaded, so the free plan's 1 GB of storage holds
hundreds of times more. PNG → WebP, JSON/CSV → gzip, video → H.264, all on your own device.

**Free · open source · no sign-up · no server of ours**

[![License: MIT](https://img.shields.io/github/license/LynxxAsli/Supabase-Compress-Before-Upload?color=blue)](LICENSE)
[![CI](https://github.com/LynxxAsli/Supabase-Compress-Before-Upload/actions/workflows/ci.yml/badge.svg)](https://github.com/LynxxAsli/Supabase-Compress-Before-Upload/actions/workflows/ci.yml)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Fsupabase-compress-before-upload.vercel.app&label=website)](https://supabase-compress-before-upload.vercel.app)
[![GitHub stars](https://img.shields.io/github/stars/LynxxAsli/Supabase-Compress-Before-Upload?style=social)](https://github.com/LynxxAsli/Supabase-Compress-Before-Upload/stargazers)

[**🌐 Open the website**](https://supabase-compress-before-upload.vercel.app) · [Quick start](#-quick-start) · [In your app](#-in-your-app) · [CLI](#%EF%B8%8F-cli) · [FAQ](#-faq)

</div>

---

## 🤔 Why?

On the Supabase **Free plan** you get **1 GB of file storage** and a **500 MB database** (at the time of writing;
check Supabase's pricing page). One phone photo is 3 to 5 MB, and a PNG screenshot can be 10 MB or more, so a class
project with a photo feed fills up in days.

Nobody needs a 4000-pixel, 5 MB photo to show a 400-pixel card. Resized to 1920px and saved as WebP, the same photo
is **100 to 300 KB** and looks the same on screen. This project does that **before** the upload, so the big
version never takes up space.

| Real run on sample files | Before | After | Saved |
| --- | ---: | ---: | ---: |
| `photo.png` (4000×3000) → `photo.webp` (1920×1440) | 31.5 MB | 109 KB | 99% |
| `camera.jpg` (4000×3000) → `camera.webp` | 5.29 MB | 110 KB | 98% |
| `data.csv` → `data.csv.gz` | 2.20 MB | 372 KB | 84% |
| `clip.mp4` (1080p) → `clip.mp4` (1280px, CLI + ffmpeg) | 10.5 MB | 551 KB | 95% |

<img src="docs/screenshots/shrink.webp" alt="The Shrink page: files before and after, with a compare slider" width="100%" />

## 🧭 Six ways to use it

| | Way | Best for |
| --- | --- | --- |
| 👆 | **Shrink page**: drop files, compare, download or upload to your bucket | Quick one-offs, seeding a demo |
| 🧩 | **`shrink.js` in your app**: one file, no dependencies; `uploadShrunk()` shrinks every user upload | Any web app (React, Vue, Svelte, plain JS) |
| 🛡️ | **Bucket SQL**: a file size limit and allowed types, so big files are refused | Making sure nothing big sneaks in |
| ⌨️ | **CLI**: shrink folders, video and audio, upload, or squeeze a bucket that's already full | Bulk work, existing projects |
| 🤖 | **AI prompt**: paste into Claude, ChatGPT, Cursor or Copilot to wire it into your app | Letting your assistant do the edits |
| 🔍 | **Find the fat**: read-only SQL showing your biggest buckets, files and tables | Knowing what to shrink first |

## 🚀 Quick start

1. **Create a bucket that refuses big files.** On the website, **Set up → Bucket**, pick a name, size limit and who
   can upload, then paste the SQL into Supabase: **SQL Editor → New query → Run**. (Default version:
   [`supabase/storage-setup.sql`](supabase/storage-setup.sql).)
2. **Shrink before every upload.** Copy [`shared/shrink.js`](shared/shrink.js) into your app and use
   `uploadShrunk()` (below).
3. **Already uploaded a lot?** Run the CLI's `--squeeze` on your bucket.

## 🧩 In your app

```bash
curl -o src/lib/shrink.js https://raw.githubusercontent.com/LynxxAsli/Supabase-Compress-Before-Upload/main/shared/shrink.js
```

```js
import { uploadShrunk } from "./lib/shrink.js"

// 4.8 MB phone photo -> ~60 KB WebP, then uploaded
const { path, publicUrl, result } = await uploadShrunk(supabase, "images", "avatars/", file, { maxSide: 512 })

// Keep only the path in your table, never the file itself
await supabase.from("profiles").update({ avatar_path: path }).eq("id", user.id)
```

Or shrink first and upload yourself:

```js
import { shrinkFile } from "./lib/shrink.js"

const r = await shrinkFile(file, { format: "webp", quality: 0.8, maxSide: 1920, maxBytes: 200 * 1024 })
await supabase.storage.from("images").upload(`posts/${r.name}`, r.file, { contentType: r.type })
console.log(`${r.before} -> ${r.after} bytes (${r.note})`)
```

| Option | Default | What it does |
| --- | --- | --- |
| `format` | `"webp"` | `"webp"`, `"avif"` (falls back to WebP where the browser can't write it) or `"jpeg"` |
| `quality` | `0.8` | Image quality, 0 to 1 |
| `maxSide` | `1920` | Longest side in pixels, never enlarged. `0` keeps the size |
| `maxBytes` | `0` | Size budget: quality goes down to 0.5, then the size by 15% a step, until it fits |
| `gzipText` | `true` | gzip JSON, CSV, SVG, TXT, … into `name.ext.gz` |
| `gzipOther` | `true` | Try gzip on unknown files (PDF, …); kept only if it saves 10% |
| `minSavings` | `0.1` | Below this saving, the original is kept |

Text files are stored gzipped. Read them back with `readShrunk()`:

```js
const { data } = await supabase.storage.from("data").download("grades.csv.gz")
const csv = await (await readShrunk(data, "grades.csv.gz")).text()
```

TypeScript types are in [`shared/shrink.d.ts`](shared/shrink.d.ts).

## ⌨️ CLI

Needs Node 18.17+. Images use [sharp](https://sharp.pixelplumbing.com) (installed by `npm install`); video and
audio use [ffmpeg](https://ffmpeg.org) if it's on your PATH.

```bash
git clone https://github.com/LynxxAsli/Supabase-Compress-Before-Upload.git
cd Supabase-Compress-Before-Upload && npm install

npm run shrink -- photos/ data.json clip.mov                    # small copies in ./shrunk, originals untouched
npm run shrink -- photos/ --format avif --max-side 1280 --target 200kb
npm run shrink -- photos/ --upload --bucket images --prefix gallery/
npm run shrink -- --squeeze images                               # dry run: what would a full bucket save?
npm run shrink -- --squeeze images --apply                       # do it (originals backed up first)
npm run shrink -- --help
```

Supabase settings go in `.env` (see [`.env.example`](.env.example)): `SUPABASE_URL` and `SUPABASE_KEY`. The
public key is enough to upload when the bucket policy allows it. `--squeeze` needs the **secret** key, so run it
only on your own computer.

**How `--squeeze` keeps your app working:** each image is put back **at the same path**, so the paths and URLs in your
database don't change. Only the content type changes (`photo.png` now holds WebP), and browsers go by the content
type, not the name.

## ❓ FAQ

**Will my images look worse?** At 80% quality and 1920px, almost nobody can tell on a screen. Use the compare
slider on the Shrink page to check. Don't shrink files that must stay exact (print artwork, scans, legal documents).

**Doesn't Supabase do this?** Supabase's image transformations resize images when they're *served*, are on paid
plans at the time of writing, and don't change what's *stored*. This shrinks the stored file, on any plan.

**Can I store images in a table column instead?** Please don't: base64 makes them a third bigger and fills the
500 MB database. Store the file in Storage and keep only its path. The usage SQL shows your biggest tables.

**What doesn't shrink?** Already-compressed files (ZIP, DOCX, MP3) are kept as they are. In the browser, video and
GIFs are kept too; the CLI handles them. A file is never made bigger.

**Is it safe?** Files are shrunk in your browser and go only to your own project. The website refuses secret keys.
See [SECURITY.md](SECURITY.md) and the [docs](https://supabase-compress-before-upload.vercel.app/docs#safety).

## 🛠️ Self-host & contribute

A static Vite + React site: `npm install`, `npm run dev`, deploy `dist/` anywhere. Set `VITE_REPO_URL` to your fork.
`npm test` runs the tests. See [CONTRIBUTING.md](CONTRIBUTING.md).

Also by the same author: **[Sending Little Data](https://github.com/LynxxAsli/Supabase-Keep-Awake)** keeps free
Supabase projects from pausing.

## 📄 License

[MIT](LICENSE) © John Astley Acer. Not affiliated with Supabase.
