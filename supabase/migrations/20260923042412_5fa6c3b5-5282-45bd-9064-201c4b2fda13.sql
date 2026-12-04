ALTER TABLE public.routine_events
  ADD COLUMN IF NOT EXISTS recurrence text,
  ADD COLUMN IF NOT EXISTS recurrence_end timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.routine_events'::regclass
      AND conname = 'routine_events_recurrence_check'
  ) THEN
    ALTER TABLE public.routine_events
      ADD CONSTRAINT routine_events_recurrence_check
      CHECK (recurrence IS NULL OR recurrence IN ('daily','weekdays','weekly','monthly','yearly'));
  END IF;
END $$;