CREATE TABLE public.student_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  college_name text NOT NULL,
  country text,
  application_round text CHECK (application_round IN ('early_decision', 'early_action', 'early_decision_2', 'regular', 'rolling')),
  deadline timestamptz,
  status text NOT NULL DEFAULT 'researching' CHECK (status IN ('researching', 'planning', 'drafting', 'submitted', 'admitted', 'rejected', 'waitlisted')),
  decision text CHECK (decision IN ('admitted', 'rejected', 'waitlisted')),
  progress integer CHECK (progress BETWEEN 0 AND 100),
  missing_documents text[],
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX student_applications_student_deadline_idx
  ON public.student_applications (student_id, deadline);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_applications TO authenticated;
GRANT ALL ON public.student_applications TO service_role;

ALTER TABLE public.student_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students manage their own applications"
  ON public.student_applications
  FOR ALL
  TO authenticated
  USING (student_id = auth.uid())
  WITH CHECK (student_id = auth.uid());

CREATE POLICY "Counsellors read their students' applications"
  ON public.student_applications
  FOR SELECT
  TO authenticated
  USING (teacher_can_view_student(auth.uid(), student_applications.student_id));

CREATE POLICY "Counsellors update their students' applications"
  ON public.student_applications
  FOR UPDATE
  TO authenticated
  USING (teacher_can_view_student(auth.uid(), student_applications.student_id))
  WITH CHECK (teacher_can_view_student(auth.uid(), student_applications.student_id));

CREATE POLICY "Admins view all applications"
  ON public.student_applications
  FOR SELECT
  TO authenticated
  USING (is_admin());

CREATE TRIGGER update_student_applications_updated_at
  BEFORE UPDATE ON public.student_applications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();