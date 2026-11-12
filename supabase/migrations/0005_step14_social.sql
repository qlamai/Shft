-- =========================================================
-- supabase/migrations/0005_step14_social.sql
-- shft Step 14: Replies bucket limits & MIME types, quiet hours
-- =========================================================

-- 1. Configure 'replies' bucket (25 MB limit, mp4 + jpeg/png/webp)
update storage.buckets
set
  file_size_limit = 26214400,
  allowed_mime_types = array[
    'video/mp4',
    'video/quicktime',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
where id = 'replies';

-- Allow reply author to delete their own reply object from storage
drop policy if exists "delete own reply object" on storage.objects;
create policy "delete own reply object" on storage.objects
  for delete to authenticated using (
    bucket_id = 'replies'
    and exists (
      select 1 from public.replies r
      where r.storage_path = name
        and r.user_id = auth.uid()
    )
  );

-- 2. Quiet hours setting on profiles (default true: 23:00 to 08:00 local time)
alter table public.profiles
  add column if not exists quiet_hours_enabled boolean not null default true,
  add column if not exists timezone text not null default 'Asia/Kolkata';

