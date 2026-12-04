-- Cookie consent, recorded per account rather than in a browser cookie.
--
-- The consent banner only ever appears to a signed-in, non-guest user (an
-- anonymous guest session has no durable identity worth attaching a choice
-- to), so the natural place to store the choice is the row that already
-- represents that account, not localStorage or a first-party cookie that a
-- cleared browser or a second device would silently lose.
--
--   * ONE row per user (UNIQUE user_id) — a running preference, not a log.
--     Re-consenting after a change overwrites it; the previous choice isn't
--     something the product needs to reconstruct.
--   * Essential cookies (session, CSRF, load balancing) are not a column
--     here — they are never optional and are not something a user can turn
--     off, so recording a permanently-true flag for them would just be
--     noise. `analytics` and `marketing` are the only real choices.
--   * Read/write is strictly self-scoped, same as weekly_checkins: this is
--     a private record of one person's choice, nothing else reads it.

CREATE TABLE IF NOT EXISTS public.cookie_consent (
  id          UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,

  analytics   BOOLEAN NOT NULL DEFAULT false,
  marketing   BOOLEAN NOT NULL DEFAULT false,

  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cookie_consent ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cookie_consent FORCE ROW LEVEL SECURITY;

CREATE POLICY "Users read own cookie consent"
  ON public.cookie_consent FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users record own cookie consent"
  ON public.cookie_consent FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own cookie consent"
  ON public.cookie_consent FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Deliberately no DELETE policy. Revoking consent means updating the row to
-- {analytics: false, marketing: false}, not erasing when the choice was
-- last made — the account deletion flow removes it anyway via the FK cascade.

CREATE TRIGGER trg_cookie_consent_updated
  BEFORE UPDATE ON public.cookie_consent
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

COMMENT ON TABLE public.cookie_consent IS
  'One row per user recording their analytics/marketing cookie choice. Essential cookies are not optional and are not tracked here.';
