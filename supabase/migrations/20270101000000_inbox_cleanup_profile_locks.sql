-- Inbox Cleanup Mode: durable server-side sender exclusions and encrypted credential slot.
create table if not exists public.inbox_cleanup_profiles (
  user_id uuid not null references auth.users(id) on delete cascade,
  gmail_profile_id uuid not null references public.gmail_profiles(id) on delete cascade,
  app_password_ciphertext text,
  enabled boolean not null default true,
  connection_status text not null default 'not_configured'
    check (connection_status in ('not_configured','connected','error')),
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, gmail_profile_id)
);
create index if not exists inbox_cleanup_profiles_enabled_idx
  on public.inbox_cleanup_profiles (user_id, gmail_profile_id) where enabled = true;
alter table public.inbox_cleanup_profiles enable row level security;
revoke all on public.inbox_cleanup_profiles from public, anon, authenticated;
grant all on public.inbox_cleanup_profiles to service_role;

alter table public.inbox_cleanup_profiles add column if not exists active_days smallint[] not null default array[1,2,3,4,5]::smallint[], add column if not exists start_hour smallint not null default 9 check (start_hour between 0 and 23), add column if not exists end_hour smallint not null default 17 check (end_hour between 0 and 23), add column if not exists timezone text not null default 'UTC', add column if not exists daily_start smallint not null default 3 check (daily_start between 1 and 25), add column if not exists daily_increase smallint not null default 2 check (daily_increase between 0 and 10), add column if not exists daily_maximum smallint not null default 25 check (daily_maximum between 1 and 100), add column if not exists checks_today smallint not null default 0, add column if not exists checks_date date;
