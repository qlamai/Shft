-- =========================================
-- STAGE 2: group settings (pick time, deadline, time zone, clip rules)
-- =========================================
alter table public.groups
  add column timezone text not null default 'Asia/Kolkata',
  add column pick_hour int not null default 9 check (pick_hour between 6 and 12),
  add column deadline_hour int not null default 24 check (deadline_hour in (20, 22, 24)),
  add column clip_seconds int not null default 10 check (clip_seconds in (5, 10, 15)),
  add column max_clips int not null default 10 check (max_clips in (5, 10, 20)),
  add column skips_per_week int not null default 1 check (skips_per_week between 0 and 2),
  add column pick_mode text not null default 'fair' check (pick_mode in ('fair', 'random', 'host')),
  add column invite_policy text not null default 'everyone' check (invite_policy in ('everyone', 'owner'));

-- per-person settings inside a group (members may only change these two columns)
alter table public.group_members
  add column muted boolean not null default false,
  add column reminders boolean not null default true;
revoke update on public.group_members from authenticated;
grant update (muted, reminders) on public.group_members to authenticated;
create policy "update own membership" on public.group_members
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- new pick status: skipped (nobody left to pass the turn to)
alter table public.daily_picks drop constraint daily_picks_status_check;
alter table public.daily_picks add constraint daily_picks_status_check
  check (status in ('waiting', 'posted', 'missed', 'skipped'));

-- "today" now follows each group's own time zone
create or replace function public.group_today(p_group_id uuid)
returns table (pick_id uuid, picked_user uuid, status text, deadline timestamptz, clip_count int)
language plpgsql security definer stable
set search_path = public
as $$
begin
  if not public.is_member(p_group_id) then
    raise exception 'Not a member of this group';
  end if;
  return query
    select dp.id, dp.user_id, dp.status, dp.deadline,
           (select count(*)::int from public.clips c where c.pick_id = dp.id)
    from public.daily_picks dp
    join public.groups g on g.id = dp.group_id
    where dp.group_id = p_group_id
      and dp.pick_date = (now() at time zone g.timezone)::date;
end;
$$;

-- =========================================
-- STAGE 2: skip my turn (the turn passes to whoever waited longest)
-- =========================================
create table public.skips (
  id uuid primary key default gen_random_uuid(),
  pick_id uuid not null references public.daily_picks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.skips enable row level security;
create policy "read own skips" on public.skips
  for select to authenticated using (user_id = auth.uid());

create or replace function public.skip_turn(p_pick_id uuid)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  pick public.daily_picks;
  g public.groups;
  used int;
  next_user uuid;
begin
  select * into pick from public.daily_picks where id = p_pick_id for update;
  if pick.id is null or pick.user_id <> auth.uid() then
    raise exception 'Not your pick';
  end if;
  if pick.status <> 'waiting' or now() > pick.deadline then
    raise exception 'Too late to skip';
  end if;
  if exists (select 1 from public.clips where pick_id = pick.id) then
    raise exception 'Delete your clips before passing your turn';
  end if;

  select * into g from public.groups where id = pick.group_id;
  select count(*) into used
    from public.skips s join public.daily_picks dp on dp.id = s.pick_id
    where s.user_id = auth.uid() and dp.group_id = pick.group_id
      and s.created_at > now() - interval '7 days';
  if used >= g.skips_per_week then
    raise exception 'No skips left this week';
  end if;

  insert into public.skips (pick_id, user_id) values (pick.id, auth.uid());

  select gm.user_id into next_user
    from public.group_members gm
    left join lateral (
      select max(dp2.pick_date) as last_date
      from public.daily_picks dp2
      where dp2.group_id = gm.group_id and dp2.user_id = gm.user_id
    ) lp on true
    where gm.group_id = pick.group_id
      and gm.user_id not in (select s.user_id from public.skips s where s.pick_id = pick.id)
    order by lp.last_date nulls first, random()
    limit 1;

  if next_user is null then
    update public.daily_picks set status = 'skipped' where id = pick.id;
    return null;
  end if;

  update public.daily_picks set user_id = next_user where id = pick.id;
  return next_user;  -- the app then calls the notify function for this person
end;
$$;

-- =========================================
-- STAGE 2: group streaks (shared, with a weekly freeze)
-- =========================================
create table public.group_streaks (
  group_id uuid primary key references public.groups(id) on delete cascade,
  current int not null default 0,
  best int not null default 0,
  freezes_left int not null default 1,
  last_posted_date date,
  updated_at timestamptz not null default now()
);
alter table public.group_streaks enable row level security;
create policy "members read streak" on public.group_streaks
  for select to authenticated using (public.is_member(group_id));

create or replace function public.bump_streak()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.status = 'posted' and old.status <> 'posted' then
    insert into public.group_streaks (group_id, current, best, last_posted_date)
    values (new.group_id, 1, 1, new.pick_date)
    on conflict (group_id) do update set
      current = case
        when public.group_streaks.last_posted_date = new.pick_date - 1 then public.group_streaks.current + 1
        when public.group_streaks.last_posted_date = new.pick_date then public.group_streaks.current
        else 1 end,
      last_posted_date = new.pick_date,
      updated_at = now();
    update public.group_streaks set best = greatest(best, current) where group_id = new.group_id;
  end if;
  return new;
end;
$$;

create trigger on_pick_posted
  after update of status on public.daily_picks
  for each row execute function public.bump_streak();

-- Runs from cron just after each deadline: marks missed days, uses a freeze or resets the streak
create or replace function public.close_day()
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  r record;
begin
  for r in
    update public.daily_picks set status = 'missed'
    where status = 'waiting' and deadline < now()
    returning group_id, pick_date
  loop
    update public.group_streaks set
      current = case when freezes_left > 0 then current else 0 end,
      last_posted_date = case when freezes_left > 0 then r.pick_date else last_posted_date end,
      freezes_left = greatest(freezes_left - 1, 0),
      updated_at = now()
    where group_id = r.group_id;
  end loop;
end;
$$;

-- =========================================
-- STAGE 2: daily idea prompts, video/selfie replies, badges
-- =========================================
create table public.daily_prompts (
  id uuid primary key default gen_random_uuid(),
  prompt_date date not null,
  language text not null default 'en',
  text text not null,
  unique (prompt_date, language)
);
alter table public.daily_prompts enable row level security;
create policy "everyone reads prompts" on public.daily_prompts
  for select to authenticated using (true);

create table public.replies (
  id uuid primary key default gen_random_uuid(),
  vlog_id uuid not null references public.vlogs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('video', 'selfie')),
  storage_path text not null,
  created_at timestamptz not null default now()
);
alter table public.replies enable row level security;
create policy "members read replies" on public.replies
  for select to authenticated using (
    exists (select 1 from public.vlogs v where v.id = vlog_id and public.is_member(v.group_id)));
