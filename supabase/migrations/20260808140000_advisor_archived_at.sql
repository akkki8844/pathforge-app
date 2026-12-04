-- Advisor conversations: record WHEN a chat was archived, not just that it was.
--
-- `public.voice_advisor_sessions.archived boolean` already exists and is what
-- the client filters on today. This adds the timestamp alongside it rather than
-- replacing it, so the column can land without a client deploy and without a
-- window where the sidebar reads a column that isn't populated yet.
--
-- The trigger keeps the two in lockstep from either direction:
--   * flipping `archived` to true stamps `archived_at` (if not already set),
--   * flipping it back to false clears `archived_at`,
--   * setting `archived_at` directly implies `archived = true`.
-- Once the client is reading `archived_at`, dropping `archived` is a one-line
-- follow-up migration.

ALTER TABLE public.voice_advisor_sessions
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- Backfill: existing archived rows get their creation time, which is the best
-- available approximation — we never recorded the archive moment before.
UPDATE public.voice_advisor_sessions
   SET archived_at = created_at
 WHERE archived IS TRUE
   AND archived_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_voice_advisor_sessions_archived_at
  ON public.voice_advisor_sessions (user_id, archived_at DESC)
  WHERE archived_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.sync_voice_advisor_archived_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.archived IS TRUE AND NEW.archived_at IS NULL THEN
      NEW.archived_at := now();
    ELSIF NEW.archived_at IS NOT NULL THEN
      NEW.archived := true;
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: whichever column the caller touched drives the other one.
  IF NEW.archived IS DISTINCT FROM OLD.archived THEN
    IF NEW.archived IS TRUE THEN
      NEW.archived_at := COALESCE(NEW.archived_at, now());
    ELSE
      NEW.archived_at := NULL;
    END IF;
  ELSIF NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
    NEW.archived := (NEW.archived_at IS NOT NULL);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_voice_advisor_archived_at ON public.voice_advisor_sessions;
CREATE TRIGGER trg_voice_advisor_archived_at
  BEFORE INSERT OR UPDATE ON public.voice_advisor_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_voice_advisor_archived_at();

COMMENT ON COLUMN public.voice_advisor_sessions.archived_at IS
  'When the conversation was archived. NULL means active. Kept in sync with the legacy `archived` boolean by trg_voice_advisor_archived_at.';
