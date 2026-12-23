ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS preferred_profile_id uuid
  REFERENCES public.gmail_profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_campaigns_preferred_profile
  ON public.campaigns (preferred_profile_id)
  WHERE preferred_profile_id IS NOT NULL;
