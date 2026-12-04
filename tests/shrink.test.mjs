import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"

import { classify, fitSize, formatBytes, parseBytes, withExt } from "../shared/shrink.js"
import { bucketSql, checkBucketName, sizeToBytes, usageSql } from "../shared/storage-sql.js"

test("classify picks the right squeeze", () => {
  assert.equal(classify("IMG_1.PNG"), "image")
  assert.equal(classify("a.jpeg"), "image")
  assert.equal(classify("logo.svg"), "text")
  assert.equal(classify("data.csv"), "text")
  assert.equal(classify("x", "application/json"), "text")
  assert.equal(classify("anim.gif"), "gif")
  assert.equal(classify("clip.mov"), "video")
  assert.equal(classify("song.mp3"), "audio")
  assert.equal(classify("thesis.docx"), "packed")
  assert.equal(classify("photo.heic"), "packed")
  assert.equal(classify("report.pdf"), "other")
})

test("sizes and names", () => {
  assert.equal(parseBytes("300kb"), 307200)
  assert.equal(parseBytes("1.5 MB"), 1572864)
  assert.equal(parseBytes("nope"), 0)
  assert.equal(formatBytes(1536), "1.50 KB")
  assert.equal(formatBytes(512), "512 B")
  assert.equal(withExt("dir/holiday.PNG", "webp"), "dir/holiday.webp")
  assert.deepEqual(fitSize(4000, 3000, 1920), { width: 1920, height: 1440 })
  assert.deepEqual(fitSize(800, 600, 1920), { width: 800, height: 600 }, "never upscales")
  assert.deepEqual(fitSize(3000, 4000, 0), { width: 3000, height: 4000 }, "0 keeps the size")
})

test("bucket SQL", () => {
  const sql = bucketSql({ bucket: "avatars", isPublic: false, maxSize: "500KB", mimeTypes: "image/webp", who: "own-folder" })
  assert.match(sql, /values \('avatars', 'avatars', false, 512000, array\['image\/webp'\]\)/)
  assert.match(sql, /create policy "sbd avatars: upload" on storage\.objects/)
  assert.match(sql, /storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)::text\)/)
  assert.doesNotMatch(sql, /anon/)
  assert.match(bucketSql({ who: "anyone" }), /to anon, authenticated/)
  assert.match(bucketSql({ maxSize: "", mimeTypes: "" }), /true, null, null\)/)
  assert.throws(() => bucketSql({ bucket: "Bad Name" }))
  assert.equal(checkBucketName("x'; drop"), "Use lowercase letters, numbers, dots, dashes or underscores (max 63).")
  assert.equal(sizeToBytes("1MB"), 1048576)
  assert.match(usageSql(), /from storage\.objects/)
})

test("CLI shrinks a folder and never makes files bigger", { skip: !(await import("sharp").then(() => true, () => false)) && "sharp not installed" }, async () => {
  const sharp = (await import("sharp")).default
  const dir = mkdtempSync(path.join(tmpdir(), "sbd-test-"))
  const src = path.join(dir, "in")
  const out = path.join(dir, "out")
  const { mkdirSync } = await import("node:fs")
  mkdirSync(src)
  const w = 2400, h = 1600, raw = Buffer.alloc(w * h * 3)
  // photo-like: smooth gradients plus sensor noise
  for (let i = 0; i < raw.length; i++) raw[i] = ((((i / 3) % w) / w) * 200 + Math.random() * 40) | 0
  await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(src, "big.png"))
  writeFileSync(path.join(src, "rows.json"), JSON.stringify(Array.from({ length: 2000 }, (_, i) => ({ id: i, name: `row ${i}` }))))
  writeFileSync(path.join(src, "tiny.txt"), "hi")

  const r = spawnSync(process.execPath, ["scripts/shrink.mjs", src, "--out", out], { encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  const files = Object.fromEntries(readdirSync(out).map((f) => [f, statSync(path.join(out, f)).size]))
  assert.ok(files["big.webp"] < statSync(path.join(src, "big.png")).size / 5, "png -> much smaller webp")
  assert.ok(files["rows.json.gz"] < statSync(path.join(src, "rows.json")).size, "json gzipped")
  assert.equal(files["tiny.txt"], 2, "tiny file kept as is")
  const meta = await sharp(path.join(out, "big.webp")).metadata()
  assert.equal(meta.width, 1920)
})