create policy "members reply" on public.replies
  for insert to authenticated with check (
    user_id = auth.uid() and exists (
      select 1 from public.vlogs v where v.id = vlog_id and public.is_member(v.group_id)));
create policy "delete own reply" on public.replies
  for delete to authenticated using (user_id = auth.uid());

-- replies bucket, path: {group_id}/{vlog_id}/{reply_id}.mp4 or .jpg
insert into storage.buckets (id, name, public) values ('replies', 'replies', false)
on conflict (id) do nothing;
create policy "members watch replies" on storage.objects
  for select to authenticated using (
    bucket_id = 'replies' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy "members upload replies" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'replies' and public.is_member(((storage.foldername(name))[1])::uuid));

create table public.badges (
  code text primary key,
  title text not null,
  description text not null
);
create table public.user_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_code text not null references public.badges(code),
  group_id uuid not null references public.groups(id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_code, group_id)
);
alter table public.badges enable row level security;
alter table public.user_badges enable row level security;
create policy "everyone reads badges" on public.badges for select to authenticated using (true);
create policy "members read earned badges" on public.user_badges
  for select to authenticated using (public.is_member(group_id));

insert into public.badges (code, title, description) values
  ('first_vlog', 'First day', 'Posted your first vlog'),
  ('streak_7', 'On fire', 'Your group posted 7 days in a row'),
  ('streak_30', 'Unbreakable', 'Your group kept a 30-day streak'),
  ('early_bird', 'Early bird', 'Posted before noon'),
  ('night_owl', 'Night owl', 'Posted after 11 PM'),
  ('hype_friend', 'Hype friend', 'Reacted to 50 vlogs');

-- =========================================
-- STAGE 2: creative tools (text, stickers, filters, music) and gallery uploads
-- =========================================
alter table public.clips
  add column overlays jsonb not null default '[]'::jsonb,   -- text, stickers, filter name, positions
  add column source text not null default 'camera' check (source in ('camera', 'gallery')),
  add column music_track_id text;

create table public.music_tracks (
  id text primary key,
  title text not null,
  artist text not null,
  license text not null,          -- keep proof of the licence for every track
  storage_path text not null,
  duration_sec int not null,
  mood text
);
alter table public.music_tracks enable row level security;
create policy "everyone reads tracks" on public.music_tracks for select to authenticated using (true);

-- =========================================
-- STAGE 2: contact friend-finder (private hashes, opt-in only)
-- =========================================
create table public.contact_hashes (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  phone_hash text not null,
  discoverable boolean not null default false
);
alter table public.contact_hashes enable row level security;
create policy "own contact hash" on public.contact_hashes
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.find_friends(p_hashes text[])
returns table (id uuid, name text, username text, avatar_url text)
language sql security definer stable
set search_path = public
as $$
  select p.id, p.name, p.username, p.avatar_url
  from public.contact_hashes ch
  join public.profiles p on p.id = ch.user_id
  where ch.discoverable and ch.phone_hash = any(p_hashes) and p.id <> auth.uid()
  limit 200;
$$;

-- =========================================
-- STAGE 2-3: video processing jobs (stitching, subtitles, recaps, AI auto-edit)
-- =========================================
alter table public.vlogs
  add column stitched_path text,
  add column cover_path text,
  add column duration_sec numeric;

create table public.video_jobs (
  id uuid primary key default gen_random_uuid(),
  vlog_id uuid references public.vlogs(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  type text not null check (type in ('stitch', 'subtitles', 'recap', 'autoedit')),
  status text not null default 'queued' check (status in ('queued', 'processing', 'done', 'failed')),
  output_path text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.video_jobs enable row level security;
create policy "members read jobs" on public.video_jobs
  for select to authenticated using (public.is_member(group_id));

-- queue a stitch job automatically when a vlog is posted
create or replace function public.queue_stitch()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.video_jobs (vlog_id, group_id, type) values (new.id, new.group_id, 'stitch');
  return new;
end;
$$;
create trigger on_vlog_posted
  after insert on public.vlogs
  for each row execute function public.queue_stitch();

-- =========================================
-- STAGE 3: shft+ subscription status (written only by the RevenueCat webhook)
-- =========================================
create table public.subscriptions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'plus')),
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
create policy "read own subscription" on public.subscriptions
  for select to authenticated using (user_id = auth.uid());

-- =========================================
-- STAGE 2: increase clips bucket size limit and add audio MIME types for voiceovers
-- =========================================
update storage.buckets
set
  file_size_limit = 52428800,
  allowed_mime_types = array[
    'video/mp4', 'video/quicktime',
    'image/jpeg', 'image/png', 'image/webp',
    'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/wav'
  ]
where id = 'clips';
