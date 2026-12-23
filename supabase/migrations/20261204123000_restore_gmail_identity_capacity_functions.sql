-- Restore the Gmail identity capacity functions required by D'M Engine.
-- Uses the existing Gmail identity usage, send-event and reservation ledger.

CREATE OR REPLACE FUNCTION public.reserve_gmail_identity_send_capacity(
  p_reservation_id uuid, p_email_key text, p_recipient_count integer, p_lease_seconds integer DEFAULT 300
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_limit integer; v_used integer; v_reserved integer;
BEGIN
  IF p_reservation_id IS NULL OR nullif(lower(btrim(p_email_key)), '') IS NULL OR p_recipient_count IS NULL OR p_recipient_count < 1 OR p_recipient_count > 500 THEN
    RAISE EXCEPTION 'Invalid Gmail identity capacity reservation.';
  END IF;
  SELECT daily_limit INTO v_limit FROM public.gmail_identity_usage WHERE email_key=lower(btrim(p_email_key)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gmail identity usage is missing for this profile.'; END IF;
  DELETE FROM public.gmail_identity_send_reservations WHERE expires_at<=clock_timestamp();
  SELECT count(*)::integer INTO v_used FROM public.gmail_identity_send_events
    WHERE email_key=lower(btrim(p_email_key)) AND sent_at>=clock_timestamp()-interval '24 hours';
  SELECT coalesce(sum(recipient_count),0)::integer INTO v_reserved FROM public.gmail_identity_send_reservations
    WHERE email_key=lower(btrim(p_email_key)) AND expires_at>clock_timestamp() AND id<>p_reservation_id;
  IF v_used+v_reserved+p_recipient_count>v_limit THEN RETURN false; END IF;
  INSERT INTO public.gmail_identity_send_reservations(id,email_key,recipient_count,expires_at)
  VALUES(p_reservation_id,lower(btrim(p_email_key)),p_recipient_count,
    clock_timestamp()+make_interval(secs=>greatest(30,least(coalesce(p_lease_seconds,300),1800))))
  ON CONFLICT(id) DO UPDATE SET email_key=excluded.email_key,recipient_count=excluded.recipient_count,expires_at=excluded.expires_at;
  RETURN true;
END; $$;

CREATE OR REPLACE FUNCTION public.commit_gmail_identity_send_reservation(p_reservation_id uuid)
RETURNS TABLE(used integer,daily_limit integer,exhausted boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_reservation public.gmail_identity_send_reservations%ROWTYPE; v_used integer; v_limit integer;
BEGIN
  DELETE FROM public.gmail_identity_send_reservations WHERE id=p_reservation_id RETURNING * INTO v_reservation;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gmail send reservation was not found or has already been committed.'; END IF;
  INSERT INTO public.gmail_identity_send_events(email_key,sent_at)
    SELECT v_reservation.email_key,clock_timestamp() FROM generate_series(1,v_reservation.recipient_count);
  SELECT u.daily_limit,(SELECT count(*)::integer FROM public.gmail_identity_send_events e
    WHERE e.email_key=u.email_key AND e.sent_at>=clock_timestamp()-interval '24 hours')
    INTO v_limit,v_used FROM public.gmail_identity_usage u WHERE u.email_key=v_reservation.email_key;
  RETURN QUERY SELECT v_used,v_limit,(v_used>=v_limit);
END; $$;

CREATE OR REPLACE FUNCTION public.release_gmail_identity_send_reservation(p_reservation_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
  DELETE FROM public.gmail_identity_send_reservations WHERE id=p_reservation_id;
$$;

CREATE OR REPLACE FUNCTION public.record_gmail_identity_send_batch(p_email_key text,p_count integer)
RETURNS TABLE(used integer,daily_limit integer,exhausted boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_limit integer; v_used integer;
BEGIN
  IF p_count IS NULL OR p_count<1 OR p_count>500 THEN RAISE EXCEPTION 'Invalid Gmail send batch size.'; END IF;
  SELECT daily_limit INTO v_limit FROM public.gmail_identity_usage WHERE email_key=lower(btrim(p_email_key)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Gmail identity usage is missing for this profile.'; END IF;
  INSERT INTO public.gmail_identity_send_events(email_key,sent_at)
    SELECT lower(btrim(p_email_key)),clock_timestamp() FROM generate_series(1,p_count);
  SELECT count(*)::integer INTO v_used FROM public.gmail_identity_send_events
    WHERE email_key=lower(btrim(p_email_key)) AND sent_at>=clock_timestamp()-interval '24 hours';
  RETURN QUERY SELECT v_used,v_limit,(v_used>=v_limit);
END; $$;

CREATE OR REPLACE FUNCTION public.mark_gmail_identity_exhausted(p_email_key text,p_cooldown_seconds integer DEFAULT 86400)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_until timestamptz:=clock_timestamp()+make_interval(secs=>greatest(60,least(coalesce(p_cooldown_seconds,86400),86400)));
BEGIN
  UPDATE public.gmail_identity_usage SET exhausted_until=v_until,window_started_at=clock_timestamp()
  WHERE email_key=lower(btrim(p_email_key));
  IF NOT FOUND THEN RAISE EXCEPTION 'Gmail identity usage is missing for this profile.'; END IF;
  RETURN v_until;
END; $$;

REVOKE ALL ON FUNCTION public.reserve_gmail_identity_send_capacity(uuid,text,integer,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.commit_gmail_identity_send_reservation(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.release_gmail_identity_send_reservation(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.record_gmail_identity_send_batch(text,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.mark_gmail_identity_exhausted(text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_gmail_identity_send_capacity(uuid,text,integer,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.commit_gmail_identity_send_reservation(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_gmail_identity_send_reservation(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_gmail_identity_send_batch(text,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_gmail_identity_exhausted(text,integer) TO service_role;
