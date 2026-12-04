# Contributing to Shrinking Big Data

Thanks for helping! This project exists so students and hobby builders can fit more into Supabase's free storage,
so small, clear improvements are very welcome.

## Good first contributions

- Support for another file type (PDF optimisation, HEIC, animated GIF in the browser)
- Examples for another framework (Vue, Svelte, Flutter, React Native)
- Docs fixes, clearer wording, translations
- Bug reports with steps to reproduce

## Before you start

- For anything bigger than a small fix, **open an issue first** so we can agree on the approach.
- Be kind. This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
- Never paste a `service_role` / `sb_secret_…` key, a database password or an access token into an issue or PR,
  and don't attach private photos or documents. Use files you made yourself.

## Local setup

Node 18.17+ (22 recommended). ffmpeg is optional (only for video/audio in the CLI).

```bash
git clone https://github.com/LynxxAsli/Supabase-Compress-Before-Upload.git
cd Supabase-Compress-Before-Upload
npm install
npm run dev          # http://localhost:5173
```

## Where things live

| Path | What it is |
| --- | --- |
| `shared/shrink.js` | **The library**: shrinking rules, used by the website and copied into people's apps. No dependencies. |
| `shared/storage-sql.js` | Bucket and usage SQL, used by the website and the CLI |
| `src/` | The website (Vite, React, TypeScript, shadcn/ui, Tailwind v4) |
| `scripts/shrink.mjs` | CLI: shrink folders (sharp, ffmpeg), upload, squeeze a bucket |
| `supabase/*.sql` | Generated: `node scripts/shrink.mjs --sql > supabase/storage-setup.sql` and `--usage-sql > supabase/storage-usage.sql` |
| `tests/` | `node --test`: helpers, SQL and a CLI run on generated files |

## Before opening a pull request

```bash
npm run build && npm test         # CI runs the same
```

- Keep `shared/shrink.js` **dependency-free** and browser-only (people copy it as one file).
- **Never make a file bigger.** If a new rule can't save at least 10%, keep the original.
- Keep the browser library and the CLI in step: same defaults (WebP, 80%, 1920px) and same output names.
- If you change the SQL, keep it safe to run twice and regenerate the files in `supabase/`.
- One topic per PR, with a short description of what and why.

## Commit messages

Short and in the imperative: `Add HEIC support to the CLI`, `Fix size budget for tall images`.

By contributing, you agree that your contribution is licensed under the [MIT License](LICENSE).
