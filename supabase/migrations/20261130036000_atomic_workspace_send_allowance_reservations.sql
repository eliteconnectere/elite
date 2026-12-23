create table if not exists public.workspace_send_allowance_locks (
 owner_user_id uuid primary key references auth.users(id) on delete cascade,
 updated_at timestamptz not null default clock_timestamp()
);
create table if not exists public.workspace_send_allowance_reservations (
 id uuid primary key,
 owner_user_id uuid not null references auth.users(id) on delete cascade,
 actor_user_id uuid not null references auth.users(id) on delete cascade,
 recipient_count integer not null check(recipient_count between 1 and 500),
 expires_at timestamptz not null,
 created_at timestamptz not null default clock_timestamp()
);
create index if not exists workspace_send_allowance_reservations_owner_expiry_idx
 on public.workspace_send_allowance_reservations(owner_user_id,expires_at);
alter table public.workspace_send_allowance_locks enable row level security;
alter table public.workspace_send_allowance_reservations enable row level security;
revoke all on public.workspace_send_allowance_locks from public,anon,authenticated;
revoke all on public.workspace_send_allowance_reservations from public,anon,authenticated;
grant all on public.workspace_send_allowance_locks to service_role;
grant all on public.workspace_send_allowance_reservations to service_role;

create or replace function public.reserve_workspace_send_allowance(
 p_reservation_id uuid,p_owner_user_id uuid,p_actor_user_id uuid,p_user_ids uuid[],
 p_period_start timestamptz,p_allowance integer,p_recipient_count integer,p_lease_seconds integer default 300
) returns boolean language plpgsql security definer set search_path=public,pg_temp as $$
declare v_used integer; v_reserved integer; v_now timestamptz:=clock_timestamp();
begin
 if p_reservation_id is null or p_owner_user_id is null or p_actor_user_id is null or p_allowance<1
   or p_recipient_count<1 or p_recipient_count>500 or p_lease_seconds<30 or p_lease_seconds>900
   or p_period_start is null then raise exception 'Invalid workspace allowance reservation'; end if;
 insert into public.workspace_send_allowance_locks(owner_user_id) values(p_owner_user_id) on conflict do nothing;
 perform 1 from public.workspace_send_allowance_locks where owner_user_id=p_owner_user_id for update;
 delete from public.workspace_send_allowance_reservations where owner_user_id=p_owner_user_id and expires_at<=v_now;
 if exists(select 1 from public.workspace_send_allowance_reservations where id=p_reservation_id and owner_user_id=p_owner_user_id) then return true; end if;
 select count(*)::integer into v_used from public.send_events where user_id=any(coalesce(p_user_ids,array[p_actor_user_id])) and sent_at>=p_period_start;
 select coalesce(sum(recipient_count),0)::integer into v_reserved from public.workspace_send_allowance_reservations where owner_user_id=p_owner_user_id and expires_at>v_now;
 if v_used+v_reserved+p_recipient_count>p_allowance then return false; end if;
 insert into public.workspace_send_allowance_reservations(id,owner_user_id,actor_user_id,recipient_count,expires_at)
 values(p_reservation_id,p_owner_user_id,p_actor_user_id,p_recipient_count,v_now+make_interval(secs=>p_lease_seconds));
 return true;
end; $$;

create or replace function public.commit_workspace_send_allowance(p_reservation_id uuid,p_mode text)
returns integer language plpgsql security definer set search_path=public,pg_temp as $$
declare v_res public.workspace_send_allowance_reservations%rowtype;
begin
 select * into v_res from public.workspace_send_allowance_reservations where id=p_reservation_id for update;
 if not found then raise exception 'Workspace allowance reservation not found or expired'; end if;
 perform 1 from public.workspace_send_allowance_locks where owner_user_id=v_res.owner_user_id for update;
 insert into public.send_events(user_id,mode)
 select v_res.actor_user_id,p_mode from generate_series(1,v_res.recipient_count);
 delete from public.workspace_send_allowance_reservations where id=p_reservation_id;
 return v_res.recipient_count;
end; $$;

create or replace function public.release_workspace_send_allowance(p_reservation_id uuid)
returns boolean language sql security definer set search_path=public,pg_temp as $$
 delete from public.workspace_send_allowance_reservations where id=p_reservation_id returning true;
$$;
revoke all on function public.reserve_workspace_send_allowance(uuid,uuid,uuid,uuid[],timestamptz,integer,integer,integer) from public,anon,authenticated;
revoke all on function public.commit_workspace_send_allowance(uuid,text) from public,anon,authenticated;
revoke all on function public.release_workspace_send_allowance(uuid) from public,anon,authenticated;
grant execute on function public.reserve_workspace_send_allowance(uuid,uuid,uuid,uuid[],timestamptz,integer,integer,integer) to service_role;
grant execute on function public.commit_workspace_send_allowance(uuid,text) to service_role;
grant execute on function public.release_workspace_send_allowance(uuid) to service_role;
notify pgrst,'reload schema';