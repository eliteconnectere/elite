create table if not exists public.user_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen timestamptz not null default now()
);

create index if not exists user_presence_last_seen_idx
  on public.user_presence (last_seen desc);

alter table public.user_presence enable row level security;

revoke all on table public.user_presence from anon, authenticated;
grant all on table public.user_presence to service_role;

comment on table public.user_presence is
  'Server-maintained last-seen heartbeat for live account presence; accessed only by service role.';
