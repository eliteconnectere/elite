-- Persist Google Gmail API project-level quota pauses so every signed-in workspace
-- stops initiating new sends when the shared Cloud project is throttled.
create table if not exists public.gmail_project_quota_state (
  project_key text primary key check (project_key = 'gmail_api'),
  status text not null default 'active'
    check (status in ('active', 'daily_limit', 'project_rate_limit')),
  reason text,
  resume_at timestamptz,
  updated_at timestamptz not null default clock_timestamp()
);

insert into public.gmail_project_quota_state(project_key, status)
values ('gmail_api', 'active')
on conflict (project_key) do nothing;

alter table public.gmail_project_quota_state enable row level security;
revoke all on public.gmail_project_quota_state from public, anon, authenticated;
grant select on public.gmail_project_quota_state to authenticated;
drop policy if exists "Signed-in users can read shared Gmail quota status"
  on public.gmail_project_quota_state;
create policy "Signed-in users can read shared Gmail quota status"
  on public.gmail_project_quota_state
  for select to authenticated
  using (true);

create or replace function public.set_gmail_project_quota_state(
  p_status text,
  p_reason text default null,
  p_resume_at timestamptz default null
)
returns table(status text, reason text, resume_at timestamptz, updated_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_resume_at timestamptz;
  v_current public.gmail_project_quota_state%rowtype;
begin
  if p_status not in ('daily_limit', 'project_rate_limit') then
    raise exception 'Invalid Gmail project quota status';
  end if;

  if p_status = 'daily_limit' then
    -- Gmail project daily quota resets at midnight Pacific, including DST.
    v_resume_at := (
      (date_trunc('day', clock_timestamp() at time zone 'America/Los_Angeles')
        + interval '1 day') at time zone 'America/Los_Angeles'
    );
  else
    v_resume_at := greatest(
      clock_timestamp() + interval '1 second',
      least(coalesce(p_resume_at, clock_timestamp() + interval '60 seconds'),
            clock_timestamp() + interval '15 minutes')
    );
  end if;

  select * into v_current
  from public.gmail_project_quota_state
  where project_key = 'gmail_api'
  for update;

  -- A short burst cooldown must never overwrite a still-active daily pause.
  if v_current.status = 'daily_limit'
     and v_current.resume_at > clock_timestamp()
     and p_status = 'project_rate_limit' then
    return query select v_current.status, v_current.reason, v_current.resume_at, v_current.updated_at;
    return;
  end if;

  update public.gmail_project_quota_state
  set status = p_status,
      reason = left(coalesce(p_reason, p_status), 500),
      resume_at = v_resume_at,
      updated_at = clock_timestamp()
  where project_key = 'gmail_api'
  returning public.gmail_project_quota_state.status,
            public.gmail_project_quota_state.reason,
            public.gmail_project_quota_state.resume_at,
            public.gmail_project_quota_state.updated_at
  into v_current;

  return query select v_current.status, v_current.reason, v_current.resume_at, v_current.updated_at;
end;
$$;

create or replace function public.clear_expired_gmail_project_quota_state()
returns table(status text, reason text, resume_at timestamptz, updated_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.gmail_project_quota_state%rowtype;
begin
  update public.gmail_project_quota_state
  set status = 'active', reason = null, resume_at = null, updated_at = clock_timestamp()
  where project_key = 'gmail_api'
    and status <> 'active'
    and resume_at is not null
    and resume_at <= clock_timestamp()
  returning * into v_row;

  if not found then
    select * into v_row from public.gmail_project_quota_state where project_key = 'gmail_api';
  end if;

  return query select v_row.status, v_row.reason, v_row.resume_at, v_row.updated_at;
end;
$$;

revoke all on function public.set_gmail_project_quota_state(text, text, timestamptz)
  from public, anon, authenticated;
revoke all on function public.clear_expired_gmail_project_quota_state()
  from public, anon, authenticated;
grant execute on function public.set_gmail_project_quota_state(text, text, timestamptz)
  to service_role;
grant execute on function public.clear_expired_gmail_project_quota_state()
  to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'gmail_project_quota_state'
  ) then
    execute 'alter publication supabase_realtime add table public.gmail_project_quota_state';
  end if;
exception when undefined_object then
  -- Realtime publication is optional in projects where it has not been created.
  null;
end;
$$;

notify pgrst, 'reload schema';
