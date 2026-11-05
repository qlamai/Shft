-- =========================================================
-- 1. TABLES
-- =========================================================

-- One profile per logged-in user
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  username text unique check (username ~ '^[a-z0-9_.]{3,20}$'),
  avatar_url text,
  created_at timestamptz not null default now()
);

-- Push tokens are private: only the owner and the server can read them
create table public.push_tokens (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  token text not null,
  updated_at timestamptz not null default now()
);

-- Friend groups
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text unique not null default upper(substr(md5(random()::text), 1, 8)),
  color text not null default '#FF7A2F',
  emoji text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Who is in which group
create table public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- One pick per group per day
create table public.daily_picks (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  pick_date date not null,
  deadline timestamptz not null,
  status text not null default 'waiting' check (status in ('waiting', 'posted', 'missed')),
  unique (group_id, pick_date)
);

-- Short clips recorded by the picked person during the day
create table public.clips (
  id uuid primary key default gen_random_uuid(),
  pick_id uuid not null references public.daily_picks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  duration_sec numeric,
  position int not null,
  recorded_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- A vlog = the posted set of clips for one pick
create table public.vlogs (
  id uuid primary key default gen_random_uuid(),
  pick_id uuid not null unique references public.daily_picks(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  caption text,
  posted_at timestamptz not null default now()
);

create table public.reactions (
  vlog_id uuid not null references public.vlogs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  primary key (vlog_id, user_id, emoji)
);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  vlog_id uuid not null references public.vlogs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);

-- Who watched which vlog (for the "watch rate" metric)
create table public.vlog_views (
  vlog_id uuid not null references public.vlogs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (vlog_id, user_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_user_id uuid references public.profiles(id) on delete cascade,
  vlog_id uuid references public.vlogs(id) on delete cascade,
  comment_id uuid references public.comments(id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now()
);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

-- =========================================================
-- 2. HELPERS: is the logged-in user in this group?
-- =========================================================

create or replace function public.is_member(g uuid)
returns boolean
language sql security definer stable
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = g and user_id = auth.uid()
  );
$$;

-- How many clips a pick has (used by the 10-clip limit)
create or replace function public.clip_count(p_pick_id uuid)
returns int
language sql security definer stable
set search_path = public
as $$
  select count(*)::int from public.clips where pick_id = p_pick_id;
$$;

-- =========================================================
-- 3. ACTIONS THE APP CALLS (RPC functions)
-- =========================================================

-- Create a group and make the creator its owner
create or replace function public.create_group(
  p_name text,
  p_color text default '#FF7A2F',
  p_emoji text default null
)
returns public.groups
language plpgsql security definer
set search_path = public
as $$
declare
  new_group public.groups;
begin
  insert into public.groups (name, color, emoji, created_by)
  values (p_name, p_color, p_emoji, auth.uid())
  returning * into new_group;

  insert into public.group_members (group_id, user_id, role)
  values (new_group.id, auth.uid(), 'owner');

  return new_group;
end;
$$;

-- Join a group with its invite code (max 10 members)
create or replace function public.join_group(p_code text)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  g_id uuid;
  member_count int;
begin
  select id into g_id from public.groups where invite_code = upper(trim(p_code));
  if g_id is null then
    raise exception 'Invalid invite code';
  end if;

  select count(*) into member_count from public.group_members where group_id = g_id;
  if member_count >= 10 then
    raise exception 'This group is full';
  end if;

  insert into public.group_members (group_id, user_id)
  values (g_id, auth.uid())
  on conflict do nothing;

  return g_id;
end;
$$;

-- Post today's vlog (only the picked person, only before the deadline)
create or replace function public.post_vlog(p_pick_id uuid, p_caption text default null)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  pick public.daily_picks;
  new_vlog_id uuid;
begin
  select * into pick from public.daily_picks where id = p_pick_id;

  if pick.id is null or pick.user_id <> auth.uid() then
    raise exception 'Not your pick';
  end if;
  if pick.status = 'posted' then
    raise exception 'Already posted today';
  end if;
  if pick.status = 'missed' or now() > pick.deadline then
    raise exception 'Posting time is over';
  end if;
  if not exists (select 1 from public.clips where pick_id = p_pick_id) then
    raise exception 'Record at least one clip first';
  end if;

  insert into public.vlogs (pick_id, group_id, user_id, caption)
  values (pick.id, pick.group_id, pick.user_id, p_caption)
  returning id into new_vlog_id;

  update public.daily_picks set status = 'posted' where id = pick.id;

  return new_vlog_id;
end;
$$;

-- Is a username free? (profiles are private, so the app asks the server)
create or replace function public.username_available(p_username text)
returns boolean
language sql security definer stable
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles where username = lower(p_username)
  );
$$;

-- Today's status for a group: who is picked and how many clips so far
-- (lets friends see "4 moments recorded" without seeing the clips)
create or replace function public.group_today(p_group_id uuid)
returns table (
  pick_id uuid,
  picked_user uuid,
  status text,
  deadline timestamptz,
  clip_count int
)
language plpgsql security definer stable
set search_path = public
as $$
begin
  if not public.is_member(p_group_id) then
    raise exception 'Not a member of this group';
  end if;

  return query
  select
    dp.id,
    dp.user_id,
    dp.status,
    dp.deadline,
    (select count(*)::int from public.clips c where c.pick_id = dp.id)
  from public.daily_picks dp
  where dp.group_id = p_group_id
    and dp.pick_date = (now() at time zone 'Asia/Kolkata')::date;
end;
$$;

-- =========================================================
-- 4. SECURITY RULES (Row Level Security)
-- =========================================================

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.daily_picks enable row level security;
alter table public.clips enable row level security;
alter table public.vlogs enable row level security;
alter table public.reactions enable row level security;
alter table public.comments enable row level security;
alter table public.vlog_views enable row level security;
alter table public.reports enable row level security;
alter table public.blocks enable row level security;
alter table public.push_tokens enable row level security;

-- push_tokens: only your own
create policy "own push token" on public.push_tokens
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- profiles: you see yourself and people who share a group with you
create policy "read profiles" on public.profiles
  for select to authenticated using (
    id = auth.uid() or exists (
      select 1 from public.group_members a
      join public.group_members b on a.group_id = b.group_id
      where a.user_id = auth.uid() and b.user_id = profiles.id
    )
  );

create policy "insert own profile" on public.profiles
  for insert to authenticated with check (id = auth.uid());

create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid());

