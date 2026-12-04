-- Routine: the student's everyday operating system.
--
-- Ten tables, one owner column, one source of truth per fact. The nine Routine
-- pages are *views* over this set, not nine private stores — a class lives only
-- in `routine_classes` and is rendered by Today and Calendar by derivation, a
-- completed task is a status change on one `routine_tasks` row that Today,
-- Calendar and any linked goal all read. Nothing here duplicates a record into
-- a second table so a second page can find it.
--
-- Deliberate choices worth recording:
--
--   * Times. Anything anchored to a wall clock that repeats weekly (a class
--     period) is `time` + `days_of_week`, because "Physics, Tuesdays 09:15" is
--     not an instant and storing it as one would drift across DST and travel.
--     Anything that happens once is `timestamptz`, which is an instant, and is
--     rendered in the viewer's zone by the client. Habit and study-block
--     bookkeeping is `date`, because "did I do it today" is a calendar
--     question, not an instant one.
--   * `days_of_week smallint[]` with 0=Sunday, matching JS `Date.getDay()`, so
--     the client never needs an off-by-one remap.
--   * Cross-entity links (`goal_id` on tasks and study blocks, `habit_id` on
--     logs, `goal_id` on milestones) are real foreign keys with explicit ON
--     DELETE behaviour, so a deleted goal can't leave tasks pointing at a ghost.
--     They are nullable everywhere except where the child is meaningless alone.
--   * Focus sessions carry `target_type`/`target_id` as a soft polymorphic
--     reference rather than five nullable FKs. A focus session is a historical
--     record: if the task it was against is later deleted the session still
--     happened, so `target_label` is denormalised on purpose to keep the
--     history readable after the target is gone.
--   * Every table is RLS-enabled with the same four self-scoped policies.
--     `user_id` defaults to `auth.uid()` so an insert that forgets it fails
--     closed at the policy rather than writing an orphan row.

-- ── Timetable: recurring weekly classes ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.routine_classes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  subject       text NOT NULL,
  teacher       text,
  location      text,
  start_time    time NOT NULL,
  end_time      time NOT NULL,
  days_of_week  smallint[] NOT NULL DEFAULT '{}',
  color         text NOT NULL DEFAULT 'slate',
  notes         text,
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_classes_time_order CHECK (end_time > start_time),
  CONSTRAINT routine_classes_days_bounded CHECK (
    days_of_week <@ ARRAY[0,1,2,3,4,5,6]::smallint[]
  )
);

-- ── Goals (declared before tasks/study blocks, which reference it) ───────
CREATE TABLE IF NOT EXISTS public.routine_goals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title         text NOT NULL,
  description   text,
  category      text NOT NULL DEFAULT 'academic',
  target_date   date,
  priority      text NOT NULL DEFAULT 'medium',
  status        text NOT NULL DEFAULT 'active',
  -- A manual override for goals whose progress can't be derived from linked
  -- activity (e.g. "reach 90% in Biology" before any milestone exists). NULL
  -- means "derive it from milestones and linked work".
  progress_override smallint,
  completed_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_goals_priority CHECK (priority IN ('low','medium','high')),
  CONSTRAINT routine_goals_status CHECK (status IN ('active','completed','paused','archived')),
  CONSTRAINT routine_goals_override_range CHECK (
    progress_override IS NULL OR (progress_override BETWEEN 0 AND 100)
  )
);

CREATE TABLE IF NOT EXISTS public.routine_goal_milestones (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id       uuid NOT NULL REFERENCES public.routine_goals(id) ON DELETE CASCADE,
  title         text NOT NULL,
  due_date      date,
  is_complete   boolean NOT NULL DEFAULT false,
  completed_at  timestamptz,
  sort_order    integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ── Study Planner: academic time allocation ──────────────────────────────
CREATE TABLE IF NOT EXISTS public.routine_study_blocks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  subject           text NOT NULL,
  topic             text,
  objective         text,
  planned_minutes   integer NOT NULL DEFAULT 45,
  completed_minutes integer NOT NULL DEFAULT 0,
  priority          text NOT NULL DEFAULT 'medium',
  scheduled_date    date NOT NULL,
  scheduled_start   time,
  status            text NOT NULL DEFAULT 'planned',
  goal_id           uuid REFERENCES public.routine_goals(id) ON DELETE SET NULL,
  completed_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_study_blocks_priority CHECK (priority IN ('low','medium','high')),
  CONSTRAINT routine_study_blocks_status CHECK (status IN ('planned','in_progress','completed','skipped')),
  CONSTRAINT routine_study_blocks_minutes CHECK (planned_minutes > 0 AND completed_minutes >= 0)
);

