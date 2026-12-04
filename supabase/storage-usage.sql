-- Shrinking Big Data: where is my space going?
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
