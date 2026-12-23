-- D'Mailer Railway background worker (additive).
-- Canonical ledger ONLY: public.workspace_campaigns + public.workspace_campaign_recipients.
-- Never touches legacy public.campaigns / public.campaign_recipients.
-- Preserves all existing campaign, recipient, Gmail profile, billing and history data.

-- 1. Campaign delivery settings and lifecycle timestamps -----------------------
ALTER TABLE public.workspace_campaigns
  ADD COLUMN IF NOT EXISTS delay_seconds integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS group_visibility text NOT NULL DEFAULT 'bcc',
  ADD COLUMN IF NOT EXISTS permanent_send_protection boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS preferred_profile_id uuid NULL REFERENCES public.gmail_profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS paused_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_error text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workspace_campaigns_delay_seconds_check') THEN
    ALTER TABLE public.workspace_campaigns
      ADD CONSTRAINT workspace_campaigns_delay_seconds_check CHECK (delay_seconds BETWEEN 1 AND 3600);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'workspace_campaigns_group_visibility_check') THEN
    ALTER TABLE public.workspace_campaigns
      ADD CONSTRAINT workspace_campaigns_group_visibility_check CHECK (group_visibility IN ('bcc','cc'));
  END IF;
END $$;

-- Allow a durable 'cancelled' state. Drop whichever status CHECK currently exists
-- (the bootstrap used an unnamed constraint) and recreate it as a superset.
DO $$
DECLARE v_name text;
BEGIN
  FOR v_name IN
    SELECT con.conname
      FROM pg_constraint con
     WHERE con.conrelid = 'public.workspace_campaigns'::regclass
       AND con.contype = 'c'
       AND pg_get_constraintdef(con.oid) ILIKE '%status%'
       AND pg_get_constraintdef(con.oid) ILIKE '%needs_review%'
  LOOP
    EXECUTE format('ALTER TABLE public.workspace_campaigns DROP CONSTRAINT %I', v_name);
  END LOOP;
END $$;
ALTER TABLE public.workspace_campaigns
  ADD CONSTRAINT workspace_campaigns_status_check
  CHECK (status IN ('ready','running','paused','completed','needs_review','failed','cancelled'));

CREATE INDEX IF NOT EXISTS workspace_campaigns_running_idx
  ON public.workspace_campaigns (updated_at)
  WHERE status = 'running';

-- 2. Per-recipient persisted content ----------------------------------------------
ALTER TABLE public.workspace_campaign_recipients
  ADD COLUMN IF NOT EXISTS recipient_name text,
  ADD COLUMN IF NOT EXISTS recipient_company text,
  ADD COLUMN IF NOT EXISTS template_slot text NOT NULL DEFAULT 'A',
  ADD COLUMN IF NOT EXISTS message_subject text,
  ADD COLUMN IF NOT EXISTS message_body text;

-- 3. Worker settings (one row per owner) ------------------------------------------
CREATE TABLE IF NOT EXISTS public.workspace_worker_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.workspace_worker_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_worker_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.workspace_worker_settings TO authenticated;
GRANT ALL ON public.workspace_worker_settings TO service_role;
DROP POLICY IF EXISTS "Owners read own worker settings" ON public.workspace_worker_settings;
CREATE POLICY "Owners read own worker settings" ON public.workspace_worker_settings
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

-- 4. Worker operational events -----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.workspace_worker_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id uuid NULL REFERENCES public.workspace_campaigns(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  message text NOT NULL DEFAULT '',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS workspace_worker_events_user_created_idx
  ON public.workspace_worker_events (user_id, created_at DESC);
ALTER TABLE public.workspace_worker_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_worker_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.workspace_worker_events TO authenticated;
GRANT ALL ON public.workspace_worker_events TO service_role;
DROP POLICY IF EXISTS "Owners read own worker events" ON public.workspace_worker_events;
CREATE POLICY "Owners read own worker events" ON public.workspace_worker_events
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

-- Owners may observe (read-only) their own campaign rows for Realtime progress.
GRANT SELECT ON public.workspace_campaigns TO authenticated;
DROP POLICY IF EXISTS "Owners read own workspace campaigns" ON public.workspace_campaigns;
CREATE POLICY "Owners read own workspace campaigns" ON public.workspace_campaigns
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'workspace_campaigns') THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.workspace_campaigns';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'workspace_worker_events') THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.workspace_worker_events';
    END IF;
  END IF;
