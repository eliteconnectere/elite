alter table public.user_presence
  add column if not exists user_agent text,
  add column if not exists platform text;

comment on column public.user_presence.user_agent is 'Latest browser user-agent reported by the signed-in client; overwritten on each heartbeat, not an event history.';
comment on column public.user_presence.platform is 'Latest client platform reported by the signed-in client; overwritten on each heartbeat, not an event history.';
