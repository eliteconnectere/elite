-- Elite Connectere core database bootstrap. Derived from the verified source schema.
-- Server-only data tables intentionally have no client policies; service role only.
CREATE TABLE IF NOT EXISTS public.gmail_profiles (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  connector_id text NOT NULL,
  account_email text NOT NULL,
  email_key text NOT NULL,
  connection_key_ciphertext text NOT NULL,
  "position" integer NOT NULL DEFAULT 0,
  slot integer NOT NULL DEFAULT 0,
  gateway_identity text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  UNIQUE (user_id, connector_id, email_key)
);

CREATE TABLE IF NOT EXISTS public.gmail_identity_usage (
  email_key text NOT NULL,
  daily_limit integer NOT NULL DEFAULT 400,
  sent_count integer NOT NULL DEFAULT 0,
  sent_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'utc'::text))::date,
  exhausted_until timestamp with time zone,
  window_started_at timestamp with time zone NOT NULL DEFAULT now(),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (email_key)
);

CREATE TABLE IF NOT EXISTS public.gmail_identity_send_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  email_key text NOT NULL,
  sent_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.gmail_identity_send_reservations (
  id uuid NOT NULL,
  email_key text NOT NULL,
  recipient_count integer NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (id),
  CHECK (((recipient_count >= 1) AND (recipient_count <= 500)))
);

CREATE TABLE IF NOT EXISTS public.gmail_project_quota_state (
  project_key text NOT NULL,
  status text NOT NULL DEFAULT 'active'::text,
  reason text,
  resume_at timestamp with time zone,
  updated_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (project_key),
  CHECK ((status = ANY (ARRAY['active'::text, 'daily_limit'::text, 'project_rate_limit'::text]))),
  CHECK ((project_key = 'gmail_api'::text))
);

CREATE TABLE IF NOT EXISTS public.user_billing (
  user_id uuid NOT NULL,
  promo_started_at timestamp with time zone NOT NULL DEFAULT now(),
  registered_at timestamp with time zone NOT NULL DEFAULT now(),
  plan text NOT NULL DEFAULT 'free'::text,
  subscribed_until timestamp with time zone,
  plan_started_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.send_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  mode text NOT NULL,
  sent_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CHECK ((mode = ANY (ARRAY['standard'::text, 'elite'::text, 'group'::text]))),
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  reference text NOT NULL,
  user_id uuid NOT NULL,
  plan text NOT NULL,
  amount_kobo bigint NOT NULL,
  status text NOT NULL DEFAULT 'pending'::text,
  activated_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CHECK ((plan = ANY (ARRAY['starter'::text, 'standard'::text, 'premium'::text, 'promaxx'::text]))),
  UNIQUE (reference),
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CHECK ((amount_kobo > 0)),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.team_seats (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  member_email text NOT NULL,
  member_user_id uuid,
  status text NOT NULL DEFAULT 'pending'::text,
  invite_token text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  accepted_at timestamp with time zone,
  max_gmail_profiles integer NOT NULL DEFAULT 1,
  share_snippets boolean NOT NULL DEFAULT false,
  CHECK ((length(btrim(member_email)) > 3)),
  UNIQUE (invite_token),
  CHECK (((max_gmail_profiles >= 1) AND (max_gmail_profiles <= 75))),
  FOREIGN KEY (member_user_id) REFERENCES auth.users(id) ON DELETE SET NULL,
  FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (id),
  CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'revoked'::text])))
);

