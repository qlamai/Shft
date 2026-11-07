-- =========================================================
-- supabase/migrations/0002_cron.sql
-- shft: Daily Pick & Reminder Cron Jobs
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

-- 1. Daily Pick at 09:00 AM IST (03:30 UTC every day)
select
  cron.schedule(
    'daily-pick-9am-ist',
    '30 3 * * *',
    $$
    select
      net.http_post(
        url := 'https://aiqcxtixbbrmboowrxyg.supabase.co/functions/v1/daily-pick',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', 'aee7eda38b7226d5959d213a9457499ec0f907c30c32d2dc3ba7bf655103d38f'
        ),
        body := '{}'::jsonb
      ) as request_id;
    $$
  );

-- 2. Daily Reminders at 08:00 PM IST (14:30 UTC every day - 4 hours before 11:59 PM deadline)
select
  cron.schedule(
    'send-reminders-8pm-ist',
    '30 14 * * *',
    $$
    select
      net.http_post(
        url := 'https://aiqcxtixbbrmboowrxyg.supabase.co/functions/v1/send-reminders',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', 'aee7eda38b7226d5959d213a9457499ec0f907c30c32d2dc3ba7bf655103d38f'
        ),
        body := '{}'::jsonb
      ) as request_id;
    $$
  );

