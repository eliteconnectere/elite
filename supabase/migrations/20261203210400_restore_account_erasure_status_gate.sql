-- Account safety gate: allow authenticated users to read only their own pending erasure countdown.
CREATE TABLE IF NOT EXISTS public.user_data_erasure_requests (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 status text NOT NULL CHECK (status IN ('countdown','cancelled','completed')),
 requested_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 confirmed_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_data_erasure_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.user_data_erasure_requests TO authenticated;
GRANT ALL ON public.user_data_erasure_requests TO service_role;
CREATE POLICY "Users can read their own erasure status"
 ON public.user_data_erasure_requests FOR SELECT TO authenticated
 USING ((select auth.uid()) = user_id);
