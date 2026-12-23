create table if not exists public.rex_action_approvals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null unique,
  title text not null,
  summary text not null default '',
  plan jsonb not null,
  plan_hash text not null check (plan_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending'
    check (status in ('pending', 'executing', 'executed', 'failed', 'expired')),
  expires_at timestamptz not null,
  approved_at timestamptz,
  executed_at timestamptz,
  result jsonb,
  created_at timestamptz not null default now(),
  constraint rex_action_approvals_plan_is_array check (jsonb_typeof(plan) = 'array')
);

create index if not exists rex_action_approvals_user_created_idx
  on public.rex_action_approvals (user_id, created_at desc);
create index if not exists rex_action_approvals_pending_expiry_idx
  on public.rex_action_approvals (expires_at)
  where status = 'pending';

create table if not exists public.rex_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  severity text not null default 'info'
    check (severity in ('info', 'notice', 'warning', 'error')),
  title text not null,
  detail text,
  event_key text,
  source text not null default 'rex',
  correlation_id uuid,
  action_id uuid references public.rex_action_approvals(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists rex_events_user_occurred_idx
  on public.rex_events (user_id, occurred_at desc);
create index if not exists rex_events_action_id_idx
  on public.rex_events (action_id)
  where action_id is not null;

alter table public.rex_action_approvals enable row level security;
alter table public.rex_events enable row level security;

revoke all on public.rex_action_approvals from anon, authenticated;
revoke all on public.rex_events from anon, authenticated;
grant all on public.rex_action_approvals to service_role;
grant all on public.rex_events to service_role;
