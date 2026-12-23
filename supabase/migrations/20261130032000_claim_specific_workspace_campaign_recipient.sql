create or replace function public.claim_workspace_campaign_recipient(
  p_campaign_id uuid,
  p_recipient_email text,
  p_lease_seconds integer default 240
)
returns setof public.workspace_campaign_recipients
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'Invalid workspace campaign claim lease';
  end if;
  return query
  update public.workspace_campaign_recipients r
     set status = 'sending',
         attempts = r.attempts + 1,
         claim_token = gen_random_uuid(),
         claim_expires_at = clock_timestamp() + make_interval(secs => p_lease_seconds),
         updated_at = clock_timestamp()
   where r.campaign_id = p_campaign_id
     and r.normalized_email = lower(btrim(p_recipient_email))
     and r.status = 'pending'
  returning r.*;
end;
$$;
revoke all on function public.claim_workspace_campaign_recipient(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.claim_workspace_campaign_recipient(uuid,text,integer) to service_role;