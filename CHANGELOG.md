# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-04

First public release.

### Added

- `shared/shrink.js`: a one-file, dependency-free browser library. Images are resized and re-encoded as WebP, AVIF
  or JPEG (with an optional size budget); text files are gzipped; a file is never made bigger. `uploadShrunk()`
  shrinks and uploads with supabase-js; `readShrunk()` reads `.gz` files back.
- Website: Shrink page (drag and drop, paste, before/after compare, download, upload to your bucket), Set up
  (bucket SQL generator, app code, CLI, AI prompt, "find the fat" queries) and Docs, with light and dark themes
- Bucket SQL with a file size limit, allowed types and upload policies (signed-in, own folder, or anyone for demos)
- CLI (`scripts/shrink.mjs`): shrink folders with sharp and ffmpeg, upload to a bucket, and squeeze images already
  in a bucket at the same paths (dry run by default, originals backed up)
- Read-only usage SQL: storage per bucket, biggest files, database size, biggest tables
- Tests and CI

[Unreleased]: https://github.com/LynxxAsli/Supabase-Compress-Before-Upload/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/LynxxAsli/Supabase-Compress-Before-Upload/releases/tag/v1.0.0
