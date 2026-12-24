-- Restore the Erase Data workflow on the active Elite Connectere database.
-- Storage objects are removed by the authenticated client through Supabase Storage API
-- before confirm_user_data_erasure() is called. Never DELETE storage.objects in SQL.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table if not exists public.user_data_erasure_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null check (status in ('countdown','cancelled','completed')),
  requested_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  confirmed_at timestamptz,
  updated_at timestamptz not null default clock_timestamp()
);
alter table public.user_data_erasure_requests enable row level security;
revoke all on public.user_data_erasure_requests from public, anon, authenticated;
grant select on public.user_data_erasure_requests to authenticated;
grant all on public.user_data_erasure_requests to service_role;
drop policy if exists "Users can read their own erasure status" on public.user_data_erasure_requests;
drop policy if exists "Users read own erasure request" on public.user_data_erasure_requests;
create policy "Users can read their own erasure status"
  on public.user_data_erasure_requests for select to authenticated
  using ((select auth.uid()) = user_id);

create or replace function private.start_user_data_erasure()
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $function$
declare actor uuid := auth.uid(); request_row public.user_data_erasure_requests;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  select * into request_row from public.user_data_erasure_requests where user_id=actor for update;
  if found and request_row.status='countdown' then
    return jsonb_build_object('status',request_row.status,'requested_at',request_row.requested_at,'expires_at',request_row.expires_at);
  end if;
  if found and request_row.status='completed' then raise exception 'Erasure has already been completed'; end if;
  insert into public.user_data_erasure_requests(user_id,status,requested_at,expires_at,confirmed_at,updated_at)
  values(actor,'countdown',clock_timestamp(),clock_timestamp()+interval '30 minutes',null,clock_timestamp())
  on conflict(user_id) do update
    set status='countdown',requested_at=excluded.requested_at,expires_at=excluded.expires_at,
        confirmed_at=null,updated_at=clock_timestamp()
    where public.user_data_erasure_requests.status='cancelled'
  returning * into request_row;
  if request_row.user_id is null then raise exception 'An erasure decision is already required'; end if;
  return jsonb_build_object('status',request_row.status,'requested_at',request_row.requested_at,'expires_at',request_row.expires_at);
end
$function$;

create or replace function private.cancel_user_data_erasure()
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $function$
declare actor uuid := auth.uid(); request_row public.user_data_erasure_requests;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  select * into request_row from public.user_data_erasure_requests where user_id=actor for update;
  if not found then raise exception 'No active erasure request exists'; end if;
  if request_row.status='cancelled' then return jsonb_build_object('status','cancelled'); end if;
  if request_row.status='completed' then raise exception 'Erasure has already been completed'; end if;
  update public.user_data_erasure_requests set status='cancelled',updated_at=clock_timestamp() where user_id=actor;
  return jsonb_build_object('status','cancelled');
end
$function$;

