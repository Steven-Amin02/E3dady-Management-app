-- Run AFTER the migration and after deploying the configured server route.
-- In Supabase Vault create these two named secrets first:
-- daily_push_url:    https://YOUR-PRODUCTION-DOMAIN/api/notifications/daily
-- daily_push_secret: the same CRON_SECRET stored in Vercel (never the public anon key).
-- Store values in Vault's UI; do not commit real secrets into this file.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM vault.decrypted_secrets WHERE name='daily_push_url' AND decrypted_secret LIKE 'https://%/api/notifications/daily')
    OR NOT EXISTS(SELECT 1 FROM vault.decrypted_secrets WHERE name='daily_push_secret' AND length(decrypted_secret)>=32) THEN
    RAISE EXCEPTION 'Create daily_push_url and daily_push_secret in Supabase Vault first';
  END IF;
END $$;

-- Cairo's timezone handles daylight saving time. Frequent ticks allow retry and batch catch-up;
-- the delivery table permits one successful daily notification per subscribed device.
SELECT cron.schedule('e3dady-daily-reminders','*/5 * * * *',$job$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='daily_push_url'),
    headers := jsonb_build_object('Content-Type','application/json','Authorization',
      'Bearer '||(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='daily_push_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 60000
  ) WHERE EXISTS(SELECT 1 FROM public.daily_notification_settings WHERE singleton AND enabled
    AND extract(hour FROM now() AT TIME ZONE 'Africa/Cairo')>=reminder_hour);
$job$);
UPDATE public.daily_notification_settings SET enabled=true WHERE singleton;

-- To change the reminder hour (0-23, Cairo time):
-- UPDATE public.daily_notification_settings SET reminder_hour=18 WHERE singleton;
-- To pause all reminders without losing subscriptions:
-- UPDATE public.daily_notification_settings SET enabled=false WHERE singleton;
