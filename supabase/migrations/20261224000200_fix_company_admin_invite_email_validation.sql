-- Correct the over-escaped email regex in Company Admin invitations.
-- The RPC is invoked by the server-side service-role client only.
CREATE OR REPLACE FUNCTION public.create_company_team_invite(
  p_owner_user_id uuid,
  p_member_email text,
  p_invite_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_email text := lower(btrim(p_member_email));
  v_count integer;
  v_seat public.company_team_seats;
BEGIN
  IF p_owner_user_id IS NULL
     OR p_invite_token IS NULL
     OR length(p_invite_token) < 16
     OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Invalid Company Team Seat invitation details.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('company-team:' || p_owner_user_id::text, 0));

  IF EXISTS (
    SELECT 1 FROM public.company_team_seats
    WHERE owner_user_id = p_owner_user_id
      AND lower(member_email) = v_email
      AND status IN ('pending', 'active')
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'That email is already a Company Admin.');
  END IF;

  SELECT count(*) INTO v_count
  FROM public.company_team_seats
  WHERE owner_user_id = p_owner_user_id
    AND status IN ('pending', 'active');

  IF v_count >= 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'You can add up to 3 additional Company Admins.');
  END IF;

  INSERT INTO public.company_team_seats(owner_user_id, member_email, invite_token, status)
  VALUES (p_owner_user_id, v_email, p_invite_token, 'pending')
  RETURNING * INTO v_seat;

  RETURN jsonb_build_object('ok', true, 'seat', to_jsonb(v_seat));
END;
$function$;

REVOKE ALL ON FUNCTION public.create_company_team_invite(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_company_team_invite(uuid, text, text) TO service_role;
