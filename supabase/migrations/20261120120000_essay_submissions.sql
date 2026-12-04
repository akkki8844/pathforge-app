-- essay_submissions: the counsellor essay queue.
--
-- The counsellor workspace (Today, /teacher/essays, the Copilot) has queried
-- this table since it was built, but no migration ever created it, so every
-- request returned 404 and the queue read as "nothing waiting". Columns match
-- EssaySubmissionRow in src/integrations/supabase/counsellor.ts; access
-- mirrors student_applications.

CREATE TABLE IF NOT EXISTS public.essay_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  content text NOT NULL CHECK (char_length(content) BETWEEN 50 AND 30000),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'reviewed', 'flagged', 'revision_requested')),
  ai_score integer CHECK (ai_score BETWEEN 0 AND 100),
  grammar_score integer CHECK (grammar_score BETWEEN 0 AND 100),
  readability_score integer CHECK (readability_score BETWEEN 0 AND 100),
  counselor_comments text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS essay_submissions_student_status_idx
  ON public.essay_submissions (student_id, status, created_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.essay_submissions TO authenticated;
GRANT ALL ON public.essay_submissions TO service_role;

ALTER TABLE public.essay_submissions ENABLE ROW LEVEL SECURITY;

-- Students read and withdraw their own drafts, and submit new ones as pending.
-- They cannot mark their own essay reviewed or write the counsellor's comment.
CREATE POLICY "Students read their own essay submissions"
  ON public.essay_submissions FOR SELECT TO authenticated
  USING (student_id = auth.uid());

CREATE POLICY "Students submit essays as pending"
  ON public.essay_submissions FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() AND status = 'pending' AND counselor_comments IS NULL);

CREATE POLICY "Students withdraw their own essay submissions"
  ON public.essay_submissions FOR DELETE TO authenticated
  USING (student_id = auth.uid());

CREATE POLICY "Counsellors read their students' essays"
  ON public.essay_submissions FOR SELECT TO authenticated
  USING (public.teacher_can_view_student(auth.uid(), essay_submissions.student_id));

CREATE POLICY "Counsellors review their students' essays"
  ON public.essay_submissions FOR UPDATE TO authenticated
  USING (public.teacher_can_view_student(auth.uid(), essay_submissions.student_id))
  WITH CHECK (public.teacher_can_view_student(auth.uid(), essay_submissions.student_id));

CREATE POLICY "Admins view all essay submissions"
  ON public.essay_submissions FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE TRIGGER update_essay_submissions_updated_at
  BEFORE UPDATE ON public.essay_submissions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
