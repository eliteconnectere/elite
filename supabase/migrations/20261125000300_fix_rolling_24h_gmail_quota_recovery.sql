-- Correct rolling-window recovery for the protected per-Gmail quota.
-- When an identity reaches its cap, unlock it when its oldest counted send
-- ages out—not 24 hours after the final send that reached the cap.
create or replace function public.record_gmail_identity_send(p_email_key text)
returns table(used integer,daily_limit integer,exhausted boolean)
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  v_row public.gmail_identity_usage%rowtype;
  v_now timestamptz := clock_timestamp();
  v_used integer;
  v_cooling boolean;
  v_window_reset timestamptz;
begin
  select * into v_row
  from public.gmail_identity_usage
  where email_key=lower(btrim(p_email_key))
  for update;
  if not found then raise exception 'Gmail identity usage row not found'; end if;

  insert into public.gmail_identity_send_events(email_key,sent_at)
  values(v_row.email_key,v_now);

  select count(*)::integer, min(sent_at)+interval '24 hours'
    into v_used,v_window_reset
  from public.gmail_identity_send_events
  where email_key=v_row.email_key
    and sent_at >= v_now-interval '24 hours';

  v_cooling := v_row.exhausted_until is not null and v_row.exhausted_until > v_now;

  update public.gmail_identity_usage
  set sent_count=v_used,
      sent_date=(v_now at time zone 'utc')::date,
      window_started_at=coalesce(
        (select min(sent_at) from public.gmail_identity_send_events
         where email_key=v_row.email_key and sent_at >= v_now-interval '24 hours'),
        v_now
      ),
      exhausted_until=case
        when v_cooling then v_row.exhausted_until
        when v_used >= v_row.daily_limit then coalesce(v_window_reset,v_now+interval '24 hours')
        else null
      end
  where email_key=v_row.email_key;

  return query select v_used,v_row.daily_limit,
    (v_used >= v_row.daily_limit or v_cooling);
end;
$$;
revoke all on function public.record_gmail_identity_send(text) from public,anon,authenticated;
grant execute on function public.record_gmail_identity_send(text) to service_role;
notify pgrst,'reload schema';