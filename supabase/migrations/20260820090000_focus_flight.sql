-- Focus Flight: the journey record behind a focus session.
--
-- `routine_focus_sessions` stays exactly as it is and remains the single source
-- of truth for *minutes*. Every headline figure on the Focus page, every streak,
-- and `focusStats()` all read it and must keep reading it — a flight that also
-- stored its own duration would be a second number that can disagree with the
-- first one, which is the failure this migration is written to avoid.
--
-- What this table stores is the part of a focus flight that is *not* a duration:
-- where it went, what it was for, and the generated boarding-pass metadata that
-- makes the session collectible. One row per session, enforced by a UNIQUE
-- constraint on the session id rather than a composite key, so the relationship
-- can never quietly fan out.
--
-- Airport identity is denormalised on purpose. The airport dataset ships with
-- the client, so there is no airports table to reference, and a code alone
-- ("LHR") would leave history unreadable if that entry were ever renamed or
-- dropped from the dataset. Name, city, country and coordinates are copied at
-- booking time — the same reasoning as `routine_focus_sessions.target_label`.

CREATE TABLE IF NOT EXISTS public.routine_focus_flights (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,

  -- The focus session this flight *is*. Nullable because the flight row is
  -- written the moment the aircraft leaves the gate, whereas the session row is
  -- only written on landing (or on an early end) — the same instant its
  -- actual_minutes becomes knowable. A NULL here means "still in the air".
  focus_session_id   uuid UNIQUE REFERENCES public.routine_focus_sessions(id) ON DELETE CASCADE,

  origin_code        text NOT NULL,
  origin_name        text NOT NULL,
  origin_city        text NOT NULL,
  origin_country     text NOT NULL,
  origin_lat         double precision NOT NULL,
  origin_lon         double precision NOT NULL,

  destination_code    text NOT NULL,
  destination_name    text NOT NULL,
  destination_city    text NOT NULL,
  destination_country text NOT NULL,
  destination_lat     double precision NOT NULL,
  destination_lon     double precision NOT NULL,

  -- Great-circle kilometres between the two airports. Real geography, but the
  -- flight itself is simulated: nothing here claims a real aircraft moved.
  distance_km        integer NOT NULL DEFAULT 0,

  planned_minutes    integer NOT NULL,
  intent             text NOT NULL DEFAULT 'study',
  cabin              text NOT NULL DEFAULT 'quiet',
  objective          text,

  -- Boarding-pass metadata. Generated, stored, and never regenerated, so a pass
  -- reopened from history is the same pass the student tore.
  flight_number      text NOT NULL,
  seat               text NOT NULL,
  gate               text NOT NULL,

  status             text NOT NULL DEFAULT 'boarding',
  started_at         timestamptz NOT NULL DEFAULT now(),
  ended_at           timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT routine_focus_flights_intent CHECK (intent IN ('study','work','create','review')),
  CONSTRAINT routine_focus_flights_cabin  CHECK (cabin IN ('window','quiet','night','business')),
  CONSTRAINT routine_focus_flights_status CHECK (status IN ('boarding','in_flight','landed','diverted')),
  CONSTRAINT routine_focus_flights_minutes CHECK (planned_minutes BETWEEN 1 AND 600)
);

-- Every read is "my flights, newest first".
CREATE INDEX IF NOT EXISTS routine_focus_flights_user_started_idx
  ON public.routine_focus_flights (user_id, started_at DESC);

-- Restoring an interrupted flight after a refresh looks for the one row that is
-- still airborne, so that lookup gets its own partial index.
CREATE INDEX IF NOT EXISTS routine_focus_flights_active_idx
  ON public.routine_focus_flights (user_id)
  WHERE status IN ('boarding','in_flight');

ALTER TABLE public.routine_focus_flights ENABLE ROW LEVEL SECURITY;

-- Self-owned rows, identical in shape to every other routine_* policy: the
-- owner column is compared to auth.uid() directly, with no subquery to recurse
-- through.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'routine_focus_flights'
      AND policyname = 'routine_focus_flights_select_own'
  ) THEN
    CREATE POLICY routine_focus_flights_select_own
      ON public.routine_focus_flights FOR SELECT
      USING (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'routine_focus_flights'
      AND policyname = 'routine_focus_flights_insert_own'
  ) THEN
    CREATE POLICY routine_focus_flights_insert_own
      ON public.routine_focus_flights FOR INSERT
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'routine_focus_flights'
      AND policyname = 'routine_focus_flights_update_own'
  ) THEN
    CREATE POLICY routine_focus_flights_update_own
      ON public.routine_focus_flights FOR UPDATE
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'routine_focus_flights'
      AND policyname = 'routine_focus_flights_delete_own'
  ) THEN
    CREATE POLICY routine_focus_flights_delete_own
      ON public.routine_focus_flights FOR DELETE
      USING (user_id = auth.uid());
  END IF;
END $$;

-- Realtime, matching how the rest of the Routine tables are published so the
-- one per-user channel in `useRoutineRealtime` picks this up too.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'routine_focus_flights'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.routine_focus_flights;
  END IF;
END $$;

ALTER TABLE public.routine_focus_flights REPLICA IDENTITY FULL;

-- The student's home airport, so booking does not ask for it every time.
-- Stored as a bare IATA code: the dataset that resolves it to a name, city and
-- coordinates ships with the client, so storing the expansion here would be a
-- copy that goes stale the moment the dataset is corrected.
ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS focus_home_airport text;

COMMENT ON TABLE public.routine_focus_flights IS
  'The journey half of a focus session: route, generated boarding-pass metadata and outcome. routine_focus_sessions remains the only source of truth for minutes; focus_session_id is NULL only while the flight is still airborne. Distances are real great-circle geography, but the flight is simulated -- no row here describes real air traffic.';
COMMENT ON COLUMN public.user_preferences.focus_home_airport IS
  'IATA code of the student''s default departure airport for Focus Flight. Expanded client-side from the bundled airport dataset.';