create or replace function private.confirm_user_data_erasure()
returns jsonb language plpgsql security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  actor uuid := auth.uid();
  request_row public.user_data_erasure_requests;
  confirmed_at_value timestamptz;
  target record;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  select * into request_row from public.user_data_erasure_requests where user_id=actor for update;
  if not found then raise exception 'No active erasure request exists'; end if;
  if request_row.status='completed' then return jsonb_build_object('status','completed','confirmed_at',request_row.confirmed_at); end if;
  if request_row.status<>'countdown' then raise exception 'No active erasure request exists'; end if;
  if request_row.expires_at>clock_timestamp() then raise exception 'The 30-minute waiting period has not ended'; end if;
  confirmed_at_value:=clock_timestamp();

  -- Delete only personal rows. Protected send_events, billing, subscription,
  -- auth account, team seats and account penalties are intentionally retained.
  for target in select * from (values
    ('rex_action_approvals','user_id'),
    ('rex_dynamic_feature_data','user_id'),
    ('rex_events','user_id'),
    ('rex_personal_destinations','user_id'),
    ('rex_dynamic_features','user_id'),
    ('rex_service_registrations','owner_user_id'),
    ('rex_service_identities','owner_user_id'),
    ('rex_memory_entries','user_id'),
    ('rex_memory_settings','user_id'),
    ('rex_conversation_messages','user_id'),
    ('rex_conversations','user_id'),
    ('rex_execution_jobs','user_id'),
    ('campaign_delivery_history','user_id'),
    ('campaigns','user_id'),
    ('gmail_connect_attempts','user_id'),
    ('gmail_profiles','user_id'),
    ('app_user_connections','user_id'),
    ('user_presence','user_id')
  ) as targets(table_name,column_name)
  loop
    if to_regclass(format('public.%I',target.table_name)) is not null
       and exists(select 1 from information_schema.columns c
         where c.table_schema='public' and c.table_name=target.table_name and c.column_name=target.column_name) then
      execute format('delete from public.%I where %I=$1',target.table_name,target.column_name) using actor;
    end if;
  end loop;

  -- Workspace campaigns cascade only to their own recipients.
  if to_regclass('public.workspace_campaigns') is not null then
    delete from public.workspace_campaigns where user_id=actor;
  end if;

  -- Hide shared history from this account, retain the other participant's copy,
  -- and delete only messages authored by the erasing user.
  if to_regclass('public.chat_message_hidden') is not null
     and to_regclass('public.chat_messages') is not null
     and to_regclass('public.connections') is not null then
    insert into public.chat_message_hidden(user_id,message_id)
    select actor,m.id from public.chat_messages m
    join public.connections c on c.id=m.connection_id
    where c.user_a=actor or c.user_b=actor
    on conflict(user_id,message_id) do nothing;
  end if;
  if to_regclass('public.chat_messages') is not null then delete from public.chat_messages where sender_id=actor; end if;
  if to_regclass('public.chat_profiles') is not null then delete from public.chat_profiles where user_id=actor; end if;
  if to_regclass('public.connection_requests') is not null then
    delete from public.connection_requests where sender_id=actor or receiver_id=actor;
  end if;

  update public.user_data_erasure_requests
  set status='completed',confirmed_at=confirmed_at_value,updated_at=confirmed_at_value
  where user_id=actor;
  return jsonb_build_object('status','completed','confirmed_at',confirmed_at_value,
    'preserved',jsonb_build_array('auth account','payments and billing','subscription entitlements',
      'send_events and protected sending statistics','gmail identity usage limits and account penalties',
      'team seats and account-protection records','other participants shared-message records'));
end
$function$;

revoke all on function private.start_user_data_erasure() from public,anon;
revoke all on function private.cancel_user_data_erasure() from public,anon;
revoke all on function private.confirm_user_data_erasure() from public,anon;
grant execute on function private.start_user_data_erasure() to authenticated;
grant execute on function private.cancel_user_data_erasure() to authenticated;
grant execute on function private.confirm_user_data_erasure() to authenticated;

create or replace function public.start_user_data_erasure()
returns jsonb language sql security invoker set search_path=pg_catalog,public,private,auth
as $function$ select private.start_user_data_erasure(); $function$;
create or replace function public.cancel_user_data_erasure()
returns jsonb language sql security invoker set search_path=pg_catalog,public,private,auth
as $function$ select private.cancel_user_data_erasure(); $function$;
create or replace function public.confirm_user_data_erasure()
returns jsonb language sql security invoker set search_path=pg_catalog,public,private,auth
as $function$ select private.confirm_user_data_erasure(); $function$;

revoke all on function public.start_user_data_erasure() from public,anon;
revoke all on function public.cancel_user_data_erasure() from public,anon;
revoke all on function public.confirm_user_data_erasure() from public,anon;
grant execute on function public.start_user_data_erasure() to authenticated;
grant execute on function public.cancel_user_data_erasure() to authenticated;
grant execute on function public.confirm_user_data_erasure() to authenticated;
