-- Settings: give the Preferences / Appearance / Language / Notifications
-- controls somewhere to actually live.
--
-- Before this migration `public.user_preferences` only held visibility,
-- ai_personalization and the four notify_* flags. Every other control on the
-- settings page was either component-local React state that evaporated on
-- unmount (refinement tone, recommendation ambition, auto-sync, contextual
-- tips, reduce motion, weekly digest) or a localStorage key that never left
-- the device (language, auto-translate). That is the "most things dont save
-- properly" report: the switches moved, nothing was written anywhere.
--
-- All columns are added IF NOT EXISTS with the same defaults the UI already
-- assumed, so existing rows keep their current effective behaviour and no
-- backfill is required.

ALTER TABLE public.user_preferences
  -- AI behaviour (Preferences section)
  ADD COLUMN IF NOT EXISTS ai_tone              text    NOT NULL DEFAULT 'balanced',
  ADD COLUMN IF NOT EXISTS rec_rigor            text    NOT NULL DEFAULT 'ambitious',

  -- Productivity (Preferences section)
  ADD COLUMN IF NOT EXISTS auto_sync_calendar   boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS show_tips            boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS reduce_motion        boolean NOT NULL DEFAULT false,

  -- Language section. The language code itself stays in localStorage
  -- (pf_language): useLanguage() reads it synchronously at boot to drive the
  -- Google Translate widget before any network round trip, so a DB column
  -- would be a second source of truth that is always one request late.
  ADD COLUMN IF NOT EXISTS auto_translate       boolean NOT NULL DEFAULT false,

  -- Notifications section. The weekly digest switch had no backing store at
  -- all; product announcements duplicated notify_product_updates in a second
  -- component with its own unsaved state.
  ADD COLUMN IF NOT EXISTS email_weekly_digest  boolean NOT NULL DEFAULT false;

-- Constrain the two enum-ish text columns so a bad client write fails loudly
-- instead of silently poisoning the AI prompt builders that will read them.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_preferences'::regclass
      AND conname  = 'user_preferences_ai_tone_check'
  ) THEN
    ALTER TABLE public.user_preferences
      ADD CONSTRAINT user_preferences_ai_tone_check
      CHECK (ai_tone IN ('precise', 'balanced', 'bold'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_preferences'::regclass
      AND conname  = 'user_preferences_rec_rigor_check'
  ) THEN
    ALTER TABLE public.user_preferences
      ADD CONSTRAINT user_preferences_rec_rigor_check
      CHECK (rec_rigor IN ('grounded', 'ambitious', 'reach'));
  END IF;
END $$;

COMMENT ON COLUMN public.user_preferences.ai_tone IS
  'Refinement tone for AI rewrites. Persisted by the settings page; not yet read by the refiner edge functions.';
COMMENT ON COLUMN public.user_preferences.rec_rigor IS
  'Recommendation ambition bias. Persisted by the settings page; not yet read by the recommendation engine.';
COMMENT ON COLUMN public.user_preferences.reduce_motion IS
  'Applied live via the data-reduce-motion attribute on <html> (see index.css).';
