-- A partially delivered campaign is not "running" unless a recipient is
-- actively claimed. Pending recipients remain ready for the next worker/browser
-- attempt; this avoids stale RUNNING status after a browser session stops.
create or replace function public.refresh_workspace_campaign_counts(p_campaign_id uuid)
returns public.workspace_campaigns
language plpgsql
security definer
set search_path to public, pg_temp
as $function$
declare
  v_campaign public.workspace_campaigns;
  v_total integer;
  v_sent integer;
  v_open integer;
  v_sending integer;
begin
  select count(*)::integer,
         count(*) filter (where status = 'sent')::integer,
         count(*) filter (where status in ('pending','sending','failed'))::integer,
         count(*) filter (where status = 'sending')::integer
    into v_total, v_sent, v_open, v_sending
    from public.workspace_campaign_recipients
   where campaign_id = p_campaign_id;

  update public.workspace_campaigns
     set recipient_count = v_total,
         sent_count = v_sent,
         status = case
           when exists (select 1 from public.workspace_campaign_recipients where campaign_id = p_campaign_id and status = 'uncertain') then 'needs_review'
           when v_total > 0 and v_sent = v_total then 'completed'
           when v_sending > 0 then 'running'
           when v_open = 0 and v_sent < v_total then 'failed'
           else 'ready'
         end,
         updated_at = clock_timestamp()
   where id = p_campaign_id
   returning * into v_campaign;
  return v_campaign;
end;
$function$;
