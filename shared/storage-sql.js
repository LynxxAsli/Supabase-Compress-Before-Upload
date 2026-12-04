// SQL helpers for Supabase Storage, shared by the website and the CLI. No dependencies.

export const DEFAULT_BUCKET = Object.freeze({
  bucket: "images",
  /** Public buckets serve files at a plain URL (good for avatars, product photos). Private ones need signed URLs. */
  isPublic: true,
  /** The bucket refuses anything bigger, so an un-shrunk file can never sneak in. "" = no limit. */
  maxSize: "1MB",
  /** The bucket refuses other types. Leaving out image/png means only shrunk images get in. "" = any type. */
  mimeTypes: "image/webp, image/avif, image/jpeg, application/gzip",
  /** Who may upload: "authenticated" (signed-in users), "own-folder" (signed-in users, only in a folder named after their id) or "anyone" (demos only). */
  who: "authenticated",
})

const BUCKET_RE = /^[a-z0-9][a-z0-9._-]{0,62}$/

export function checkBucketName(name) {
  const n = String(name || "").trim()
  if (!n) return "Give the bucket a name."
  if (!BUCKET_RE.test(n)) return "Use lowercase letters, numbers, dots, dashes or underscores (max 63)."
  return null
}

/** "1MB" / "500 kb" / "1048576" -> bytes, or null for empty. Throws on nonsense. */
export function sizeToBytes(input) {
  const s = String(input ?? "").trim()
  if (!s) return null
  const m = /^([\d.]+)\s*(b|kb|k|mb|m|gb|g)?$/i.exec(s)
  if (!m) throw new Error(`Can't read the size "${s}". Try 500KB or 2MB.`)
  const u = (m[2] || "b").toLowerCase()[0]
  return Math.round(parseFloat(m[1]) * (u === "k" ? 1024 : u === "m" ? 1024 ** 2 : u === "g" ? 1024 ** 3 : 1))
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`
/** A quoted identifier, for policy names. */
const qi = (s) => `"${String(s).replace(/"/g, '""')}"`

/**
 * SQL that creates (or updates) a bucket with a size limit, allowed types and upload policies.
 * Safe to run more than once.
 */
export function bucketSql(options = {}) {
  const o = { ...DEFAULT_BUCKET, ...options }
  const bad = checkBucketName(o.bucket)
  if (bad) throw new Error(bad)
  const bucket = o.bucket.trim()
  const bytes = sizeToBytes(o.maxSize)
  const types = String(o.mimeTypes || "")
    .split(/[\s,]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  const role = o.who === "anyone" ? "anon, authenticated" : "authenticated"
  const owner = o.who === "own-folder" ? `\n    and (storage.foldername(name))[1] = (select auth.uid()::text)` : ""
  const p = (action) => qi(`sbd ${bucket}: ${action}`)

  const lines = [
    `-- Shrinking Big Data: storage bucket "${bucket}"`,
    `-- Run in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again after changes.`,
    ``,
    `-- 1. The bucket, with a size cap${bytes ? ` (${o.maxSize.trim()})` : ""} and allowed file types.`,
    `--    Anything too big or of another type is refused, so only shrunk files get in.`,
    `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)`,
    `values (${q(bucket)}, ${q(bucket)}, ${o.isPublic ? "true" : "false"}, ${bytes ?? "null"}, ${types.length ? `array[${types.map(q).join(", ")}]` : "null"})`,
    `on conflict (id) do update`,
    `  set public = excluded.public,`,
    `      file_size_limit = excluded.file_size_limit,`,
    `      allowed_mime_types = excluded.allowed_mime_types;`,
    ``,
    `-- 2. Who may upload, replace and delete files (${o.who === "anyone" ? "ANYONE with your public key: use this for demos only" : o.who === "own-folder" ? "signed-in users, only inside a folder named after their user id" : "any signed-in user"}).`,
    `drop policy if exists ${p("upload")} on storage.objects;`,
    `create policy ${p("upload")} on storage.objects`,
    `  for insert to ${role}`,
    `  with check (bucket_id = ${q(bucket)}${owner});`,
    ``,
    `drop policy if exists ${p("replace")} on storage.objects;`,
    `create policy ${p("replace")} on storage.objects`,
    `  for update to ${role}`,
    `  using (bucket_id = ${q(bucket)}${owner});`,
    ``,
    `drop policy if exists ${p("delete")} on storage.objects;`,
    `create policy ${p("delete")} on storage.objects`,
    `  for delete to ${role}`,
    `  using (bucket_id = ${q(bucket)}${owner});`,
    ``,
    `-- 3. Who may list and download through the API${o.isPublic ? " (public URLs work for everyone anyway)" : ""}.`,
    `drop policy if exists ${p("read")} on storage.objects;`,
    `create policy ${p("read")} on storage.objects`,
    `  for select to ${role}`,
    `  using (bucket_id = ${q(bucket)}${owner});`,
    ``,
  ]
  return lines.join("\n")
}

/** Read-only queries that show where your free 1 GB (storage) and 500 MB (database) are going. */
export function usageSql() {
  return `-- Shrinking Big Data: where is my space going?
-- Read-only. Run in Supabase: SQL Editor -> New query -> paste -> Run (run one query at a time to see each result).

-- 1. Storage used per bucket (free plan: 1 GB in total)
select bucket_id,
       count(*) as files,
       pg_size_pretty(sum(coalesce((metadata->>'size')::bigint, 0))) as total
from storage.objects
group by bucket_id
order by sum(coalesce((metadata->>'size')::bigint, 0)) desc;

-- 2. The 25 biggest files: shrink these first
select bucket_id,
       name,
       pg_size_pretty((metadata->>'size')::bigint) as size,
       metadata->>'mimetype' as type,
       created_at
from storage.objects
order by (metadata->>'size')::bigint desc nulls last
limit 25;

-- 3. Database size (free plan: 500 MB, separate from storage)
select pg_size_pretty(pg_database_size(current_database())) as database_size;

-- 4. The biggest tables. A big one often means images saved as base64 text in a column:
--    move those files to Storage and keep only the path in the table.
select schemaname || '.' || relname as table_name,
       pg_size_pretty(pg_total_relation_size(relid)) as total_size,
       n_live_tup as rows
from pg_catalog.pg_statio_user_tables
join pg_catalog.pg_stat_user_tables using (relid, schemaname, relname)
order by pg_total_relation_size(relid) desc
limit 10;
`
}
