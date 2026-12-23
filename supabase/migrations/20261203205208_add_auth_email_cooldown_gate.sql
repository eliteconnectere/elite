-- Persistent email recovery/signup cooldown gate used by auth-email-cooldown Edge Function.
CREATE TABLE IF NOT EXISTS public.auth_email_cooldowns (
 normalized_email text NOT NULL,
 purpose text NOT NULL CHECK (purpose IN ('recovery','signup')),
 attempts integer NOT NULL DEFAULT 0,
 window_started_at timestamptz NOT NULL DEFAULT now(),
 next_allowed_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (normalized_email,purpose)
);
ALTER TABLE public.auth_email_cooldowns ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.consume_auth_email_cooldown(p_email text,p_purpose text)
RETURNS TABLE(allowed boolean,attempts integer,retry_after_seconds integer,next_allowed_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public'
AS $function$
DECLARE v_email text:=lower(btrim(p_email)); v_now timestamptz:=clock_timestamp(); v_attempts integer; v_window_started_at timestamptz; v_next_allowed_at timestamptz; v_duration integer;
BEGIN
 IF v_email IS NULL OR length(v_email)<5 OR length(v_email)>320 OR position('@' in v_email)<2 OR p_purpose NOT IN ('recovery','signup') THEN RAISE EXCEPTION 'Invalid email cooldown request'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(v_email||':'||p_purpose,0));
 SELECT c.attempts,c.window_started_at,c.next_allowed_at INTO v_attempts,v_window_started_at,v_next_allowed_at FROM public.auth_email_cooldowns c WHERE c.normalized_email=v_email AND c.purpose=p_purpose FOR UPDATE;
 IF FOUND AND v_next_allowed_at IS NOT NULL AND v_next_allowed_at>v_now THEN RETURN QUERY SELECT false,v_attempts,greatest(1,ceil(extract(epoch from(v_next_allowed_at-v_now)))::integer),v_next_allowed_at; RETURN; END IF;
 IF NOT FOUND OR v_window_started_at<=v_now-interval '24 hours' OR v_attempts>=11 THEN v_attempts:=0;v_window_started_at:=v_now;v_next_allowed_at:=NULL;END IF;
 v_attempts:=v_attempts+1;
 v_duration:=CASE WHEN v_attempts=1 THEN 60 WHEN v_attempts=2 THEN 180 WHEN v_attempts=3 THEN 300 WHEN v_attempts=4 THEN 600 WHEN v_attempts=5 THEN 1800 WHEN v_attempts=6 THEN 3600 WHEN v_attempts=7 THEN 7200 WHEN v_attempts=8 THEN 14400 WHEN v_attempts=9 THEN 28800 WHEN v_attempts=10 THEN 43200 ELSE 86400 END;
 v_next_allowed_at:=v_now+make_interval(secs=>v_duration);
 INSERT INTO public.auth_email_cooldowns(normalized_email,purpose,attempts,window_started_at,next_allowed_at,updated_at) VALUES(v_email,p_purpose,v_attempts,v_window_started_at,v_next_allowed_at,v_now)
 ON CONFLICT(normalized_email,purpose) DO UPDATE SET attempts=excluded.attempts,window_started_at=excluded.window_started_at,next_allowed_at=excluded.next_allowed_at,updated_at=excluded.updated_at;
 RETURN QUERY SELECT true,v_attempts,v_duration,v_next_allowed_at;
END;$function$;
REVOKE ALL ON FUNCTION public.consume_auth_email_cooldown(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_auth_email_cooldown(text,text) TO service_role;
