-- =========================================================
-- supabase/migrations/0008_audit_fixes.sql
-- Audit Fixes (Items 32-35)
-- =========================================================

-- 1. Helper function to safely parse UUIDs without throwing cast exceptions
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

-- 2. Drop overly permissive storage & subscription policies
drop policy if exists "members can upload clips" on storage.objects;
drop policy if exists "members can read clips" on storage.objects;
drop policy if exists "members can update own clips" on storage.objects;
drop policy if exists "insert own subscription" on public.subscriptions;
drop policy if exists "update own subscription" on public.subscriptions;

-- Revoke seed function from client roles
revoke execute on function public.seed_daily_prompts(jsonb) from public, authenticated, anon;

-- 3. Scoped storage.objects policies using try_uuid()
drop policy if exists "watch clips" on storage.objects;
create policy "watch clips" on storage.objects
  for select to authenticated using (
    bucket_id = 'clips'
    and (
      (storage.foldername(name))[1] = 'music'
      or (
        (storage.foldername(name))[2] = 'recaps'
        and public.is_member(public.try_uuid((storage.foldername(name))[1]))
      )
      or exists (
        select 1 from public.daily_picks dp
        where dp.id = public.try_uuid((storage.foldername(name))[2])
          and dp.group_id = public.try_uuid((storage.foldername(name))[1])
          and (
            dp.user_id = auth.uid()
            or (dp.status = 'posted' and public.is_member(dp.group_id))
          )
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

-- 4. Block relationship helper & enforcement on vlogs, comments, and replies
create or replace function public.is_blocked(a uuid, b uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b)
       or (blocker_id = b and blocked_id = a)
  );
$$;

drop policy if exists "members read vlogs" on public.vlogs;
create policy "members read vlogs" on public.vlogs
  for select to authenticated using (
    public.is_member(group_id)
    and not public.is_blocked(auth.uid(), user_id)
  );

drop policy if exists "members read comments" on public.comments;
create policy "members read comments" on public.comments
  for select to authenticated using (
    exists (
      select 1 from public.vlogs v
      where v.id = vlog_id
        and public.is_member(v.group_id)
        and not public.is_blocked(auth.uid(), v.user_id)
    )
    and not public.is_blocked(auth.uid(), user_id)
  );

drop policy if exists "members comment" on public.comments;
create policy "members comment" on public.comments
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.vlogs v
      where v.id = vlog_id
        and public.is_member(v.group_id)
        and not public.is_blocked(auth.uid(), v.user_id)
    )
  );

drop policy if exists "members read replies" on public.replies;
create policy "members read replies" on public.replies
  for select to authenticated using (
    exists (
      select 1 from public.vlogs v
      where v.id = vlog_id
        and public.is_member(v.group_id)
        and not public.is_blocked(auth.uid(), v.user_id)
    )
    and not public.is_blocked(auth.uid(), user_id)
  );

drop policy if exists "members reply" on public.replies;
create policy "members reply" on public.replies
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.vlogs v
      where v.id = vlog_id
        and public.is_member(v.group_id)
        and not public.is_blocked(auth.uid(), v.user_id)
    )
  );

-- 5. Tighten owner updates group, clip updates, drop recap insert, scope AI jobs
drop policy if exists "owner updates group" on public.groups;
create policy "owner updates group" on public.groups
  for update to authenticated
  using (
    created_by = auth.uid()
    or exists (
      select 1 from public.group_members gm
      where gm.group_id = id and gm.user_id = auth.uid() and gm.role = 'owner'
    )
  )
  with check (
    created_by = auth.uid()
    or exists (
      select 1 from public.group_members gm
      where gm.group_id = id and gm.user_id = auth.uid() and gm.role = 'owner'
    )
  );

drop policy if exists "picked user updates clips" on public.clips;
create policy "picked user updates clips" on public.clips
  for update to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = pick_id
        and dp.status = 'waiting'
        and now() <= dp.deadline
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = pick_id
        and dp.status = 'waiting'
        and now() <= dp.deadline
    )
  );

drop policy if exists "members insert recaps" on public.group_recaps;

drop policy if exists "members queue ai jobs" on public.video_jobs;
create policy "members queue ai jobs" on public.video_jobs
  for insert to authenticated with check (
    public.is_member(group_id)
    and type in ('autoedit', 'subtitles', 'recap')
    and (
      vlog_id is null
      or exists (
        select 1 from public.vlogs v
        where v.id = vlog_id and v.group_id = video_jobs.group_id
      )
    )
  );

