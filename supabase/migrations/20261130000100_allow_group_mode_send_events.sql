-- CC/BCC group sends are a first-class sending mode. Each row in send_events
-- still represents one delivered recipient, so existing allowance and 24h
-- queries remain recipient-based across all modes.
alter table public.send_events
  drop constraint if exists send_events_mode_check;

alter table public.send_events
  add constraint send_events_mode_check
  check (mode in ('standard', 'elite', 'group'));
