create table if not exists public.gmail_identity_send_reservations (
  id uuid primary key,
  email_key text not null,
  recipient_count integer not null check (recipient_count between 1 and 500),
  expires_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists gmail_identity_send_reservations_email_expiry_idx
  on public.gmail_identity_send_reservations(email_key, expires_at);
alter table public.gmail_identity_send_reservations enable row level security;
revoke all on public.gmail_identity_send_reservations from public, anon, authenticated;
grant all on public.gmail_identity_send_reservations to service_role;

create or replace function public.reserve_gmail_identity_send_capacity(
  p_reservation_id uuid, p_email_key text, p_recipient_count integer, p_lease_seconds integer default 300
) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_usage public.gmail_identity_usage%rowtype; v_sent integer; v_reserved integer; v_key text:=lower(btrim(p_email_key)); v_now timestamptz:=clock_timestamp();
begin
 if p_reservation_id is null or p_recipient_count < 1 or p_recipient_count > 500 or p_lease_seconds < 30 or p_lease_seconds > 900 then
  raise exception 'Invalid Gmail send reservation';
 end if;
 select * into v_usage from public.gmail_identity_usage where email_key=v_key for update;
 if not found then raise exception 'Gmail identity usage row not found'; end if;
 delete from public.gmail_identity_send_reservations where email_key=v_key and expires_at<=v_now;
 if exists(select 1 from public.gmail_identity_send_reservations where id=p_reservation_id and email_key=v_key) then return true; end if;
 select count(*)::integer into v_sent from public.gmail_identity_send_events where email_key=v_key and sent_at>=v_now-interval '24 hours';
 select coalesce(sum(recipient_count),0)::integer into v_reserved from public.gmail_identity_send_reservations where email_key=v_key and expires_at>v_now;
 if (v_usage.exhausted_until is not null and v_usage.exhausted_until>v_now) or v_sent+v_reserved+p_recipient_count>v_usage.daily_limit then return false; end if;
 insert into public.gmail_identity_send_reservations(id,email_key,recipient_count,expires_at)
 values(p_reservation_id,v_key,p_recipient_count,v_now+make_interval(secs=>p_lease_seconds));
 return true;
end; $$;

create or replace function public.commit_gmail_identity_send_reservation(p_reservation_id uuid)
returns table(used integer,daily_limit integer,exhausted boolean)
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_res public.gmail_identity_send_reservations%rowtype; v_usage public.gmail_identity_usage%rowtype; v_now timestamptz:=clock_timestamp(); v_used integer;
begin
 select * into v_res from public.gmail_identity_send_reservations where id=p_reservation_id for update;
 if not found then raise exception 'Gmail send reservation not found or expired'; end if;
 select * into v_usage from public.gmail_identity_usage where email_key=v_res.email_key for update;
 if not found then raise exception 'Gmail identity usage row not found'; end if;
 insert into public.gmail_identity_send_events(email_key,sent_at)
 select v_res.email_key,v_now from generate_series(1,v_res.recipient_count);
 delete from public.gmail_identity_send_reservations where id=p_reservation_id;
 select count(*)::integer into v_used from public.gmail_identity_send_events where email_key=v_res.email_key and sent_at>=v_now-interval '24 hours';
 update public.gmail_identity_usage set sent_count=v_used,sent_date=(v_now at time zone 'utc')::date,
  window_started_at=coalesce((select min(sent_at) from public.gmail_identity_send_events where email_key=v_res.email_key and sent_at>=v_now-interval '24 hours'),v_now),
  exhausted_until=case when v_used>=v_usage.daily_limit then v_now+interval '24 hours' else null end
 where email_key=v_res.email_key;
 return query select v_used,v_usage.daily_limit,(v_used>=v_usage.daily_limit);
end; $$;

create or replace function public.release_gmail_identity_send_reservation(p_reservation_id uuid)
returns boolean language sql security definer set search_path=public,pg_temp as $$
 delete from public.gmail_identity_send_reservations where id=p_reservation_id returning true;
$$;
revoke all on function public.reserve_gmail_identity_send_capacity(uuid,text,integer,integer) from public,anon,authenticated;
revoke all on function public.commit_gmail_identity_send_reservation(uuid) from public,anon,authenticated;
revoke all on function public.release_gmail_identity_send_reservation(uuid) from public,anon,authenticated;
grant execute on function public.reserve_gmail_identity_send_capacity(uuid,text,integer,integer) to service_role;
grant execute on function public.commit_gmail_identity_send_reservation(uuid) to service_role;
grant execute on function public.release_gmail_identity_send_reservation(uuid) to service_role;
notify pgrst,'reload schema';