-- 6. Drop & recreate RPCs with search_path = public and updated return types
drop function if exists public.is_group_plus(uuid);
create or replace function public.is_group_plus(p_group_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_boosted_by uuid;
  v_plan text;
  v_expires_at timestamptz;
begin
  select boosted_by into v_boosted_by
  from public.groups
  where id = p_group_id;

  if v_boosted_by is null then
    return false;
  end if;

  select plan, expires_at into v_plan, v_expires_at
  from public.subscriptions
  where user_id = v_boosted_by;

  if v_plan = 'plus' and (v_expires_at is null or v_expires_at > now()) then
    return true;
  end if;

  return false;
end;
$$;

drop function if exists public.set_group_boost(uuid, boolean);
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
  v_user_id uuid;
  v_plan text;
  v_expires_at timestamptz;
  v_is_member boolean;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select plan, expires_at into v_plan, v_expires_at
  from public.subscriptions
  where user_id = v_user_id;

  if v_plan is null or v_plan <> 'plus' or (v_expires_at is not null and v_expires_at <= now()) then
    raise exception 'Only active shft+ subscribers can boost a group';
  end if;

  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = v_user_id
  ) into v_is_member;

  if not v_is_member then
    raise exception 'You must be a member of this group to boost it';
  end if;

  if p_boost then
    update public.groups
    set boosted_by = null
    where boosted_by = v_user_id;

    update public.groups
    set boosted_by = v_user_id
    where id = p_group_id;
  else
    update public.groups
    set boosted_by = null
    where id = p_group_id and boosted_by = v_user_id;
  end if;

  return true;
end;
$$;

drop function if exists public.set_dev_subscription(text, int);
create or replace function public.set_dev_subscription(
  p_plan text,
  p_days int default 30
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_expires_at timestamptz;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  if p_plan not in ('free', 'plus') then
    raise exception 'Invalid plan: %', p_plan;
  end if;

  if p_plan = 'plus' then
    v_expires_at := now() + (p_days || ' days')::interval;
  else
    v_expires_at := null;
  end if;

  insert into public.subscriptions (user_id, plan, expires_at, updated_at)
  values (v_user_id, p_plan, v_expires_at, now())
  on conflict (user_id)
  do update set
    plan = excluded.plan,
    expires_at = excluded.expires_at,
    updated_at = now();

  return jsonb_build_object(
    'user_id', v_user_id,
    'plan', p_plan,
    'expires_at', v_expires_at
  );
end;
$$;

revoke execute on function public.set_dev_subscription(text, int) from public, authenticated, anon;

-- 7. Row lock in join_group
create or replace function public.join_group(p_code text)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  g_id uuid;
  member_count int;
begin
  select id into g_id
  from public.groups
  where invite_code = upper(trim(p_code))
  for update;

  if g_id is null then
    raise exception 'Invalid invite code';
  end if;

  if exists (select 1 from public.group_members where group_id = g_id and user_id = auth.uid()) then
    return g_id;
  end if;

  select count(*) into member_count
  from public.group_members
  where group_id = g_id;

  if member_count >= 10 then
    raise exception 'This group is full';
  end if;

  insert into public.group_members (group_id, user_id)
  values (g_id, auth.uid())
  on conflict do nothing;

  return g_id;
end;
$$;

-- 8. Fix streak freeze logic in close_day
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
    insert into public.group_streaks (group_id, current, best, freezes_left, last_posted_date, updated_at)
    values (r.group_id, 0, 0, 1, null, now())
    on conflict (group_id) do update set
      current = case when public.group_streaks.current > 0 and public.group_streaks.freezes_left > 0 then public.group_streaks.current else 0 end,
      freezes_left = case when public.group_streaks.current > 0 and public.group_streaks.freezes_left > 0 then public.group_streaks.freezes_left - 1 else public.group_streaks.freezes_left end,
      updated_at = now();
  end loop;
end;
$$;

-- 9. Add raw_purged_at to public.vlogs for storage lifecycle tracking
alter table public.vlogs
  add column if not exists raw_purged_at timestamptz default null;

-- 10. Drop old 2-arg signature and create 3-arg post_vlog with p_use_magic_cut
drop function if exists public.post_vlog(uuid, text);
drop function if exists public.post_vlog(uuid, text, boolean);
create or replace function public.post_vlog(
  p_pick_id uuid,
  p_caption text default null,
  p_use_magic_cut boolean default false
)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  pick public.daily_picks;
  new_vlog_id uuid;
begin
  select * into pick from public.daily_picks where id = p_pick_id for update;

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

  insert into public.vlogs (pick_id, group_id, user_id, caption, use_magic_cut)
  values (pick.id, pick.group_id, pick.user_id, p_caption, coalesce(p_use_magic_cut, false))
  returning id into new_vlog_id;

  update public.daily_picks set status = 'posted' where id = pick.id;

  return new_vlog_id;
end;
$$;

-- =========================================================
-- 9. Unique constraint on contact_hashes.phone_hash
-- Ensures a phone number cannot be linked to multiple accounts
-- =========================================================
create unique index if not exists contact_hashes_phone_hash_idx on public.contact_hashes (phone_hash);

-- =========================================================
-- 9. Unique constraint on contact_hashes.phone_hash
-- Ensures a phone number cannot be linked to multiple accounts
-- =========================================================
create unique index if not exists contact_hashes_phone_hash_idx on public.contact_hashes (phone_hash);
