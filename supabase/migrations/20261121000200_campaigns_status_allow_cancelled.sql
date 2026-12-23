alter table public.campaigns drop constraint if exists campaigns_status_check;

alter table public.campaigns add constraint campaigns_status_check
  check (status = any (array['pending_approval','queued','running','paused','completed','failed','cancelled']::text[]));
