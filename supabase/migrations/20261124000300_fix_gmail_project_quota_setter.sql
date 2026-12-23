-- Fix the row assignment in the project quota setter: the table row has five
-- columns, so capture the complete row before returning the public four-column view.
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
  returning * into v_current;

  return query select v_current.status, v_current.reason, v_current.resume_at, v_current.updated_at;
end;
$$;

revoke all on function public.set_gmail_project_quota_state(text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.set_gmail_project_quota_state(text, text, timestamptz)
  to service_role;
