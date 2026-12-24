-- Correct the over-escaped email regex in Hotspot invitations.
-- Preserve the server-only RPC permission boundary.
CREATE OR REPLACE FUNCTION public.create_team_hotspot_invite(
  p_owner_user_id uuid,
  p_member_email text,
  p_invite_token text,
  p_max_gmail_profiles integer,
  p_plan_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_email text := lower(btrim(p_member_email));
  v_cap integer := greatest(1, least(75, coalesce(p_max_gmail_profiles, 1)));
  v_plan integer := greatest(1, coalesce(p_plan_limit, 1));
  v_profiles integer;
  v_reservations integer;
  v_allocated integer;
  v_seat public.team_seats;
BEGIN
  IF p_owner_user_id IS NULL
     OR p_invite_token IS NULL
     OR length(p_invite_token) < 16
     OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid team invitation details.');
  END IF;

  IF v_cap > v_plan THEN
    RETURN jsonb_build_object('ok', false, 'error', 'The Gmail allocation exceeds the owner plan limit.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_owner_user_id::text, 0));

  IF EXISTS (
    SELECT 1 FROM public.team_seats
    WHERE owner_user_id = p_owner_user_id
      AND lower(member_email) = v_email
      AND status IN ('pending', 'active')
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'That email is already added.');
  END IF;

  DELETE FROM public.team_gmail_profile_reservations
  WHERE owner_user_id = p_owner_user_id AND expires_at <= clock_timestamp();

  SELECT count(*) INTO v_profiles
  FROM public.gmail_profiles
  WHERE user_id = p_owner_user_id AND connector_id = 'google_mail';

  SELECT count(*) INTO v_reservations
  FROM public.team_gmail_profile_reservations
  WHERE owner_user_id = p_owner_user_id AND expires_at > clock_timestamp();

  SELECT coalesce(sum(max_gmail_profiles), 0) INTO v_allocated
  FROM public.team_seats
  WHERE owner_user_id = p_owner_user_id AND status IN ('pending', 'active');

  IF v_profiles + v_reservations + v_allocated + v_cap > v_plan THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Not enough unallocated Gmail slots remain on the owner plan.');
  END IF;

  INSERT INTO public.team_seats(owner_user_id, member_email, invite_token, max_gmail_profiles, status)
  VALUES (p_owner_user_id, v_email, p_invite_token, v_cap, 'pending')
  RETURNING * INTO v_seat;

  RETURN jsonb_build_object('ok', true, 'seat', to_jsonb(v_seat));
END;
$function$;

REVOKE ALL ON FUNCTION public.create_team_hotspot_invite(uuid, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_team_hotspot_invite(uuid, text, text, integer, integer) TO service_role;
