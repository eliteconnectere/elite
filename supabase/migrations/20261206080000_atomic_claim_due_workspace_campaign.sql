-- Atomically claim a due scheduled campaign only while its owner's worker toggle is ON.
-- This is a guarded state transition on the canonical workspace_campaigns row.
CREATE OR REPLACE FUNCTION public.claim_due_workspace_campaign(p_campaign_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  claimed_id uuid;
BEGIN
  UPDATE public.workspace_campaigns AS campaign
  SET status = 'running',
      started_at = COALESCE(campaign.started_at, now()),
      paused_at = NULL,
      completed_at = NULL,
      last_error = NULL,
      updated_at = now()
  FROM public.workspace_worker_settings AS worker_settings
  WHERE campaign.id = p_campaign_id
    AND campaign.user_id = worker_settings.user_id
    AND worker_settings.enabled = true
    AND campaign.status = 'scheduled'
    AND campaign.scheduled_at <= now()
    AND campaign.started_at IS NULL
  RETURNING campaign.id INTO claimed_id;

  RETURN claimed_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_due_workspace_campaign(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_workspace_campaign(uuid) TO service_role;
