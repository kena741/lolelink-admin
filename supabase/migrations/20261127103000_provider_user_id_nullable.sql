-- Allow admin "lead" providers with no Auth login (same pattern as customer.user_id).
ALTER TABLE public.provider
  ALTER COLUMN user_id DROP NOT NULL;

COMMENT ON COLUMN public.provider.user_id IS
  'Auth user id when registered; null for admin leads (no login until registered).';
