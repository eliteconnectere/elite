-- Restore Rex's owner-scoped, server-mediated feature and destination storage
-- on the replacement Supabase project. All reads/writes use authenticated
-- TanStack server functions with the service role; client roles get no direct access.

create table if not exists public.rex_dynamic_features (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  slug text not null,
  name text not null,
  description text not null default '',
  blueprint jsonb not null default '{}'::jsonb,
  version integer not null default 1 check (version >= 1),
  status text not null default 'published' check (status in ('draft','published','archived')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, slug)
);

create table if not exists public.rex_dynamic_feature_data (
  feature_id uuid primary key references public.rex_dynamic_features(id) on delete cascade,
  user_id uuid not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.rex_personal_destinations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 80),
  description text not null default '' check (length(description) <= 500),
  layout jsonb not null default '{"sections":[]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists rex_personal_destinations_user_name
  on public.rex_personal_destinations(user_id, lower(name));
create index if not exists rex_dynamic_features_user_updated
  on public.rex_dynamic_features(user_id, updated_at desc);
create index if not exists rex_personal_destinations_user_updated
  on public.rex_personal_destinations(user_id, updated_at desc);

alter table public.rex_dynamic_features enable row level security;
alter table public.rex_dynamic_feature_data enable row level security;
alter table public.rex_personal_destinations enable row level security;

revoke all on public.rex_dynamic_features from anon, authenticated;
revoke all on public.rex_dynamic_feature_data from anon, authenticated;
revoke all on public.rex_personal_destinations from anon, authenticated;
grant all on public.rex_dynamic_features to service_role;
grant all on public.rex_dynamic_feature_data to service_role;
grant all on public.rex_personal_destinations to service_role;

create or replace function public.touch_rex_workspace_updated_at()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists rex_dynamic_features_touch_updated_at on public.rex_dynamic_features;
create trigger rex_dynamic_features_touch_updated_at
before update on public.rex_dynamic_features
for each row execute function public.touch_rex_workspace_updated_at();

drop trigger if exists rex_personal_destinations_touch_updated_at on public.rex_personal_destinations;
create trigger rex_personal_destinations_touch_updated_at
before update on public.rex_personal_destinations
for each row execute function public.touch_rex_workspace_updated_at();
