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
