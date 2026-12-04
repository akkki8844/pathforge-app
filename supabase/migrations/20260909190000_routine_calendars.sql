-- Multiple calendars: a student's own "Work", "Personal", "Birthdays" —
-- separate from `category` (exam/deadline/school/…), which describes *what
-- kind* of thing an event is, not *which calendar* it lives on. A calendar
-- here is purely an organizing bucket with a name and a color; there is no
-- sharing, membership, or invite concept on it — every row it can ever hold
-- already belongs to exactly one user via routine_events.user_id, so a
-- calendar is scoped to its owner the same way every other Routine table is.
CREATE TABLE IF NOT EXISTS public.routine_calendars (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name        text NOT NULL,
  color       text NOT NULL DEFAULT 'blue',
  -- The calendar an event lands on when its dialog doesn't ask — every user
  -- gets exactly one of these, created alongside their first calendar row so
  -- "assign this event to a calendar" always has a target.
  is_default  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_calendars_color CHECK (
    color IN ('slate','blue','violet','emerald','amber','rose','cyan','orange')
  )
);

CREATE INDEX IF NOT EXISTS routine_calendars_user_idx ON public.routine_calendars (user_id);

-- One default calendar per user, enforced the same way a unique partial
-- index enforces "one primary email" elsewhere — not a trigger, so it can't
-- be raced by two concurrent inserts.
CREATE UNIQUE INDEX IF NOT EXISTS routine_calendars_one_default_idx
  ON public.routine_calendars (user_id) WHERE is_default;

ALTER TABLE public.routine_events
  ADD COLUMN IF NOT EXISTS calendar_id uuid REFERENCES public.routine_calendars(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS routine_events_calendar_idx ON public.routine_events (calendar_id);

DROP TRIGGER IF EXISTS routine_calendars_touch ON public.routine_calendars;
CREATE TRIGGER routine_calendars_touch
  BEFORE UPDATE ON public.routine_calendars
  FOR EACH ROW EXECUTE FUNCTION public.routine_touch_updated_at();

ALTER TABLE public.routine_calendars ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS routine_calendars_select_own ON public.routine_calendars;
CREATE POLICY routine_calendars_select_own ON public.routine_calendars
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS routine_calendars_insert_own ON public.routine_calendars;
CREATE POLICY routine_calendars_insert_own ON public.routine_calendars
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS routine_calendars_update_own ON public.routine_calendars;
CREATE POLICY routine_calendars_update_own ON public.routine_calendars
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS routine_calendars_delete_own ON public.routine_calendars;
CREATE POLICY routine_calendars_delete_own ON public.routine_calendars
  FOR DELETE USING (auth.uid() = user_id);

ALTER TABLE public.routine_calendars REPLICA IDENTITY FULL;
DO $$
BEGIN
  EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.routine_calendars';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

-- Every existing user's events need somewhere to land: one "My calendar"
-- default per user who already has at least one routine_events row, with
-- every one of their existing events pointed at it.
DO $$
DECLARE
  u uuid;
  cal_id uuid;
BEGIN
  FOR u IN SELECT DISTINCT user_id FROM public.routine_events LOOP
    cal_id := NULL;

    INSERT INTO public.routine_calendars (user_id, name, color, is_default)
    VALUES (u, 'My calendar', 'blue', true)
    ON CONFLICT DO NOTHING
    RETURNING id INTO cal_id;

    IF cal_id IS NULL THEN
      SELECT id INTO cal_id FROM public.routine_calendars
        WHERE user_id = u AND is_default LIMIT 1;
    END IF;

    UPDATE public.routine_events SET calendar_id = cal_id
      WHERE user_id = u AND calendar_id IS NULL;
  END LOOP;
END;
$$;