CREATE TABLE IF NOT EXISTS public.gmail_connect_attempts (
  id uuid NOT NULL,
  user_id uuid NOT NULL,
  redirect_uri text,
  status text NOT NULL DEFAULT 'pending'::text,
  email text,
  message text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  completed_at timestamp with time zone,
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.campaigns (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'pending_approval'::text,
  total_recipients integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  delay_seconds smallint NOT NULL DEFAULT 5,
  last_error text,
  next_run_at timestamp with time zone NOT NULL DEFAULT now(),
  scheduled_at timestamp with time zone,
  approved_at timestamp with time zone,
  paused_at timestamp with time zone,
  started_at timestamp with time zone,
  completed_at timestamp with time zone,
  rex_monitored boolean NOT NULL DEFAULT false,
  permanent_send_protection boolean NOT NULL DEFAULT true,
  worker_lease_token uuid,
  worker_lease_until timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  preferred_profile_id uuid,
  FOREIGN KEY (preferred_profile_id) REFERENCES gmail_profiles(id) ON DELETE SET NULL,
  CHECK ((status = ANY (ARRAY['pending_approval'::text, 'queued'::text, 'running'::text, 'paused'::text, 'completed'::text, 'failed'::text, 'cancelled'::text]))),
  CHECK ((delay_seconds = ANY (ARRAY[3, 4, 5, 8]))),
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.campaign_recipients (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  email text NOT NULL,
  recipient_name text,
  message_subject text,
  message_body text,
  status text NOT NULL DEFAULT 'pending'::text,
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamp with time zone NOT NULL DEFAULT now(),
  sent_at timestamp with time zone,
  last_error text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE CASCADE,
  PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.campaign_delivery_history (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  recipient_email text NOT NULL,
  subject text NOT NULL,
  body_hash text NOT NULL,
  gmail_profile_email text,
  sent_at timestamp with time zone NOT NULL DEFAULT now(),
  campaign_id uuid,
  PRIMARY KEY (id),
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.workspace_campaigns (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  campaign_hash text NOT NULL,
  subject text NOT NULL DEFAULT ''::text,
  body text NOT NULL DEFAULT ''::text,
  recipient_count integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'ready'::text,
  last_mode text NOT NULL DEFAULT 'elite'::text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (user_id, campaign_hash),
  CHECK ((sent_count >= 0)),
  CHECK ((status = ANY (ARRAY['ready'::text, 'running'::text, 'paused'::text, 'completed'::text, 'needs_review'::text, 'failed'::text]))),
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (id),
  CHECK ((last_mode = ANY (ARRAY['elite'::text, 'group'::text]))),
  CHECK ((recipient_count >= 0)),
  CHECK ((campaign_hash ~ '^[0-9a-f]{64}$'::text))
);

CREATE TABLE IF NOT EXISTS public.workspace_campaign_recipients (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,
  recipient_email text NOT NULL,
  normalized_email text GENERATED ALWAYS AS (lower(btrim(recipient_email))) STORED,
  status text NOT NULL DEFAULT 'pending'::text,
  attempts integer NOT NULL DEFAULT 0,
  claim_token uuid,
  claim_expires_at timestamp with time zone,
  gmail_profile_email text,
  gmail_message_id text,
  sent_at timestamp with time zone,
  last_error text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CHECK ((attempts >= 0)),
  CHECK ((status = ANY (ARRAY['pending'::text, 'sending'::text, 'sent'::text, 'uncertain'::text, 'failed'::text]))),
  PRIMARY KEY (id),
  UNIQUE (campaign_id, normalized_email),
  FOREIGN KEY (campaign_id) REFERENCES workspace_campaigns(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.workspace_send_allowance_locks (
  owner_user_id uuid NOT NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (owner_user_id),
  FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.workspace_send_allowance_reservations (
  id uuid NOT NULL,
  owner_user_id uuid NOT NULL,
  actor_user_id uuid NOT NULL,
  recipient_count integer NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (id),
  FOREIGN KEY (owner_user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  FOREIGN KEY (actor_user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
  CHECK (((recipient_count >= 1) AND (recipient_count <= 500)))
);

ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_delivery_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gmail_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gmail_identity_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gmail_identity_send_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gmail_identity_send_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gmail_project_quota_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.send_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gmail_connect_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_campaign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_send_allowance_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_send_allowance_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_seats ENABLE ROW LEVEL SECURITY;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT SELECT ON public.send_events,public.user_billing,public.payments,public.campaign_delivery_history TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.workspace_campaigns,public.workspace_campaign_recipients TO authenticated;
CREATE POLICY "Users read own send events" ON public.send_events FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
CREATE POLICY "Users read own billing" ON public.user_billing FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
CREATE POLICY "Users read own payments" ON public.payments FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
CREATE POLICY "Users read own delivery history" ON public.campaign_delivery_history FOR SELECT TO authenticated USING ((select auth.uid())=user_id);
CREATE POLICY "Users manage own workspace campaigns" ON public.workspace_campaigns FOR ALL TO authenticated USING ((select auth.uid())=user_id) WITH CHECK ((select auth.uid())=user_id);
CREATE POLICY "Users manage own workspace recipients" ON public.workspace_campaign_recipients FOR ALL TO authenticated USING (EXISTS(SELECT 1 FROM public.workspace_campaigns c WHERE c.id=campaign_id AND c.user_id=(select auth.uid()))) WITH CHECK (EXISTS(SELECT 1 FROM public.workspace_campaigns c WHERE c.id=campaign_id AND c.user_id=(select auth.uid())));
CREATE INDEX IF NOT EXISTS campaign_recipients_ready_claim_idx ON public.campaign_recipients(campaign_id,next_attempt_at,created_at) WHERE status='pending';
CREATE INDEX IF NOT EXISTS workspace_campaign_recipients_ready_idx ON public.workspace_campaign_recipients(campaign_id,status,created_at);
CREATE INDEX IF NOT EXISTS gmail_profiles_user ON public.gmail_profiles(user_id,connector_id,"position");
CREATE INDEX IF NOT EXISTS send_events_user_time ON public.send_events(user_id,sent_at DESC);
CREATE INDEX IF NOT EXISTS campaign_delivery_history_campaign_idx ON public.campaign_delivery_history(campaign_id);
