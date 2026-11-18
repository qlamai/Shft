-- =========================================================
-- supabase/migrations/0004_step13_habit.sql
-- shft Step 13: Habit system (host_pick, dynamic clip limits,
-- milestone triggers, daily prompts seed helper, and cron updates)
-- =========================================================

-- =========================================
-- 1. GROUP OWNER SETTINGS & DYNAMIC CLIP LIMITS RLS
-- =========================================

drop policy if exists "owner renames group" on public.groups;
create policy "owner updates group" on public.groups
  for update to authenticated using (
    created_by = auth.uid()
    or exists (
      select 1 from public.group_members gm
      where gm.group_id = id and gm.user_id = auth.uid() and gm.role = 'owner'
    )
  );

drop policy if exists "picked user adds clips" on public.clips;
create policy "picked user adds clips" on public.clips
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.daily_picks dp
      join public.groups g on g.id = dp.group_id
      where dp.id = pick_id
        and dp.user_id = auth.uid()
        and dp.status = 'waiting'
        and now() <= dp.deadline
        and public.clip_count(pick_id) < g.max_clips
        and coalesce(duration_sec, 0) < (g.clip_seconds + 1)
    )
  );

-- Allow picked user to update their own waiting clips (overlays, music_track_id)
drop policy if exists "picked user updates clips" on public.clips;
create policy "picked user updates clips" on public.clips
  for update to authenticated using (
    user_id = auth.uid()
    and exists (
      select 1 from public.daily_picks dp
      where dp.id = pick_id and dp.status = 'waiting'
    )
  )
  with check (user_id = auth.uid());

-- Track reminder & host-prompt delivery so 15-min cron never double-notifies
alter table public.daily_picks
  add column if not exists reminded_at timestamptz;

alter table public.groups
  add column if not exists host_prompted_date date;

-- =========================================
-- 2. HOST PICK RPC (when group.pick_mode = 'host')
-- =========================================

create or replace function public.host_pick(p_group_id uuid, p_user_id uuid)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  g public.groups;
  local_date date;
  deadline_ts timestamptz;
  new_pick_id uuid;
begin
  -- Verify caller is the group's owner
  if not exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception 'Only the group owner can choose today''s filmmaker';
  end if;

  select * into g from public.groups where id = p_group_id;
  if g.id is null then
    raise exception 'Group not found';
  end if;

  -- Verify target user is a member of this group
  if not exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id
  ) then
    raise exception 'Selected person is not in this group';
  end if;

  local_date := (now() at time zone g.timezone)::date;

  -- Ensure no pick exists for today's local date
  if exists (
    select 1 from public.daily_picks
    where group_id = p_group_id and pick_date = local_date
  ) then
    raise exception 'Someone has already been picked today';
  end if;

  -- Compute deadline in group timezone (24 -> 23:59:59)
  if g.deadline_hour = 24 then
    deadline_ts := ((local_date::text || ' 23:59:59')::timestamp at time zone g.timezone);
  else
    deadline_ts := ((local_date::text || ' ' || lpad(g.deadline_hour::text, 2, '0') || ':00:00')::timestamp at time zone g.timezone);
  end if;

  insert into public.daily_picks (group_id, user_id, pick_date, deadline, status)
  values (p_group_id, p_user_id, local_date, deadline_ts, 'waiting')
  returning id into new_pick_id;

  return new_pick_id;
end;
$$;

-- =========================================
-- 3. AUTOMATIC MILESTONE / BADGE TRIGGERS
-- =========================================

create or replace function public.award_badge(
  p_user_id uuid,
  p_badge_code text,
  p_group_id uuid
)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.user_badges (user_id, badge_code, group_id)
  values (p_user_id, p_badge_code, p_group_id)
  on conflict do nothing;
end;
$$;

-- Award first_vlog, early_bird (< 12:00 local), and night_owl (>= 23:00 local)
create or replace function public.award_vlog_badges()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  g public.groups;
  local_hour int;
  prior_vlogs int;
begin
  select * into g from public.groups where id = new.group_id;
  local_hour := extract(hour from (new.posted_at at time zone coalesce(g.timezone, 'Asia/Kolkata')))::int;

  -- first_vlog: first posted vlog by this user
  select count(*) into prior_vlogs
  from public.vlogs
  where user_id = new.user_id and id <> new.id;

  if prior_vlogs = 0 then
    perform public.award_badge(new.user_id, 'first_vlog', new.group_id);
  end if;

  -- early_bird: posted before 12:00 PM in group timezone
  if local_hour < 12 then
    perform public.award_badge(new.user_id, 'early_bird', new.group_id);
  end if;

  -- night_owl: posted at or after 11:00 PM in group timezone
  if local_hour >= 23 then
    perform public.award_badge(new.user_id, 'night_owl', new.group_id);
  end if;

  return new;
