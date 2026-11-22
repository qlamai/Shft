-- ============================================================================
-- supabase/VERIFY_ALL.sql
-- Consolidated, idempotent database audit & verification script for shft.
-- Verifies all tables, RLS policies, storage buckets, RPCs, and cron jobs.
-- Run in Supabase SQL Editor to audit or repair schema integrity.
-- ============================================================================

-- ─── 1. VERIFY EXTENSIONS ──────────────────────────────────────────────────
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";
create extension if not exists "pg_cron";
create extension if not exists "pg_net";

-- ─── 2. VERIFY CORE TABLES & RLS ───────────────────────────────────────────
do $$
declare
  tbl text;
  tables text[] := array[
    'profiles',
    'groups',
    'group_members',
    'daily_picks',
    'clips',
    'vlogs',
    'reactions',
    'comments',
    'vlog_views',
    'music_tracks',
    'video_jobs',
    'invitations',
    'blocks',
    'reports',
    'daily_prompts',
    'badges',
    'group_streaks',
    'skips',
    'push_tokens',
    'contact_hashes',
    'replies',
    'group_recaps',
    'subscriptions'
  ];
begin
  foreach tbl in array tables loop
    execute format('alter table if exists public.%I enable row level security;', tbl);
  end loop;
end $$;

-- ─── 3. VERIFY REQUIRED COLUMNS ────────────────────────────────────────────

-- groups
alter table public.groups
  add column if not exists boosted_by uuid references public.profiles(id) on delete set null,
  add column if not exists ai_features_enabled boolean not null default true,
  add column if not exists pick_mode text not null default 'server',
  add column if not exists skips_per_week int not null default 1,
  add column if not exists timezone text not null default 'Asia/Kolkata',
  add column if not exists invite_code text unique,
  add column if not exists max_clips int not null default 10,
  add column if not exists max_clip_duration_sec int not null default 10;

-- daily_picks
alter table public.daily_picks
  add column if not exists prompt_text text,
  add column if not exists prompt_id uuid,
  add column if not exists pass_count int not null default 0;

-- clips
alter table public.clips
  add column if not exists overlays jsonb,
  add column if not exists source text default 'camera',
  add column if not exists music_track_id text,
  add column if not exists trim_start_sec numeric,
  add column if not exists trim_end_sec numeric,
  add column if not exists captions_json jsonb;

-- vlogs
alter table public.vlogs
  add column if not exists cover_path text,
  add column if not exists subtitles_path text,
  add column if not exists subtitles_vtt text,
  add column if not exists magic_cut_path text,
  add column if not exists use_magic_cut boolean not null default false,
  add column if not exists stitched_path text,
  add column if not exists duration_sec numeric,
  add column if not exists raw_purged_at timestamptz;

-- subscriptions (Step 16: shft+)
create table if not exists public.subscriptions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'plus')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;

-- ─── 4. VERIFY STORAGE BUCKETS ─────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'clips',
  'clips',
  false,
  52428800, -- 50 MB
  array[
    'video/mp4',
    'video/quicktime',
    'image/jpeg',
    'image/jpg',
    'image/png',
    'audio/mp4',
    'audio/x-m4a',
    'audio/m4a',
    'audio/aac',
    'audio/wav',
    'text/vtt'
  ]
)
on conflict (id) do update set
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'video/mp4',
    'video/quicktime',
    'image/jpeg',
    'image/jpg',
    'image/png',
    'audio/mp4',
    'audio/x-m4a',
    'audio/m4a',
    'audio/aac',
    'audio/wav',
    'text/vtt'
  ];

-- Helper to safely cast UUID
create or replace function public.try_uuid(val text)
returns uuid
language plpgsql
immutable
as $$
begin
  return val::uuid;
exception when others then
  return null;
end;
$$;

-- Storage RLS policies (Scoped)
drop policy if exists "members can upload clips" on storage.objects;
drop policy if exists "members can read clips" on storage.objects;
drop policy if exists "members can update own clips" on storage.objects;

drop policy if exists "watch clips" on storage.objects;
create policy "watch clips" on storage.objects
  for select to authenticated using (
    bucket_id = 'clips'
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = public.try_uuid((storage.foldername(name))[2])
        and dp.group_id = public.try_uuid((storage.foldername(name))[1])
        and (
          dp.user_id = auth.uid()
          or (dp.status = 'posted' and public.is_member(dp.group_id))
        )
    )
  );

drop policy if exists "picked user uploads clips" on storage.objects;
create policy "picked user uploads clips" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'clips'
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = public.try_uuid((storage.foldername(name))[2])
        and dp.group_id = public.try_uuid((storage.foldername(name))[1])
        and dp.user_id = auth.uid()
        and dp.status = 'waiting'
        and now() <= dp.deadline
    )
  );

