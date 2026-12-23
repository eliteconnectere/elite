-- Durable shared delivery ledger for Elite Engine and CC/BCC Group mode.
-- Kept separate from Rex's approval/scheduling campaigns so the existing worker
-- cannot accidentally pick up interactive workspace campaigns.
create table if not exists public.workspace_campaigns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  campaign_hash text not null check (campaign_hash ~ '^[0-9a-f]{64}$'),
  subject text not null default '',
  body text not null default '',
  recipient_count integer not null default 0 check (recipient_count >= 0),
  sent_count integer not null default 0 check (sent_count >= 0),
  status text not null default 'ready'
    check (status in ('ready','running','paused','completed','needs_review','failed')),
  last_mode text not null default 'elite'
    check (last_mode in ('elite','group')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, campaign_hash)
);

create table if not exists public.workspace_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.workspace_campaigns(id) on delete cascade,
  recipient_email text not null,
  normalized_email text generated always as (lower(btrim(recipient_email))) stored,
  status text not null default 'pending'
    check (status in ('pending','sending','sent','uncertain','failed')),
  attempts integer not null default 0 check (attempts >= 0),
  claim_token uuid,
  claim_expires_at timestamptz,
  gmail_profile_email text,
  gmail_message_id text,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, normalized_email)
);

create index if not exists workspace_campaign_recipients_ready_idx
  on public.workspace_campaign_recipients(campaign_id, created_at)
  where status = 'pending';
create index if not exists workspace_campaign_recipients_claim_expiry_idx
  on public.workspace_campaign_recipients(claim_expires_at)
  where status = 'sending';
create index if not exists workspace_campaigns_owner_updated_idx
  on public.workspace_campaigns(user_id, updated_at desc);

alter table public.workspace_campaigns enable row level security;
alter table public.workspace_campaign_recipients enable row level security;
revoke all on public.workspace_campaigns from public, anon, authenticated;
revoke all on public.workspace_campaign_recipients from public, anon, authenticated;
grant all on public.workspace_campaigns to service_role;
grant all on public.workspace_campaign_recipients to service_role;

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
       and (r.status = 'pending'
         or (r.status = 'sending' and r.claim_expires_at < clock_timestamp()))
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

create or replace function public.refresh_workspace_campaign_counts(p_campaign_id uuid)
returns public.workspace_campaigns
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_campaign public.workspace_campaigns;
  v_total integer;
  v_sent integer;
  v_open integer;
begin
  select count(*)::integer,
         count(*) filter (where status = 'sent')::integer,
         count(*) filter (where status in ('pending','sending','failed'))::integer
    into v_total, v_sent, v_open
    from public.workspace_campaign_recipients
   where campaign_id = p_campaign_id;
  update public.workspace_campaigns
     set recipient_count = v_total,
         sent_count = v_sent,
         status = case
           when exists (select 1 from public.workspace_campaign_recipients where campaign_id = p_campaign_id and status = 'uncertain') then 'needs_review'
           when v_total > 0 and v_sent = v_total then 'completed'
           when v_open = 0 and v_sent < v_total then 'failed'
           when v_sent > 0 then 'running'
           else 'ready'
         end,
         updated_at = clock_timestamp()
   where id = p_campaign_id
   returning * into v_campaign;
  return v_campaign;
end;
$$;
revoke all on function public.refresh_workspace_campaign_counts(uuid) from public, anon, authenticated;
grant execute on function public.refresh_workspace_campaign_counts(uuid) to service_role;
