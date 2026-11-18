-- =========================================================
-- supabase/migrations/0002_cron.sql
-- shft: Daily Pick, Reminder, Close Day & Freeze Reset Cron Jobs
-- =========================================================

-- Enable pg_cron and pg_net extensions
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Unschedule any previously existing jobs with these names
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

-- 1. Daily Pick — every 15 minutes (checks each group's timezone and pick_hour)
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

-- 2. Daily Reminders — every 15 minutes (sends when waiting pick is within 4 hours of deadline)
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

-- 3. Close Day — every 15 minutes (marks missed picks, uses weekly freeze or resets streak)
select
  cron.schedule(
    'close-day-every-15m',
    '*/15 * * * *',
    $$
    select public.close_day();
    $$
  );

-- 4. Reset weekly streak freezes — every Monday at 00:00 UTC
select
  cron.schedule(
    'reset-freezes-monday',
    '0 0 * * 1',
    $$
    update public.group_streaks set freezes_left = 1 where freezes_left < 1;
    $$
  );
