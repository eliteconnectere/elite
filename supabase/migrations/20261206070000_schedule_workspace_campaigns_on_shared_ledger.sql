-- Schedule existing D'Mailer workspace campaigns on the canonical shared ledger.
-- No new campaign workspace or recipient ledger is created.
ALTER TABLE public.workspace_campaigns
  ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;

ALTER TABLE public.workspace_campaigns
  DROP CONSTRAINT IF EXISTS workspace_campaigns_status_check;

ALTER TABLE public.workspace_campaigns
  ADD CONSTRAINT workspace_campaigns_status_check
  CHECK (status IN ('ready','scheduled','running','paused','completed','needs_review','failed','cancelled'));

CREATE INDEX IF NOT EXISTS workspace_campaigns_scheduled_due_idx
  ON public.workspace_campaigns (scheduled_at, user_id)
  WHERE status = 'scheduled' AND scheduled_at IS NOT NULL;

NOTIFY pgrst, 'reload schema';