END $$;

-- 5. Atomic worker claim: pending rows of a RUNNING campaign only -----------------
-- 'sending' and 'uncertain' rows are NEVER reclaimed automatically. An expired lease
-- does not prove Gmail rejected the message.
DROP FUNCTION IF EXISTS public.claim_workspace_campaign_recipients(uuid, integer, integer);
CREATE FUNCTION public.claim_workspace_campaign_recipients(
  p_campaign_id uuid,
  p_limit integer DEFAULT 1,
  p_lease_seconds integer DEFAULT 240
)
RETURNS SETOF public.workspace_campaign_recipients
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_token uuid := gen_random_uuid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 1), 500));
  v_lease integer := greatest(30, least(coalesce(p_lease_seconds, 240), 1800));
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_campaigns c
     WHERE c.id = p_campaign_id AND c.status = 'running'
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH picked AS (
    SELECT r.id
      FROM public.workspace_campaign_recipients r
      JOIN public.workspace_campaigns c ON c.id = r.campaign_id
     WHERE r.campaign_id = p_campaign_id
       AND c.status = 'running'
       AND r.status = 'pending'
     ORDER BY r.created_at, r.id
     FOR UPDATE OF r SKIP LOCKED
     LIMIT v_limit
  )
  UPDATE public.workspace_campaign_recipients r
     SET status = 'sending',
         attempts = r.attempts + 1,
         claim_token = v_token,
         claim_expires_at = clock_timestamp() + make_interval(secs => v_lease),
         last_error = NULL,
         updated_at = clock_timestamp()
    FROM picked
   WHERE r.id = picked.id
     AND r.status = 'pending'
  RETURNING r.*;
END;
$$;

-- 6. Count refresh: confirmed 'sent' only; preserves paused/cancelled -------------
DROP FUNCTION IF EXISTS public.refresh_workspace_campaign_counts(uuid);
CREATE FUNCTION public.refresh_workspace_campaign_counts(p_campaign_id uuid)
RETURNS public.workspace_campaigns
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_campaign public.workspace_campaigns;
  v_total integer;
  v_sent integer;
  v_pending integer;
  v_sending integer;
  v_uncertain integer;
BEGIN
  SELECT count(*)::integer,
         count(*) FILTER (WHERE status = 'sent')::integer,
         count(*) FILTER (WHERE status = 'pending')::integer,
         count(*) FILTER (WHERE status = 'sending')::integer,
         count(*) FILTER (WHERE status = 'uncertain')::integer
    INTO v_total, v_sent, v_pending, v_sending, v_uncertain
    FROM public.workspace_campaign_recipients
   WHERE campaign_id = p_campaign_id;

  UPDATE public.workspace_campaigns c
     SET recipient_count = v_total,
         sent_count = v_sent,
         status = CASE
           WHEN c.status IN ('paused','cancelled') THEN c.status
           WHEN c.status IN ('ready','running') AND v_total > 0
                AND v_pending = 0 AND v_sending = 0 AND v_uncertain = 0 THEN 'completed'
           WHEN c.status = 'running' AND v_uncertain > 0
                AND v_pending = 0 AND v_sending = 0 THEN 'paused'
           WHEN c.status IN ('completed','failed','needs_review') AND v_pending > 0 THEN 'ready'
           ELSE c.status
         END,
         completed_at = CASE
           WHEN c.status IN ('ready','running') AND v_total > 0
                AND v_pending = 0 AND v_sending = 0 AND v_uncertain = 0 THEN clock_timestamp()
           ELSE c.completed_at
         END,
         paused_at = CASE
           WHEN c.status = 'running' AND v_uncertain > 0
                AND v_pending = 0 AND v_sending = 0 THEN clock_timestamp()
           ELSE c.paused_at
         END,
         last_error = CASE
           WHEN c.status = 'running' AND v_uncertain > 0
                AND v_pending = 0 AND v_sending = 0
             THEN 'Some deliveries have an uncertain Gmail outcome and need review. They will not be resent automatically.'
           ELSE c.last_error
         END,
         updated_at = clock_timestamp()
   WHERE c.id = p_campaign_id
   RETURNING c.* INTO v_campaign;
  RETURN v_campaign;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_workspace_campaign_recipients(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refresh_workspace_campaign_counts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_workspace_campaign_recipients(uuid, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.refresh_workspace_campaign_counts(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
