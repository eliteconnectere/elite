-- The replacement Supabase project was restored from a reduced schema.
-- Erasure must still complete atomically when legacy personal tables were not
-- recreated; skip only absent tables, and fully delete every table that exists.
create or replace function private.confirm_user_data_erasure()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  actor uuid := auth.uid();
  request_row public.user_data_erasure_requests;
  confirmed_at_value timestamptz;
  target record;
begin
  if actor is null then raise exception 'Authentication required'; end if;

  select * into request_row
  from public.user_data_erasure_requests
  where user_id = actor
  for update;

  if not found then raise exception 'No active erasure request exists'; end if;
  if request_row.status = 'completed' then
    return jsonb_build_object('status','completed','confirmed_at',request_row.confirmed_at);
  end if;
  if request_row.status <> 'countdown' then raise exception 'No active erasure request exists'; end if;
  if request_row.expires_at > clock_timestamp() then
    raise exception 'The 30-minute waiting period has not ended';
  end if;

  confirmed_at_value := clock_timestamp();

  -- Delete dependent/queued Rex rows before their parent records. Some tables
  -- are legacy-only and may not exist in the replacement project's schema.
  for target in
    select * from (values
      ('rex_execution_jobs','user_id'),
      ('rex_action_approvals','user_id'),
      ('rex_conversation_messages','user_id'),
      ('rex_conversations','user_id'),
      ('rex_dynamic_feature_data','user_id'),
      ('rex_events','user_id'),
      ('rex_memory_entries','user_id'),
      ('rex_memory_settings','user_id'),
      ('rex_personal_destinations','user_id'),
      ('rex_service_registrations','owner_user_id'),
      ('rex_service_identities','owner_user_id'),
      ('rex_settings','user_id'),
      ('campaign_delivery_history','user_id'),
      ('campaigns','user_id'),
      ('rex_dynamic_features','user_id'),
      ('gmail_connect_attempts','user_id'),
      ('gmail_profiles','user_id'),
      ('app_user_connections','user_id'),
      ('user_presence','user_id')
    ) as items(table_name,column_name)
  loop
    if to_regclass(format('public.%I',target.table_name)) is not null then
      execute format('delete from public.%I where %I = $1',target.table_name,target.column_name)
        using actor;
    end if;
  end loop;

  -- Keep the other participant's conversation history while hiding it from
  -- this user. Delete only messages authored by the erasing account.
  if to_regclass('public.chat_message_hidden') is not null
     and to_regclass('public.chat_messages') is not null
     and to_regclass('public.connections') is not null then
    insert into public.chat_message_hidden(user_id,message_id)
    select actor,m.id
    from public.chat_messages m
    join public.connections c on c.id=m.connection_id
    where c.user_a=actor or c.user_b=actor
    on conflict(user_id,message_id) do nothing;
  end if;

  if to_regclass('storage.objects') is not null
     and to_regclass('public.chat_messages') is not null then
    delete from storage.objects
    where bucket_id='chat-images'
      and name in (select image_path from public.chat_messages
                   where sender_id=actor and image_path is not null);
  end if;

  if to_regclass('public.chat_messages') is not null then
    delete from public.chat_messages where sender_id=actor;
  end if;
  if to_regclass('public.chat_profiles') is not null then
    delete from public.chat_profiles where user_id=actor;
  end if;
  if to_regclass('public.connection_requests') is not null then
    delete from public.connection_requests where sender_id=actor or receiver_id=actor;
  end if;

  update public.user_data_erasure_requests
  set status='completed',confirmed_at=confirmed_at_value,updated_at=confirmed_at_value
  where user_id=actor;

  return jsonb_build_object('status','completed','confirmed_at',confirmed_at_value,
    'preserved',jsonb_build_array('auth account','payments and billing','subscription entitlements',
      'send_events and protected sending statistics','gmail identity usage limits and account penalties',
      'team seats and account-protection records','erasure audit record','other participants shared-message records'));
end
$function$;
