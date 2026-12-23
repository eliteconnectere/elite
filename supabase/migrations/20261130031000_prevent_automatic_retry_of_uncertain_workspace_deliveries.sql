-- An expired in-flight request is not safe to retry automatically: Gmail may
-- have accepted it before the network response was lost. Reconciliation must
-- explicitly move it back to pending only after proving it was not delivered.
create or replace function public.claim_workspace_campaign_recipients(
  p_campaign_id uuid,
  p_limit integer default 1,
  p_lease_seconds integer default 180
)
returns setof public.workspace_campaign_recipients
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_limit < 1 or p_limit > 500 or p_lease_seconds < 30 or p_lease_seconds > 900 then
    raise exception 'Invalid workspace campaign claim limits';
  end if;
  return query
  with picked as (
    select r.id
      from public.workspace_campaign_recipients r
     where r.campaign_id = p_campaign_id
       and r.status = 'pending'
     order by r.created_at, r.id
     for update skip locked
     limit p_limit
  )
  update public.workspace_campaign_recipients r
     set status = 'sending',
         attempts = r.attempts + 1,
         claim_token = gen_random_uuid(),
         claim_expires_at = clock_timestamp() + make_interval(secs => p_lease_seconds),
         updated_at = clock_timestamp()
    from picked
   where r.id = picked.id
  returning r.*;
end;
$$;
revoke all on function public.claim_workspace_campaign_recipients(uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function public.claim_workspace_campaign_recipients(uuid, integer, integer)
  to service_role;