end;
$$;

drop trigger if exists on_vlog_created_badges on public.vlogs;
create trigger on_vlog_created_badges
  after insert on public.vlogs
  for each row execute function public.award_vlog_badges();

-- Extend bump_streak to award streak_7 and streak_30 badges
create or replace function public.bump_streak()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  new_current int;
  member_row record;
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

    update public.group_streaks
    set best = greatest(best, current)
    where group_id = new.group_id
    returning current into new_current;

    if new_current >= 7 then
      for member_row in
        select user_id from public.group_members where group_id = new.group_id
      loop
        perform public.award_badge(member_row.user_id, 'streak_7', new.group_id);
        if new_current >= 30 then
          perform public.award_badge(member_row.user_id, 'streak_30', new.group_id);
        end if;
      end loop;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists on_pick_posted on public.daily_picks;
create trigger on_pick_posted
  after update of status on public.daily_picks
  for each row execute function public.bump_streak();

-- Award hype_friend at 50 reactions given
create or replace function public.award_reaction_badge()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  total_reactions int;
  v_group_id uuid;
begin
  select count(*) into total_reactions
  from public.reactions
  where user_id = new.user_id;

  if total_reactions >= 50 then
    select group_id into v_group_id
    from public.vlogs
    where id = new.vlog_id;

    if v_group_id is not null then
      perform public.award_badge(new.user_id, 'hype_friend', v_group_id);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists on_reaction_added_badge on public.reactions;
create trigger on_reaction_added_badge
  after insert on public.reactions
  for each row execute function public.award_reaction_badge();

-- Allow users to read their own earned badges across groups
drop policy if exists "members read earned badges" on public.user_badges;
create policy "members read earned badges" on public.user_badges
  for select to authenticated using (
    user_id = auth.uid() or public.is_member(group_id)
  );

-- =========================================
-- 4. DAILY PROMPTS SEED HELPER
-- =========================================

-- Seed helper to bulk-insert daily prompts from JSON array of {prompt_date, language, text}
create or replace function public.seed_daily_prompts(p_rows jsonb)
returns int
language plpgsql security definer
set search_path = public
as $$
declare
  inserted_count int;
begin
  insert into public.daily_prompts (prompt_date, language, text)
  select
    (item->>'prompt_date')::date,
    coalesce(item->>'language', 'en'),
    item->>'text'
  from jsonb_array_elements(p_rows) as item
  on conflict (prompt_date, language) do update
    set text = excluded.text;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

-- =========================================
-- 5. UPDATED CRON SCHEDULES (every 15 min + close_day + Monday freeze reset)
-- =========================================

do $$
begin
  perform cron.unschedule('daily-pick-9am-ist');
exception when others then null;
end $$;

do $$
begin
  perform cron.unschedule('send-reminders-8pm-ist');
exception when others then null;
end $$;

do $$
begin
  perform cron.unschedule('daily-pick-every-15m');
exception when others then null;
end $$;

do $$
begin
  perform cron.unschedule('send-reminders-every-15m');
exception when others then null;
end $$;

do $$
begin
  perform cron.unschedule('close-day-every-15m');
exception when others then null;
end $$;

do $$
begin
  perform cron.unschedule('reset-freezes-monday');
exception when others then null;
end $$;

select
  cron.schedule(
    'daily-pick-every-15m',
    '*/15 * * * *',
    $$
    select
      net.http_post(
        url := 'https://aiqcxtixbbrmboowrxyg.supabase.co/functions/v1/daily-pick',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1), '')
        ),
        body := '{}'::jsonb
      ) as request_id;
    $$
  );

select
  cron.schedule(
    'send-reminders-every-15m',
    '*/15 * * * *',
    $$
    select
      net.http_post(
        url := 'https://aiqcxtixbbrmboowrxyg.supabase.co/functions/v1/send-reminders',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1), '')
        ),
        body := '{}'::jsonb
      ) as request_id;
    $$
  );

select
  cron.schedule(
    'close-day-every-15m',
    '*/15 * * * *',
    $$
    select public.close_day();
    $$
  );

select
  cron.schedule(
    'reset-freezes-monday',
    '0 0 * * 1',
    $$
    update public.group_streaks set freezes_left = 1 where freezes_left < 1;
    $$
  );
