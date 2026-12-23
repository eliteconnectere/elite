-- Store the owner's selected Gmail profile on a monitored campaign.
-- This is additive and does not alter or delete existing campaign data.
alter table public.campaigns
  add column if not exists preferred_profile_id uuid null;

alter table public.campaigns drop constraint if exists campaigns_status_check;
alter table public.campaigns add constraint campaigns_status_check
  check (status = any (array['pending_approval','queued','running','paused','completed','failed','cancelled']::text[]));

create unique index if not exists campaign_delivery_history_workspace_dedupe_idx
  on public.campaign_delivery_history (user_id, recipient_email, subject, body_hash)
  where campaign_id is null;