-- groups: members can see their groups (creating/joining goes through the RPCs)
create policy "members read group" on public.groups
  for select to authenticated using (public.is_member(id));

create policy "owner renames group" on public.groups
  for update to authenticated using (created_by = auth.uid());

-- group_members: members see each other; you can leave a group
create policy "members read members" on public.group_members
  for select to authenticated using (public.is_member(group_id));

create policy "leave group" on public.group_members
  for delete to authenticated using (user_id = auth.uid());

-- daily_picks: members can see picks (only the server creates them)
create policy "members read picks" on public.daily_picks
  for select to authenticated using (public.is_member(group_id));

-- clips: you always see your own; the group sees them only after the vlog is posted
create policy "read clips" on public.clips
  for select to authenticated using (
    user_id = auth.uid()
    or exists (
      select 1 from public.daily_picks dp
      where dp.id = pick_id
        and dp.status = 'posted'
        and public.is_member(dp.group_id)
    )
  );

create policy "picked user adds clips" on public.clips
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = pick_id
        and dp.user_id = auth.uid()
        and dp.status = 'waiting'
        and now() <= dp.deadline
    )
    and public.clip_count(pick_id) < 10
    and coalesce(duration_sec, 0) < 11
  );

create policy "picked user deletes clips" on public.clips
  for delete to authenticated using (
    user_id = auth.uid()
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = pick_id and dp.status = 'waiting'
    )
  );

-- vlogs: members can see (posting goes through post_vlog)
create policy "members read vlogs" on public.vlogs
  for select to authenticated using (public.is_member(group_id));

create policy "owner deletes vlog" on public.vlogs
  for delete to authenticated using (user_id = auth.uid());

-- reactions
create policy "members read reactions" on public.reactions
  for select to authenticated using (
    exists (select 1 from public.vlogs v where v.id = vlog_id and public.is_member(v.group_id))
  );

create policy "members react" on public.reactions
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.vlogs v where v.id = vlog_id and public.is_member(v.group_id))
  );

create policy "remove own reaction" on public.reactions
  for delete to authenticated using (user_id = auth.uid());

-- comments
create policy "members read comments" on public.comments
  for select to authenticated using (
    exists (select 1 from public.vlogs v where v.id = vlog_id and public.is_member(v.group_id))
  );

create policy "members comment" on public.comments
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.vlogs v where v.id = vlog_id and public.is_member(v.group_id))
  );

create policy "delete own comment" on public.comments
  for delete to authenticated using (user_id = auth.uid());

-- views
create policy "members read views" on public.vlog_views
  for select to authenticated using (
    exists (select 1 from public.vlogs v where v.id = vlog_id and public.is_member(v.group_id))
  );

create policy "log own view" on public.vlog_views
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from public.vlogs v where v.id = vlog_id and public.is_member(v.group_id))
  );

-- reports: anyone can report; only admin reads them in the dashboard
create policy "file report" on public.reports
  for insert to authenticated with check (reporter_id = auth.uid());

-- blocks: manage your own block list
create policy "read own blocks" on public.blocks
  for select to authenticated using (blocker_id = auth.uid());

create policy "block someone" on public.blocks
  for insert to authenticated with check (blocker_id = auth.uid());

create policy "unblock" on public.blocks
  for delete to authenticated using (blocker_id = auth.uid());

-- =========================================================
-- 5. VIDEO STORAGE (private bucket "clips", public bucket "avatars")
-- =========================================================
-- File path for clips: {group_id}/{pick_id}/{clip_id}.mp4

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('clips', 'clips', false, 15728640, array['video/mp4', 'video/quicktime', 'image/jpeg']), -- 15 MB max
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png'])                   -- 2 MB max
on conflict (id) do nothing;

create policy "watch clips" on storage.objects
  for select to authenticated using (
    bucket_id = 'clips'
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = ((storage.foldername(name))[2])::uuid
        and dp.group_id = ((storage.foldername(name))[1])::uuid
        and (
          dp.user_id = auth.uid()
          or (dp.status = 'posted' and public.is_member(dp.group_id))
        )
    )
  );

create policy "picked user uploads clips" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'clips'
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = ((storage.foldername(name))[2])::uuid
        and dp.group_id = ((storage.foldername(name))[1])::uuid
        and dp.user_id = auth.uid()
        and dp.status = 'waiting'
        and now() <= dp.deadline
    )
  );

create policy "picked user deletes own clips" on storage.objects
  for delete to authenticated using (
    bucket_id = 'clips'
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = ((storage.foldername(name))[2])::uuid
        and dp.user_id = auth.uid()
        and dp.status = 'waiting'
    )
  );

-- avatars: path = {user_id}/avatar.jpg
create policy "upload own avatar" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "replace own avatar" on storage.objects
  for update to authenticated using (
    bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
  );

