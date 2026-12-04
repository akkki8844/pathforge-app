-- Weekly check-in: the student's own account of the week.
--
-- Every other figure on the dashboard is measured *about* the student —
-- readiness against a tier, essays started, letters submitted. None of it
-- records how the week actually felt or what was actually done, which is the
-- one input only they can supply and the one that makes the rest legible in
-- hindsight ("scores flat for three weeks" reads very differently next to
-- "morale 2, exams").
--
-- Shape follows YC Startup School's founder update: one short structured entry
-- per week, editable while the week is open, reviewable forever after.
--
--   * ONE row per ISO week per user. `week_start` is the Monday of that week,
--     which makes "one per week" a plain UNIQUE constraint rather than a rule
--     enforced in application code.
--   * Editable until the week closes. Enforced in the UPDATE policy, not just
--     in the UI — a closed week is a record, not a draft.
--   * Read/write is strictly self-scoped. No admin read policy: this is a
--     private journal, and nothing in the product needs to read it.

CREATE TABLE IF NOT EXISTS public.weekly_checkins (
  id          UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- Monday of the ISO week this entry covers, in the student's own local week.
  -- Stored as a DATE rather than (iso_year, iso_week) so ordering, ranges and
  -- "the last 12 weeks" are all plain date arithmetic.
  week_start  DATE NOT NULL,

  -- 1..7. Seven stations, not five: an odd scale keeps a true neutral (4), and
  -- seven is the widest rail that still gives a 44px tap target on a 320px
  -- phone. The UI never shows this as a number alone — it is always paired
  -- with a word.
  morale      SMALLINT NOT NULL,

  -- What they actually did. Required: a check-in with a mood and no substance
  -- is a mood ring, and would make the history worthless to read back.
  progress    TEXT NOT NULL,

  -- How the week went — the part that explains the mood. Optional on purpose,
  -- so a busy week still gets logged instead of skipped.
  reflection  TEXT,

  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT weekly_checkins_one_per_week UNIQUE (user_id, week_start),
  -- ISODOW 1 = Monday. Rejects a client that computed the week boundary wrong
  -- rather than silently storing two "weeks" three days apart.
  CONSTRAINT weekly_checkins_week_is_monday CHECK (EXTRACT(ISODOW FROM week_start) = 1),
  CONSTRAINT weekly_checkins_morale_range CHECK (morale BETWEEN 1 AND 7),
  CONSTRAINT weekly_checkins_progress_len
    CHECK (char_length(btrim(progress)) BETWEEN 1 AND 2000),
  CONSTRAINT weekly_checkins_reflection_len
    CHECK (reflection IS NULL OR char_length(reflection) <= 2000)
);

-- The only read the app performs: this user's weeks, newest first.
CREATE INDEX IF NOT EXISTS idx_weekly_checkins_user_week
  ON public.weekly_checkins (user_id, week_start DESC);

ALTER TABLE public.weekly_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_checkins FORCE ROW LEVEL SECURITY;

CREATE POLICY "Users read own weekly check-ins"
  ON public.weekly_checkins FOR SELECT
  USING (auth.uid() = user_id);

-- A check-in can be filed for the current week or the one just gone (the
-- Sunday-night writer who is already past midnight UTC), never for a future
-- week and never backfilled into history. `+ 1 day` absorbs the timezone skew
-- between the student's local Monday and the server's.
CREATE POLICY "Users file own weekly check-ins"
  ON public.weekly_checkins FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND week_start <= (CURRENT_DATE + INTERVAL '1 day')
    AND week_start >= (CURRENT_DATE - INTERVAL '8 days')
  );

-- Editable until the week closes. A week_start inside the last 7 days is the
-- week currently running; anything older is settled history and is not
-- rewritable, which is the whole point of keeping the record.
CREATE POLICY "Users edit the open week"
  ON public.weekly_checkins FOR UPDATE
  USING (
    auth.uid() = user_id
    AND week_start >= (CURRENT_DATE - INTERVAL '7 days')
  )
  WITH CHECK (
    auth.uid() = user_id
    AND week_start >= (CURRENT_DATE - INTERVAL '7 days')
  );

-- Deliberately no DELETE policy. The student can rewrite the open week as many
-- times as they like; they cannot quietly erase a bad one after the fact.

CREATE TRIGGER trg_weekly_checkins_updated
  BEFORE UPDATE ON public.weekly_checkins
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

COMMENT ON TABLE public.weekly_checkins IS
  'One student-authored check-in per ISO week: morale (1-7), what they did, how it went. Editable only while the week is open.';
