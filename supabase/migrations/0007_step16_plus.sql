-- supabase/migrations/0007_step16_plus.sql
-- Step 16: shft+ subscription, Group Boost, and storage tiering

-- 1. Add boosted_by to groups
alter table public.groups
  add column if not exists boosted_by uuid references public.profiles(id) on delete set null;

create index if not exists idx_groups_boosted_by on public.groups(boosted_by);

-- 2. Helper to check if a group has an active shft+ boost
create or replace function public.is_group_plus(p_group_id uuid)
returns boolean
language plpgsql
security definer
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

-- 3. RPC to set or remove group boost for a shft+ user
-- A shft+ member can boost one group at a time.
create or replace function public.set_group_boost(
  p_group_id uuid,
  p_boost boolean
)
returns boolean
language plpgsql
security definer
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

  -- Verify user has active plus subscription
  select plan, expires_at into v_plan, v_expires_at
  from public.subscriptions
  where user_id = v_user_id;

  if v_plan is null or v_plan <> 'plus' or (v_expires_at is not null and v_expires_at <= now()) then
    raise exception 'Only active shft+ subscribers can boost a group';
  end if;

  -- Verify user is a member of the group
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = v_user_id
  ) into v_is_member;

  if not v_is_member then
    raise exception 'You must be a member of this group to boost it';
  end if;

  if p_boost then
    -- Clear boost from any previously boosted group by this user
    update public.groups
    set boosted_by = null
    where boosted_by = v_user_id;

    -- Boost target group
    update public.groups
    set boosted_by = v_user_id
    where id = p_group_id;
  else
    -- Remove boost if caller was the booster
    update public.groups
    set boosted_by = null
    where id = p_group_id and boosted_by = v_user_id;
  end if;

  return true;
end;
$$;

-- 4. Dev / Sandbox RPC to toggle plan in Expo Go without native StoreKit/Play Store
create or replace function public.set_dev_subscription(
  p_plan text,
  p_days int default 30
)
returns jsonb
language plpgsql
security definer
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

-- 5. Storage Lifecycle Maintenance Cron — every Sunday at 03:00 UTC
do $$
begin
  perform cron.unschedule('storage-lifecycle-weekly');
exception when others then null;
end $$;

select
  cron.schedule(
    'storage-lifecycle-weekly',
    '0 3 * * 0',
    $$
    select
      net.http_post(
        url := 'https://aiqcxtixbbrmboowrxyg.supabase.co/functions/v1/storage-lifecycle',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1), '')
        ),
        body := '{}'::jsonb
      ) as request_id;
    $$
  );

-- 6. Direct RLS policies for authenticated users to upsert their own subscription
drop policy if exists "insert own subscription" on public.subscriptions;
create policy "insert own subscription" on public.subscriptions
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "update own subscription" on public.subscriptions;
create policy "update own subscription" on public.subscriptions
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Reload PostgREST schema cache
notify pgrst, 'reload schema';

