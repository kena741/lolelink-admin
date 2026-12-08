ALTER TABLE public.provider
  ADD COLUMN IF NOT EXISTS referred_by uuid REFERENCES public.provider (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS provider_referred_by_idx
  ON public.provider (referred_by)
  WHERE referred_by IS NOT NULL;

COMMENT ON COLUMN public.provider.referred_by IS
  'Provider id who referred this provider; null when unknown / direct signup.';