-- ── Tasks: general-purpose things to get done ────────────────────────────
CREATE TABLE IF NOT EXISTS public.routine_tasks (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title             text NOT NULL,
  description       text,
  due_at            timestamptz,
  priority          text NOT NULL DEFAULT 'medium',
  category          text NOT NULL DEFAULT 'general',
  status            text NOT NULL DEFAULT 'todo',
  estimated_minutes integer,
  recurrence        text NOT NULL DEFAULT 'none',
  goal_id           uuid REFERENCES public.routine_goals(id) ON DELETE SET NULL,
  completed_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_tasks_priority CHECK (priority IN ('low','medium','high')),
  CONSTRAINT routine_tasks_status CHECK (status IN ('todo','in_progress','done')),
  CONSTRAINT routine_tasks_recurrence CHECK (recurrence IN ('none','daily','weekly','monthly'))
);

-- ── Reminders: bring this back to my attention at a time ─────────────────
CREATE TABLE IF NOT EXISTS public.routine_reminders (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title             text NOT NULL,
  notes             text,
  remind_at         timestamptz NOT NULL,
  repeat_rule       text NOT NULL DEFAULT 'none',
  notify            boolean NOT NULL DEFAULT true,
  status            text NOT NULL DEFAULT 'pending',
  completed_at      timestamptz,
  -- Guards the notification fan-out against double-sending the same occurrence.
  last_notified_at  timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_reminders_repeat CHECK (repeat_rule IN ('none','daily','weekdays','weekly','monthly','yearly')),
  CONSTRAINT routine_reminders_status CHECK (status IN ('pending','done','dismissed'))
);

-- ── Calendar: one-off events that aren't a class, task or study block ────
CREATE TABLE IF NOT EXISTS public.routine_events (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title         text NOT NULL,
  description   text,
  category      text NOT NULL DEFAULT 'personal',
  starts_at     timestamptz NOT NULL,
  ends_at       timestamptz,
  all_day       boolean NOT NULL DEFAULT false,
  location      text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_events_category CHECK (
    category IN ('exam','deadline','school','application','personal','other')
  ),
  CONSTRAINT routine_events_span CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

-- ── Habits ───────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.routine_habits (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name            text NOT NULL,
  description     text,
  frequency       text NOT NULL DEFAULT 'daily',
  -- Meaningful only when frequency = 'custom': the specific weekdays the habit
  -- is due. Empty for 'daily' (every day) and 'weekly' (target_per_week counts).
  target_days     smallint[] NOT NULL DEFAULT '{}',
  target_per_week smallint NOT NULL DEFAULT 7,
  target_quantity numeric,
  unit            text,
  preferred_time  time,
  color           text NOT NULL DEFAULT 'slate',
  is_archived     boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_habits_frequency CHECK (frequency IN ('daily','weekly','custom')),
  CONSTRAINT routine_habits_per_week CHECK (target_per_week BETWEEN 1 AND 7),
  CONSTRAINT routine_habits_days_bounded CHECK (
    target_days <@ ARRAY[0,1,2,3,4,5,6]::smallint[]
  )
);

-- One row per habit per day it was done. The unique constraint is what makes
-- the check-off idempotent — the client upserts on it rather than reading first.
CREATE TABLE IF NOT EXISTS public.routine_habit_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  habit_id    uuid NOT NULL REFERENCES public.routine_habits(id) ON DELETE CASCADE,
  log_date    date NOT NULL,
  quantity    numeric,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_habit_logs_unique UNIQUE (habit_id, log_date)
);

-- ── Focus sessions ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.routine_focus_sessions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  mode            text NOT NULL DEFAULT 'pomodoro',
  target_type     text NOT NULL DEFAULT 'none',
  target_id       uuid,
  target_label    text,
  planned_minutes integer NOT NULL DEFAULT 25,
  actual_minutes  integer NOT NULL DEFAULT 0,
  started_at      timestamptz NOT NULL DEFAULT now(),
  ended_at        timestamptz,
  was_completed   boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_focus_mode CHECK (mode IN ('pomodoro','short_break','long_break','custom')),
  CONSTRAINT routine_focus_target CHECK (
    target_type IN ('none','task','study_block','goal','habit','subject')
  )
);

-- ── Indexes ──────────────────────────────────────────────────────────────
-- Every read is "my rows, in date order", so the owner column leads each index.
CREATE INDEX IF NOT EXISTS routine_classes_user_active_idx
  ON public.routine_classes (user_id, is_active);
