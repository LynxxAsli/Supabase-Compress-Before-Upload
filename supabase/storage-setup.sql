-- Shrinking Big Data: storage bucket "images"
-- Run in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again after changes.

-- 1. The bucket, with a size cap (1MB) and allowed file types.
--    Anything too big or of another type is refused, so only shrunk files get in.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', true, 1048576, array['image/webp', 'image/avif', 'image/jpeg', 'application/gzip'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2. Who may upload, replace and delete files (any signed-in user).
drop policy if exists "sbd images: upload" on storage.objects;
create policy "sbd images: upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'images');

drop policy if exists "sbd images: replace" on storage.objects;
create policy "sbd images: replace" on storage.objects
  for update to authenticated
  using (bucket_id = 'images');

drop policy if exists "sbd images: delete" on storage.objects;
create policy "sbd images: delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'images');

-- 3. Who may list and download through the API (public URLs work for everyone anyway).
drop policy if exists "sbd images: read" on storage.objects;
create policy "sbd images: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'images');
