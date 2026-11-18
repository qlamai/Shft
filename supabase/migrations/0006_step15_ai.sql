-- =========================================================
-- supabase/migrations/0006_step15_ai.sql
-- shft Step 15: AI features (Magic cut, subtitles, weekly/yearly recaps,
-- personalised prompts, group AI toggle, and Sunday 8 PM recap cron)
-- =========================================================

-- 1. Group AI toggle
alter table public.groups
  add column if not exists ai_features_enabled boolean not null default true;

-- 2. Vlog & Clip AI metadata columns
alter table public.vlogs
  add column if not exists subtitles_path text,
  add column if not exists magic_cut_path text,
  add column if not exists use_magic_cut boolean not null default false,
  add column if not exists subtitles_vtt text;

drop policy if exists "owner updates own vlog" on public.vlogs;
create policy "owner updates own vlog" on public.vlogs
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

alter table public.clips
  add column if not exists trim_start_sec numeric,
  add column if not exists trim_end_sec numeric,
  add column if not exists captions_json jsonb;

-- 3. Group recaps table (Weekly Recap, Yearly Wrapped, On This Day)
create table if not exists public.group_recaps (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  kind text not null check (kind in ('weekly', 'yearly', 'on_this_day')),
  period_label text not null,
  days_filmed int not null default 0,
  total_days int not null default 7,
  moments_count int not null default 0,
  reactions_count int not null default 0,
  most_watched_vlog_id uuid references public.vlogs(id) on delete set null,
  most_watched_label text,
  video_path text,
  created_at timestamptz not null default now()
);

create index if not exists idx_group_recaps_group_kind_created
  on public.group_recaps (group_id, kind, created_at desc);

alter table public.group_recaps enable row level security;

drop policy if exists "members read recaps" on public.group_recaps;
create policy "members read recaps" on public.group_recaps
  for select to authenticated using (public.is_member(group_id));

drop policy if exists "members insert recaps" on public.group_recaps;
create policy "members insert recaps" on public.group_recaps
  for insert to authenticated with check (public.is_member(group_id));

-- 4. Allow authenticated group members to enqueue AI video_jobs
drop policy if exists "members queue ai jobs" on public.video_jobs;
create policy "members queue ai jobs" on public.video_jobs
  for insert to authenticated with check (
    public.is_member(group_id)
    and type in ('autoedit', 'subtitles', 'recap')
  );

-- Also ensure 'clips' bucket allows text/vtt for WebVTT subtitles
update storage.buckets
set
  allowed_mime_types = array[
    'video/mp4', 'video/quicktime',
    'image/jpeg', 'image/png', 'image/webp',
    'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/wav',
    'text/vtt', 'text/plain'
  ]
where id = 'clips';

-- 5. Sunday 8:00 PM IST (14:30 UTC on Sunday) Weekly Recap cron
do $$
begin
  perform cron.unschedule('weekly-recap-sunday');
exception when others then null;
end $$;

select
  cron.schedule(
    'weekly-recap-sunday',
    '30 14 * * 0',
    $$
    select
      net.http_post(
        url := 'https://aiqcxtixbbrmboowrxyg.supabase.co/functions/v1/weekly-recap',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1), '')
        ),
        body := '{}'::jsonb
      ) as request_id;
    $$
  );

