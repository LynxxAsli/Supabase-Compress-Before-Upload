# Security Policy

## Supported versions

Only the latest release and the `main` branch get fixes.

## Reporting a vulnerability

**Please don't open a public issue.** Use GitHub's private reporting instead:

1. Go to the repository's **Security** tab.
2. Click **Report a vulnerability**.
3. Describe the problem and how to reproduce it.

Only the maintainer can see the report. You can expect a first reply within a week. Once it's fixed, you'll be
credited in the release notes if you'd like.

**Never include real secrets** (`service_role` / `sb_secret_…` keys, database passwords, access tokens) or private
files in a report. Use placeholders and files you made yourself.

## What's in scope

- The website: anything that sends files or keys anywhere other than the user's own Supabase project, or that
  accepts secret keys
- `shared/shrink.js`: anything that lets a crafted file run code or leak data
- The bucket SQL (`shared/storage-sql.js`): policies that grant more than the option the user picked describes
- The CLI: anything that leaks keys, writes outside `--out` / `./squeeze-backup`, or changes a bucket without `--apply`

## Design notes

- Shrinking runs entirely in the browser (canvas, `CompressionStream`). The site has no backend.
- The website refuses `sb_secret_…` and `service_role` keys. The URL and public key are kept in `localStorage`.
- `--squeeze` is a dry run unless `--apply` is given, and saves every original to `./squeeze-backup` before replacing it.
- The "Anyone (demo)" policy lets anyone with the public key upload to that one bucket. The UI and docs say so.
