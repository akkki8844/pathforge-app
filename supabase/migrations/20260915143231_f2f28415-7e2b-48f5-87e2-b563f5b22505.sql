-- Live activity discovery.

CREATE TABLE IF NOT EXISTS public.discovered_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint text NOT NULL,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'Competition',
  type text NOT NULL DEFAULT 'Competition',
  cost text NOT NULL DEFAULT 'Free',
  difficulty text NOT NULL DEFAULT 'Intermediate',
  grade_suitability text,
  description text NOT NULL DEFAULT '',
  detailed_description text,
  why_relevant text,
  relevant_majors text[] NOT NULL DEFAULT '{}',
  countries text[] NOT NULL DEFAULT '{}',
  learn_more_url text NOT NULL,
  apply_url text,
  deadline date,
  source_url text,
  search_field text,
  search_country text,
  discovered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT discovered_activities_type_check
    CHECK (type IN ('Competition','Project','Research','Leadership','Service')),
  CONSTRAINT discovered_activities_cost_check
    CHECK (cost IN ('Free','Paid','Scholarships Available')),
  CONSTRAINT discovered_activities_difficulty_check
    CHECK (difficulty IN ('Beginner','Intermediate','Advanced'))
);

CREATE UNIQUE INDEX IF NOT EXISTS discovered_activities_fingerprint_idx
  ON public.discovered_activities (fingerprint);

CREATE INDEX IF NOT EXISTS discovered_activities_search_idx
  ON public.discovered_activities (search_field, search_country, updated_at DESC);

CREATE INDEX IF NOT EXISTS discovered_activities_deadline_idx
  ON public.discovered_activities (deadline)
  WHERE deadline IS NOT NULL;

DROP TRIGGER IF EXISTS set_discovered_activities_updated_at ON public.discovered_activities;
CREATE TRIGGER set_discovered_activities_updated_at
  BEFORE UPDATE ON public.discovered_activities
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Data API access. Reads only for signed-in users; writes go through the
-- service role in the refresh-activities edge function.
GRANT SELECT ON public.discovered_activities TO authenticated;
GRANT ALL ON public.discovered_activities TO service_role;

ALTER TABLE public.discovered_activities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Signed-in users read discovered activities" ON public.discovered_activities;
CREATE POLICY "Signed-in users read discovered activities"
  ON public.discovered_activities
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins manage discovered activities" ON public.discovered_activities;
CREATE POLICY "Admins manage discovered activities"
  ON public.discovered_activities
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());