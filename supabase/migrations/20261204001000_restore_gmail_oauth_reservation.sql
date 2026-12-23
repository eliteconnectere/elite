-- Gmail OAuth needs a durable one-time reservation record before storing a profile.
CREATE TABLE IF NOT EXISTS public.team_gmail_profile_reservations (
 reservation_id uuid PRIMARY KEY,
 owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS team_gmail_profile_reservations_owner_expiry_idx
 ON public.team_gmail_profile_reservations(owner_user_id,expires_at);
ALTER TABLE public.team_gmail_profile_reservations ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.team_gmail_profile_reservations TO service_role;
CREATE OR REPLACE FUNCTION public.reserve_team_gmail_profile_slot(
 p_reservation_id uuid,p_owner_user_id uuid,p_user_id uuid,p_plan_limit integer,p_personal_limit integer
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $function$
DECLARE
 v_total_profiles integer; v_total_reservations integer;
 v_personal_profiles integer; v_personal_reservations integer;
 v_now timestamptz:=clock_timestamp();
BEGIN
 IF p_reservation_id IS NULL OR p_owner_user_id IS NULL OR p_user_id IS NULL OR p_plan_limit<1 OR p_personal_limit<1 THEN
  RAISE EXCEPTION 'Invalid Gmail profile reservation request';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_owner_user_id::text,0));
 DELETE FROM public.team_gmail_profile_reservations WHERE owner_user_id=p_owner_user_id AND expires_at<=v_now;
 IF EXISTS(SELECT 1 FROM public.team_gmail_profile_reservations WHERE reservation_id=p_reservation_id AND owner_user_id=p_owner_user_id AND user_id=p_user_id) THEN RETURN true; END IF;
 SELECT count(*)::integer INTO v_total_profiles FROM public.gmail_profiles gp WHERE gp.connector_id='google_mail' AND gp.user_id=p_owner_user_id;
 SELECT count(*)::integer INTO v_total_reservations FROM public.team_gmail_profile_reservations r WHERE r.owner_user_id=p_owner_user_id AND r.expires_at>v_now;
 IF v_total_profiles+v_total_reservations>=p_plan_limit THEN RETURN false; END IF;
 SELECT count(*)::integer INTO v_personal_profiles FROM public.gmail_profiles gp WHERE gp.user_id=p_user_id AND gp.connector_id='google_mail';
 SELECT count(*)::integer INTO v_personal_reservations FROM public.team_gmail_profile_reservations r WHERE r.owner_user_id=p_owner_user_id AND r.user_id=p_user_id AND r.expires_at>v_now;
 IF v_personal_profiles+v_personal_reservations>=p_personal_limit THEN RETURN false; END IF;
 INSERT INTO public.team_gmail_profile_reservations(reservation_id,owner_user_id,user_id,expires_at)
 VALUES(p_reservation_id,p_owner_user_id,p_user_id,v_now+interval '20 minutes');
 RETURN true;
END;$function$;
REVOKE ALL ON FUNCTION public.reserve_team_gmail_profile_slot(uuid,uuid,uuid,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_team_gmail_profile_slot(uuid,uuid,uuid,integer,integer) TO service_role;

-- Rolling 24-hour usage view used immediately after a successful Gmail OAuth callback.
CREATE OR REPLACE FUNCTION public.get_gmail_identity_usage(p_email_keys text[])
RETURNS TABLE(email_key text,daily_limit integer,sent_count integer,sent_date date,exhausted_until timestamptz,window_started_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $function$
 SELECT u.email_key,u.daily_limit,
  (SELECT count(*)::integer FROM public.gmail_identity_send_events e
   WHERE e.email_key=u.email_key AND e.sent_at>=clock_timestamp()-interval '24 hours') AS sent_count,
  u.sent_date,
  CASE WHEN u.exhausted_until>clock_timestamp() THEN u.exhausted_until ELSE NULL END,
  u.window_started_at
 FROM public.gmail_identity_usage u
 WHERE u.email_key=ANY(coalesce(p_email_keys,array[]::text[]));
$function$;
REVOKE ALL ON FUNCTION public.get_gmail_identity_usage(text[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_gmail_identity_usage(text[]) TO service_role;