CREATE INDEX IF NOT EXISTS routine_study_blocks_user_date_idx
  ON public.routine_study_blocks (user_id, scheduled_date);
CREATE INDEX IF NOT EXISTS routine_study_blocks_goal_idx
  ON public.routine_study_blocks (goal_id) WHERE goal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS routine_tasks_user_status_due_idx
  ON public.routine_tasks (user_id, status, due_at);
CREATE INDEX IF NOT EXISTS routine_tasks_goal_idx
  ON public.routine_tasks (goal_id) WHERE goal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS routine_reminders_user_when_idx
  ON public.routine_reminders (user_id, status, remind_at);
CREATE INDEX IF NOT EXISTS routine_events_user_start_idx
  ON public.routine_events (user_id, starts_at);
CREATE INDEX IF NOT EXISTS routine_habits_user_idx
  ON public.routine_habits (user_id, is_archived);
CREATE INDEX IF NOT EXISTS routine_habit_logs_user_date_idx
  ON public.routine_habit_logs (user_id, log_date);
CREATE INDEX IF NOT EXISTS routine_habit_logs_habit_date_idx
  ON public.routine_habit_logs (habit_id, log_date DESC);
CREATE INDEX IF NOT EXISTS routine_focus_user_started_idx
  ON public.routine_focus_sessions (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS routine_goals_user_status_idx
  ON public.routine_goals (user_id, status);
CREATE INDEX IF NOT EXISTS routine_goal_milestones_goal_idx
  ON public.routine_goal_milestones (goal_id, sort_order);

-- ── updated_at maintenance ───────────────────────────────────────────────
-- A dedicated trigger function rather than reusing whatever the project has,
-- so this migration is self-contained and can't be broken by a rename.
CREATE OR REPLACE FUNCTION public.routine_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'routine_classes','routine_study_blocks','routine_tasks','routine_reminders',
    'routine_events','routine_habits','routine_goals'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', t || '_touch', t);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON public.%I
         FOR EACH ROW EXECUTE FUNCTION public.routine_touch_updated_at()',
      t || '_touch', t
    );
  END LOOP;
END;
$$;

-- ── Row level security ───────────────────────────────────────────────────
-- Identical shape on all ten tables: a row is visible and writable only to the
-- user it belongs to. The WITH CHECK on INSERT/UPDATE is what stops a client
-- from writing a row under someone else's id, which a SELECT-only policy would
-- happily allow.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'routine_classes','routine_study_blocks','routine_tasks','routine_reminders',
    'routine_events','routine_habits','routine_habit_logs','routine_focus_sessions',
    'routine_goals','routine_goal_milestones'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select_own', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT USING (auth.uid() = user_id)',
      t || '_select_own', t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_insert_own', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (auth.uid() = user_id)',
      t || '_insert_own', t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_update_own', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)',
      t || '_update_own', t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_delete_own', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE USING (auth.uid() = user_id)',
      t || '_delete_own', t
    );
  END LOOP;
END;
$$;

-- ── Realtime ─────────────────────────────────────────────────────────────
-- Added to the publication so an edit on one Routine page lands on the others
-- without a refetch. REPLICA IDENTITY FULL so DELETE payloads carry enough of
-- the old row for the client to evict it from the right query cache.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'routine_classes','routine_study_blocks','routine_tasks','routine_reminders',
    'routine_events','routine_habits','routine_habit_logs','routine_focus_sessions',
    'routine_goals','routine_goal_milestones'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', t);
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION
      WHEN duplicate_object THEN NULL;   -- already published
      WHEN undefined_object THEN NULL;   -- publication absent in this environment
    END;
  END LOOP;
END;
$$;

COMMENT ON TABLE public.routine_classes IS
  'Recurring weekly timetable entries. days_of_week uses 0=Sunday to match JS Date.getDay(). Times are wall-clock (time, not timestamptz) because a weekly class is a rule, not an instant.';
COMMENT ON TABLE public.routine_study_blocks IS
  'Planned academic study sessions: what to study, when, for how long. Distinct from routine_tasks, which is general productivity.';
COMMENT ON TABLE public.routine_focus_sessions IS
  'Historical record of focus timer runs. target_type/target_id is a soft reference and target_label is denormalised so history survives deletion of the target.';
COMMENT ON TABLE public.routine_habit_logs IS
  'One row per habit per completed day. UNIQUE (habit_id, log_date) makes the check-off idempotent via upsert.';
