-- Retire the abandoned background campaign-worker path.
-- The live campaign sender is the authenticated workspace/browser flow and
-- stores campaign state in workspace_campaigns and workspace_campaign_recipients.

do $retire_worker_jobs$
declare
  v_job record;
begin
  for v_job in
    select jobid
    from cron.job
    where jobname in ('rex-campaign-worker', 'campaign-worker-dispatch')
  loop
    perform cron.unschedule(v_job.jobid);
  end loop;
end;
$retire_worker_jobs$;

-- These RPCs and lease fields existed solely for the retired worker.
drop function if exists public.claim_due_campaigns(integer, uuid, timestamptz, integer, integer);
drop function if exists public.claim_due_campaigns(integer, uuid, timestamptz, integer);

drop index if exists public.campaigns_due_unleased_idx;
drop index if exists public.campaigns_worker_lease_idx;

alter table if exists public.campaigns
  drop column if exists worker_lease_token,
  drop column if exists worker_lease_until;