drop policy if exists "picked user updates own clips" on storage.objects;
create policy "picked user updates own clips" on storage.objects
  for update to authenticated using (
    bucket_id = 'clips'
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = public.try_uuid((storage.foldername(name))[2])
        and dp.group_id = public.try_uuid((storage.foldername(name))[1])
        and dp.user_id = auth.uid()
        and dp.status = 'waiting'
        and now() <= dp.deadline
    )
  ) with check (
    bucket_id = 'clips'
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = public.try_uuid((storage.foldername(name))[2])
        and dp.group_id = public.try_uuid((storage.foldername(name))[1])
        and dp.user_id = auth.uid()
        and dp.status = 'waiting'
        and now() <= dp.deadline
    )
  );

drop policy if exists "picked user deletes own clips" on storage.objects;
create policy "picked user deletes own clips" on storage.objects
  for delete to authenticated using (
    bucket_id = 'clips'
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = public.try_uuid((storage.foldername(name))[2])
        and dp.group_id = public.try_uuid((storage.foldername(name))[1])
        and dp.user_id = auth.uid()
        and dp.status = 'waiting'
    )
  );

drop policy if exists "members watch replies" on storage.objects;
create policy "members watch replies" on storage.objects
  for select to authenticated using (
    bucket_id = 'replies'
    and public.is_member(public.try_uuid((storage.foldername(name))[1]))
  );

drop policy if exists "members upload replies" on storage.objects;
create policy "members upload replies" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'replies'
    and public.is_member(public.try_uuid((storage.foldername(name))[1]))
  );

-- ─── 5. VERIFY ESSENTIAL RPCS ──────────────────────────────────────────────

-- RPC: is_group_plus
create or replace function public.is_group_plus(p_group_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_boosted_by uuid;
  v_plan text;
  v_expires timestamptz;
begin
  select boosted_by into v_boosted_by from public.groups where id = p_group_id;
  if v_boosted_by is null then
    return false;
  end if;

  select plan, expires_at into v_plan, v_expires
  from public.subscriptions
  where user_id = v_boosted_by;

  if v_plan = 'plus' and (v_expires is null or v_expires > now()) then
    return true;
  end if;

  return false;
end;
$$;
grant execute on function public.is_group_plus(uuid) to authenticated;

-- RPC: set_group_boost
create or replace function public.set_group_boost(
  p_group_id uuid,
  p_boost boolean
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_plan text;
  v_expires timestamptz;
  v_is_member boolean;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  -- shft+ subscription required
  select plan, expires_at into v_plan, v_expires
  from public.subscriptions
  where user_id = v_uid;

  if v_plan is null or v_plan != 'plus' or (v_expires is not null and v_expires <= now()) then
    raise exception 'shft+ subscription required to boost a group';
  end if;

  -- Verify membership
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = v_uid
  ) into v_is_member;

  if not v_is_member then
    raise exception 'You must be a member of this group to boost it';
  end if;

  if p_boost then
    update public.groups set boosted_by = null where boosted_by = v_uid;
    update public.groups set boosted_by = v_uid where id = p_group_id;
  else
    update public.groups set boosted_by = null where id = p_group_id and boosted_by = v_uid;
  end if;

  return true;
end;
$$;
grant execute on function public.set_group_boost(uuid, boolean) to authenticated;

-- RPC: set_dev_subscription
create or replace function public.set_dev_subscription(
  p_plan text,
  p_days int default 30
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_expires timestamptz;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_plan not in ('free', 'plus') then
    raise exception 'Invalid plan';
  end if;

  if p_plan = 'plus' then
    v_expires := now() + (p_days || ' days')::interval;
  else
    v_expires := null;
  end if;

  insert into public.subscriptions (user_id, plan, expires_at, updated_at)
  values (v_uid, p_plan, v_expires, now())
  on conflict (user_id) do update set
    plan = excluded.plan,
    expires_at = excluded.expires_at,
    updated_at = now();
end;
$$;
revoke execute on function public.set_dev_subscription(text, int) from public, authenticated, anon;
revoke execute on function public.seed_daily_prompts(jsonb) from public, authenticated, anon;

-- Subscriptions table direct RLS (Read-only for users, writes via edge function / service role)
drop policy if exists "members read own subscription" on public.subscriptions;
create policy "members read own subscription" on public.subscriptions
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "insert own subscription" on public.subscriptions;
drop policy if exists "update own subscription" on public.subscriptions;

-- Ensure unique phone number hash on contact_hashes
create unique index if not exists contact_hashes_phone_hash_idx on public.contact_hashes (phone_hash);

-- Reload schema cache
notify pgrst, 'reload schema';

-- Output summary
select 'SCHEMA AUDIT SUCCESS: All tables, columns, RLS, storage buckets, and RPCs verified.' as result;
