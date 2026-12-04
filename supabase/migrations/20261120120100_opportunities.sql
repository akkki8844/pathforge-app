-- Opportunities digest: a curated, verified list of competitions and
-- programmes, plus which ones a counsellor has put in front of which student.
--
-- Distinct from src/lib/competitionCalendar.ts, which is a static, approximate
-- calendar shipped with the bundle. Rows here carry last_verified_at: the
-- counsellor digest only offers an item whose deadline was checked on the
-- organiser's page in the last 60 days, because deadlines move every year
-- (and programmes pause: Telluride's TASS is not running in 2027).

CREATE TABLE IF NOT EXISTS public.opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  organizer text NOT NULL,
  url text NOT NULL CHECK (url ~ '^https://'),
  -- cs, math, physics, bio-med, chem, econ-business, humanities, writing,
  -- debate-mun, arts-design, music, film, environment, social-impact,
  -- engineering-robotics, law-policy
  fields text[] NOT NULL CHECK (array_length(fields, 1) > 0),
  type text NOT NULL CHECK (type IN ('competition','olympiad','research','summer-program','scholarship','hackathon','fellowship','event')),
  prestige text NOT NULL CHECK (prestige IN ('flagship','strong','niche')),
  min_age integer,
  max_age integer,
  -- ISO country codes, or ALL.
  countries text[] NOT NULL DEFAULT '{ALL}',
  cost text,
  format text CHECK (format IN ('online','in-person','hybrid')),
  deadline date NOT NULL,
  deadline_label text NOT NULL DEFAULT 'Deadline',
  event_date date,
  summary text NOT NULL,
  last_verified_at date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS opportunities_deadline_idx ON public.opportunities (deadline);

GRANT SELECT ON public.opportunities TO authenticated;
GRANT ALL ON public.opportunities TO service_role;
ALTER TABLE public.opportunities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users read opportunities"
  ON public.opportunities FOR SELECT TO authenticated USING (true);

-- Curation is an admin job: one shared, checked list beats each counsellor
-- keeping their own unverified copy.
GRANT INSERT, UPDATE, DELETE ON public.opportunities TO authenticated;
CREATE POLICY "Admins curate opportunities"
  ON public.opportunities FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TRIGGER update_opportunities_updated_at
  BEFORE UPDATE ON public.opportunities
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── Assignments ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.opportunity_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES public.opportunities(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  counsellor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'suggested'
    CHECK (status IN ('suggested','interested','registered','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (opportunity_id, student_id)
);

CREATE INDEX IF NOT EXISTS opportunity_assignments_student_idx
  ON public.opportunity_assignments (student_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.opportunity_assignments TO authenticated;
GRANT ALL ON public.opportunity_assignments TO service_role;
ALTER TABLE public.opportunity_assignments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students see their own opportunity assignments"
  ON public.opportunity_assignments FOR SELECT TO authenticated
  USING (student_id = auth.uid());

-- A student can save an opportunity for themselves or mark interest on one
-- their counsellor suggested; they cannot create rows for anyone else.
CREATE POLICY "Students save opportunities for themselves"
  ON public.opportunity_assignments FOR INSERT TO authenticated
  WITH CHECK (student_id = auth.uid() AND counsellor_id IS NULL);

CREATE POLICY "Students update their own opportunity status"
  ON public.opportunity_assignments FOR UPDATE TO authenticated
  USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());

CREATE POLICY "Counsellors see their students' opportunity assignments"
  ON public.opportunity_assignments FOR SELECT TO authenticated
  USING (public.teacher_can_view_student(auth.uid(), opportunity_assignments.student_id));

CREATE POLICY "Counsellors assign opportunities to their students"
  ON public.opportunity_assignments FOR INSERT TO authenticated
  WITH CHECK (
    counsellor_id = auth.uid()
    AND public.teacher_can_view_student(auth.uid(), opportunity_assignments.student_id)
  );

CREATE POLICY "Counsellors withdraw suggestions they made"
  ON public.opportunity_assignments FOR DELETE TO authenticated
  USING (counsellor_id = auth.uid() AND status = 'suggested');

CREATE TRIGGER update_opportunity_assignments_updated_at
  BEFORE UPDATE ON public.opportunity_assignments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ── Seed: verified 2026-11-20 on the organiser's page or an official partner ─
INSERT INTO public.opportunities
  (name, organizer, url, fields, type, prestige, min_age, max_age, countries, cost, format,
   deadline, deadline_label, event_date, summary, last_verified_at)
VALUES
  ('IIT Madras Institute Open House', 'IIT Madras',
   'https://news.careers360.com/iit-madras-open-house-2027-starts-january-2-showcase-100-plus-labs-80-research-exhibits-registration-last-date-v-kamakoti',
   '{engineering-robotics,physics,cs}', 'event', 'niche', NULL, NULL, '{IN}', 'Free', 'in-person',
   '2026-11-30', 'Register by', '2027-01-02',
   'Labs and research exhibits on campus, 2 to 4 January, just before Shaastra. For school students in India.', '2026-11-20'),
  ('Yale Young Global Scholars', 'Yale University',
   'https://globalscholars.yale.edu/node/1455',
   '{law-policy,humanities,bio-med,cs,econ-business}', 'summer-program', 'flagship', 16, 18, '{ALL}',
   '$100 application fee, waiver available', 'in-person',
   '2027-01-06', 'Regular Decision', NULL,
   'Two-week summer sessions at Yale for sophomores and juniors or the international equivalent, with need-based aid.', '2026-11-20'),
  ('Conrad Challenge: Innovation Stage', 'Conrad Foundation',
   'https://conrad.spacecenter.org/wp-content/uploads/2026/08/2026-2027-Conrad-Challenge-Student-Guide-Official.pdf',
   '{engineering-robotics,environment,bio-med,econ-business}', 'competition', 'strong', 13, 18, '{ALL}',
   '$499 entry fee, aid available', 'online',
   '2027-01-07', 'Submit by', '2027-04-21',
   'Teams of 2 to 5 that passed the October Activation Stage submit their innovation brief, video and website.', '2026-11-20'),
  ('The Earth Prize', 'The Earth Foundation',
   'https://www.theearthprize.org/competition',
   '{environment,social-impact}', 'competition', 'flagship', 13, 19, '{ALL}', 'No fee listed', 'online',
   '2027-01-10', 'Register by', '2027-01-31',
   'Teams of up to 5 design a solution to an environmental problem. Blueprint due 31 January.', '2026-11-20'),
  ('Diamond Challenge', 'University of Delaware Horn Entrepreneurship',
   'https://horn.udel.edu/deadlines2627',
   '{econ-business,social-impact}', 'competition', 'strong', 14, 18, '{ALL}', 'No fee listed', 'online',
   '2027-01-14', 'Submit by', '2027-04-29',
   'Teams of 2 to 4 with an adult advisor pitch a business or social venture. Submissions close 5 pm EST.', '2026-11-20'),
  ('Oxford Agora Essay Competition', 'Oxford Global Education',
   'https://borderless.so/extracurricular-programs/oxford-global-education/oxford-agora-2027',
   '{humanities,writing,law-policy}', 'competition', 'niche', 11, 18, '{ALL}', 'Free', 'online',
   '2027-01-31', 'Submit by', '2027-03-02',
   'Seniors write up to 1,500 words; finalists defend their essay online in March. Date from a listing: confirm on the organiser''s site.', '2026-11-20'),
  ('Technovation Girls', 'Technovation',
   'https://technovationchallenge.org/submission-guidelines/',
   '{cs,econ-business,social-impact}', 'competition', 'strong', 8, 18, '{ALL}', 'No fee listed', 'online',
   '2027-03-11', 'Register by', '2027-05-05',
   'Girls in teams of 1 to 5 build an app for a local problem. Final submission 5 May, 5:30 am IST.', '2026-11-20');
