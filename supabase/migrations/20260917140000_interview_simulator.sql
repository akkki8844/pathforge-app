-- Interview Simulator.
--
-- An AI mock interview grounded in the student's own application — their real
-- essays, their real activities list — and shaped to the format the target
-- school actually uses (alumni chat, admissions officer, subject panel, or
-- none at all).
--
-- Three tables, and the split between them is deliberate:
--
--   interview_sessions  one sitting. Carries the school, the format, the
--                       interviewer, and a frozen snapshot of the application
--                       the interviewer was allowed to see.
--   interview_turns     the transcript, append-only, one row per utterance.
--   interview_reports   the graded feedback, written by the service role only.
--
-- The grounding snapshot lives on the session rather than being re-read at
-- report time because a report generated a week later must grade the
-- conversation that actually happened, against the essays that existed when it
-- happened — not against whatever the student has rewritten since.

/* ─────────────────────────────────────────────────────────────── sessions ── */

CREATE TABLE public.interview_sessions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL DEFAULT auth.uid(),
  -- Free text rather than a FK: the school list is a TypeScript table
  -- (src/lib/interview/schools.ts) and target schools arrive from onboarding as
  -- whatever the student typed. Storing the resolved id AND the display name
  -- means the report still says the name they recognise even if the row is
  -- later renamed or removed.
  school_id TEXT NOT NULL,
  school_name TEXT NOT NULL,
  format TEXT NOT NULL,
  interviewer_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'lobby',
  grounding JSONB,
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  duration_seconds INTEGER,
  turn_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT interview_session_format_check
    CHECK (format IN ('alumni', 'admissions', 'panel', 'student', 'video', 'none')),
  CONSTRAINT interview_session_status_check
    CHECK (status IN ('lobby', 'live', 'ended', 'abandoned')),
  CONSTRAINT interview_session_duration_check
    CHECK (duration_seconds IS NULL OR duration_seconds >= 0)
);

CREATE INDEX idx_interview_sessions_user
  ON public.interview_sessions(user_id, created_at DESC);

ALTER TABLE public.interview_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own interview sessions"
  ON public.interview_sessions FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users create own interview sessions"
  ON public.interview_sessions FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own interview sessions"
  ON public.interview_sessions FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users delete own interview sessions"
  ON public.interview_sessions FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Service role full access interview sessions"
  ON public.interview_sessions FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE TRIGGER trg_interview_sessions_updated
  BEFORE UPDATE ON public.interview_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

/* ────────────────────────────────────────────────────────────────── turns ── */

CREATE TABLE public.interview_turns (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL DEFAULT auth.uid(),
  idx INTEGER NOT NULL,
  speaker TEXT NOT NULL,
  text TEXT NOT NULL,
  -- What the interviewer was doing with this line. The room reads it to decide
  -- how the person on screen behaves (a reaction gets a nod, a probe gets a
  -- lean-in), and the report reads it to say "they moved on without following
  -- up" rather than just counting questions. Null on student turns.
  intent TEXT,
  -- Which essay or activity the interviewer pulled this from. This is what
  -- makes the follow-ups provably grounded rather than merely plausible.
  source_ref TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT interview_turn_speaker_check CHECK (speaker IN ('interviewer', 'student')),
  CONSTRAINT interview_turn_intent_check
    CHECK (intent IS NULL OR intent IN
      ('open', 'question', 'followup', 'probe', 'reaction', 'transition', 'closing')),
  CONSTRAINT interview_turn_unique_idx UNIQUE (session_id, idx)
);

CREATE INDEX idx_interview_turns_session
  ON public.interview_turns(session_id, idx);

ALTER TABLE public.interview_turns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own interview turns"
  ON public.interview_turns FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users create own interview turns"
  ON public.interview_turns FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users delete own interview turns"
  ON public.interview_turns FOR DELETE
  USING (auth.uid() = user_id);

-- Deliberately no UPDATE policy. A transcript that can be edited after the
-- fact is not a transcript, and the report is graded against these rows.
CREATE POLICY "Service role full access interview turns"
  ON public.interview_turns FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

/* ──────────────────────────────────────────────────────────────── reports ── */

CREATE TABLE public.interview_reports (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL UNIQUE
    REFERENCES public.interview_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  status TEXT NOT NULL DEFAULT 'generating',
  -- All six on 0-100, the same scale as journey_scores.overall_score and
  -- level_evaluations.score, so a student never has to convert between two
  -- Pathforge numbers that mean the same thing.
  overall_score INTEGER,
  clarity INTEGER,
  authenticity INTEGER,
  specificity INTEGER,
  confidence INTEGER,
  -- Does what they said out loud match what the application already claims?
  -- The thing real interviewers notice and nobody practises for.
  consistency INTEGER,
  headline TEXT,
  summary TEXT,
  strengths JSONB NOT NULL DEFAULT '[]'::jsonb,
  improvements JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- [{ quote, verdict, note }] — the student's own words, never paraphrased.
  moments JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- [{ topic, written, spoken, severity, note }]
  consistency_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  next_actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  model TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT interview_report_status_check
    CHECK (status IN ('generating', 'ready', 'failed')),
  CONSTRAINT interview_report_scores_check CHECK (
    (overall_score  IS NULL OR overall_score  BETWEEN 0 AND 100) AND
    (clarity        IS NULL OR clarity        BETWEEN 0 AND 100) AND
    (authenticity   IS NULL OR authenticity   BETWEEN 0 AND 100) AND
    (specificity    IS NULL OR specificity    BETWEEN 0 AND 100) AND
    (confidence     IS NULL OR confidence     BETWEEN 0 AND 100) AND
    (consistency    IS NULL OR consistency    BETWEEN 0 AND 100)
  )
);

CREATE INDEX idx_interview_reports_user
  ON public.interview_reports(user_id, created_at DESC);

ALTER TABLE public.interview_reports ENABLE ROW LEVEL SECURITY;

-- Read-only for students, exactly like level_evaluations: the report is written
-- solely by the `interview-report` edge function under the service role, so a
-- student cannot hand themselves a 100 by POSTing straight at PostgREST.
CREATE POLICY "Users view own interview reports"
  ON public.interview_reports FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "Users delete own interview reports"
  ON public.interview_reports FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "Service role full access interview reports"
  ON public.interview_reports FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

CREATE TRIGGER trg_interview_reports_updated
  BEFORE UPDATE ON public.interview_reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Realtime, so the report page flips from "writing it up" to the finished
-- report on its own rather than making the student refresh. Same reasoning as
-- level_evaluations.
ALTER PUBLICATION supabase_realtime ADD TABLE public.interview_reports;

/* ─────────────────────────────────────────────── interviewer portraits ── */

-- Public, because these are eight fictional faces shown on a page any signed-in
-- student can reach — there is nothing here to authorise and signing every URL
-- would mean a round trip before the interviewer's face could load, on the one
-- screen where a blank frame is most damaging.
--
-- Writes are service-role only: the `interview-portraits` edge function
-- generates each frame through the AI gateway and uploads it. Nothing in the
-- browser can put an image in this bucket.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('interviewer-portraits', 'interviewer-portraits', true, 5242880,
        ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = true;

CREATE POLICY "Interviewer portraits are public"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'interviewer-portraits');

CREATE POLICY "Service role writes interviewer portraits"
  ON storage.objects FOR ALL
  USING (bucket_id = 'interviewer-portraits' AND auth.role() = 'service_role')
  WITH CHECK (bucket_id = 'interviewer-portraits' AND auth.role() = 'service_role');
