-- Recurring calendar events: a student's own "every Tuesday club meeting" or
-- "every weekday study hall" shouldn't need one routine_events row per
-- occurrence forever. `recurrence` names a fixed pattern anchored on the
-- row's own starts_at, and `recurrence_end` optionally caps how far it
-- repeats — NULL means "repeats indefinitely forward from starts_at".
--
-- Deliberately not a full RRULE: five named patterns cover what a student's
-- own calendar actually needs (a class-like weekly thing, a daily habit-like
-- thing, a monthly/yearly reminder), and each one is answerable with plain
-- date arithmetic in buildAgenda() rather than an RRULE parser. There is no
-- per-occurrence exception model — editing a recurring event's row edits
-- every occurrence, the same way editing a timetable class does.
ALTER TABLE public.routine_events
  ADD COLUMN IF NOT EXISTS recurrence text,
  ADD COLUMN IF NOT EXISTS recurrence_end timestamptz;

ALTER TABLE public.routine_events
  DROP CONSTRAINT IF EXISTS routine_events_recurrence;
ALTER TABLE public.routine_events
  ADD CONSTRAINT routine_events_recurrence CHECK (
    recurrence IS NULL OR recurrence IN ('daily', 'weekdays', 'weekly', 'monthly', 'yearly')
  );

ALTER TABLE public.routine_events
  DROP CONSTRAINT IF EXISTS routine_events_recurrence_end;
ALTER TABLE public.routine_events
  ADD CONSTRAINT routine_events_recurrence_end CHECK (
    recurrence_end IS NULL OR recurrence IS NOT NULL
  );
