BEGIN;

-- Private delivery credentials are never readable through the shared directory policies.
CREATE TABLE IF NOT EXISTS public.daily_notification_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  reminder_hour smallint NOT NULL DEFAULT 18 CHECK (reminder_hour BETWEEN 0 AND 23),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO public.daily_notification_settings(singleton) VALUES(true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE CHECK (length(endpoint) BETWEEN 20 AND 2048),
  p256dh text NOT NULL,
  auth_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_sent_on date,
  claim_token uuid,
  claim_until timestamptz,
  attempt_date date,
  attempt_count smallint NOT NULL DEFAULT 0,
  next_attempt_at timestamptz
);
CREATE INDEX IF NOT EXISTS push_subscriptions_owner_idx ON public.push_subscriptions(auth_user_id);
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_notification_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions, public.daily_notification_settings FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_push_settings(p_endpoint text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE settings public.daily_notification_settings%ROWTYPE;
BEGIN
  IF public.current_servant_id() IS NULL THEN RAISE EXCEPTION 'Servant access required' USING ERRCODE='42501'; END IF;
  SELECT * INTO settings FROM public.daily_notification_settings WHERE singleton;
  RETURN jsonb_build_object('available',coalesce(settings.enabled,false),'hour',coalesce(settings.reminder_hour,18),
    'subscribed',EXISTS(SELECT 1 FROM public.push_subscriptions s WHERE s.endpoint=p_endpoint AND s.auth_user_id=auth.uid()));
END $$;

CREATE OR REPLACE FUNCTION public.save_push_subscription(p_subscription jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE target text:=p_subscription->>'endpoint'; public_key text:=p_subscription->'keys'->>'p256dh';
  auth_secret text:=p_subscription->'keys'->>'auth'; owner_id uuid:=auth.uid();
BEGIN
  IF public.current_servant_id() IS NULL THEN RAISE EXCEPTION 'Servant access required' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.daily_notification_settings WHERE singleton AND enabled) THEN
    RAISE EXCEPTION 'Daily notifications are not configured' USING ERRCODE='55000'; END IF;
  IF target IS NULL OR length(target)>2048 OR target !~ '^https://(fcm[.]googleapis[.]com|([a-z0-9-]+[.])*push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*web[.]push[.]apple[.]com|([a-z0-9-]+[.])+notify[.]windows[.]com)/[^[:space:]]+$'
    OR public_key IS NULL OR public_key !~ '^B[A-Za-z0-9_-]{86}$' OR auth_secret IS NULL OR auth_secret !~ '^[A-Za-z0-9_-]{22}$' THEN
    RAISE EXCEPTION 'Invalid browser push subscription' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('push/'||owner_id::text,0));
  IF (SELECT count(*) FROM public.push_subscriptions s WHERE s.auth_user_id=owner_id AND s.endpoint<>target)>=10 THEN
    RAISE EXCEPTION 'Device subscription limit reached' USING ERRCODE='54000'; END IF;
  -- A browser may change accounts. Only an explicit opt-in transfers its endpoint.
  INSERT INTO public.push_subscriptions AS existing(auth_user_id,endpoint,p256dh,auth_key)
  VALUES(owner_id,target,public_key,auth_secret)
  ON CONFLICT(endpoint) DO UPDATE SET auth_user_id=owner_id,p256dh=excluded.p256dh,auth_key=excluded.auth_key,updated_at=now(),
    last_sent_on=CASE WHEN existing.auth_user_id=owner_id THEN existing.last_sent_on ELSE NULL END,
    claim_token=NULL,claim_until=NULL,next_attempt_at=NULL,
    attempt_date=CASE WHEN existing.auth_user_id=owner_id THEN existing.attempt_date ELSE NULL END,
    attempt_count=CASE WHEN existing.auth_user_id=owner_id THEN existing.attempt_count ELSE 0 END;
END $$;

CREATE OR REPLACE FUNCTION public.remove_push_subscription(p_endpoint text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  DELETE FROM public.push_subscriptions s WHERE s.endpoint=p_endpoint AND s.auth_user_id=auth.uid();
END $$;

-- Only the server can claim work. Leases prevent overlapping scheduler runs from resending it.
CREATE OR REPLACE FUNCTION public.claim_daily_push(p_limit integer DEFAULT 50)
RETURNS TABLE(id uuid,endpoint text,p256dh text,auth_key text,claim_token uuid,notification_date date)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE instant timestamptz:=now(); local_day date:=(instant AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
  IF p_limit NOT BETWEEN 1 AND 100 OR p_limit IS NULL THEN RAISE EXCEPTION 'Invalid batch size' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.daily_notification_settings cfg WHERE cfg.singleton AND cfg.enabled
    AND extract(hour FROM instant AT TIME ZONE 'Africa/Cairo')>=cfg.reminder_hour) THEN RETURN; END IF;
  RETURN QUERY WITH due AS (
    SELECT s.id FROM public.push_subscriptions s
    JOIN public.servants actor ON actor.auth_user_id=s.auth_user_id
    JOIN auth.users account ON account.id=s.auth_user_id
    WHERE (account.banned_until IS NULL OR account.banned_until<=instant)
      AND s.last_sent_on IS DISTINCT FROM local_day
      AND (s.claim_until IS NULL OR s.claim_until<=instant)
      AND (s.attempt_date IS DISTINCT FROM local_day OR (s.attempt_count<5 AND (s.next_attempt_at IS NULL OR s.next_attempt_at<=instant)))
    ORDER BY s.updated_at,s.id LIMIT p_limit FOR UPDATE OF s SKIP LOCKED
  )
  UPDATE public.push_subscriptions s SET claim_token=gen_random_uuid(),claim_until=instant+interval '5 minutes',
    attempt_count=CASE WHEN s.attempt_date=local_day THEN s.attempt_count+1 ELSE 1 END,attempt_date=local_day,next_attempt_at=NULL
  FROM due WHERE s.id=due.id RETURNING s.id,s.endpoint,s.p256dh,s.auth_key,s.claim_token,local_day;
END $$;

CREATE OR REPLACE FUNCTION public.finish_daily_push(p_id uuid,p_token uuid,p_result text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF p_result NOT IN ('sent','gone','retry') OR p_result IS NULL THEN RAISE EXCEPTION 'Invalid delivery result' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM public.push_subscriptions s WHERE s.id=p_id AND s.claim_token=p_token FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF p_result='gone' THEN DELETE FROM public.push_subscriptions s WHERE s.id=p_id;
  ELSE UPDATE public.push_subscriptions s SET last_sent_on=CASE WHEN p_result='sent' THEN s.attempt_date ELSE s.last_sent_on END,
    claim_token=NULL,claim_until=NULL,next_attempt_at=CASE WHEN p_result='retry' THEN now()+interval '15 minutes' ELSE NULL END WHERE s.id=p_id;
  END IF;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.get_push_settings(text),public.save_push_subscription(jsonb),public.remove_push_subscription(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_push_settings(text),public.save_push_subscription(jsonb),public.remove_push_subscription(text) TO authenticated;
REVOKE ALL ON FUNCTION public.claim_daily_push(integer),public.finish_daily_push(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_push(integer),public.finish_daily_push(uuid,uuid,text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
