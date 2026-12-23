-- Distinguish historical duplicate suppression from actual delivery.
alter table public.workspace_campaign_recipients
  drop constraint if exists workspace_campaign_recipients_status_check;
alter table public.workspace_campaign_recipients
  add constraint workspace_campaign_recipients_status_check
  check (status in ('pending','sending','sent','skipped','uncertain','failed'));

create or replace function public.refresh_workspace_campaign_counts(p_campaign_id uuid)
returns public.workspace_campaigns
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_campaign public.workspace_campaigns;
  v_total integer;
  v_sent integer;
  v_skipped integer;
  v_open integer;
begin
  select count(*)::integer,
         count(*) filter (where status = 'sent')::integer,
         count(*) filter (where status = 'skipped')::integer,
         count(*) filter (where status in ('pending','sending','failed'))::integer
    into v_total, v_sent, v_skipped, v_open
    from public.workspace_campaign_recipients
   where campaign_id = p_campaign_id;
  update public.workspace_campaigns
     set recipient_count = v_total,
         sent_count = v_sent,
         status = case
           when exists (select 1 from public.workspace_campaign_recipients where campaign_id = p_campaign_id and status = 'uncertain') then 'needs_review'
           when v_total > 0 and v_sent + v_skipped = v_total then 'completed'
           when v_open = 0 and v_sent + v_skipped < v_total then 'failed'
           when v_sent > 0 then 'running'
           else 'ready'
         end,
         updated_at = clock_timestamp()
   where id = p_campaign_id
   returning * into v_campaign;
  return v_campaign;
end;
$$;

notify pgrst, 'reload schema';
