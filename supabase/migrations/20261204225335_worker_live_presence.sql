-- Single-row live worker presence. Operational updates overwrite this row;
-- they are not appended to workspace_worker_events or campaign history.
ALTER TABLE public.workspace_worker_settings
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz,
  ADD COLUMN IF NOT EXISTS live_status text NOT NULL DEFAULT 'offline',
  ADD COLUMN IF NOT EXISTS live_message text,
  ADD COLUMN IF NOT EXISTS active_campaign_id uuid NULL
    REFERENCES public.workspace_campaigns(id) ON DELETE SET NULL;

UPDATE public.workspace_worker_settings
   SET live_status = CASE WHEN enabled THEN 'starting' ELSE 'disabled' END,
       live_message = CASE WHEN enabled
         THEN 'Background Worker is starting and waiting for a campaign.'
         ELSE 'Background Worker is turned off.' END
 WHERE live_status IS NULL OR live_status = 'offline';

NOTIFY pgrst, 'reload schema';
