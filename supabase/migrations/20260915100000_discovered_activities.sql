-- Live activity discovery.
--
-- WHY THIS TABLE EXISTS
--
-- src/lib/activities.ts is a 7,670-line static array compiled into the client
-- bundle. The "Refresh" button on the activities page could never surface a new
-- competition, because there was no source to refresh from — it only busted the
-- memos so clock-dependent fields (deadline windows, days-left) recomputed. The
-- button was not broken; the feature behind it did not exist.
--
-- This is that source. `refresh-activities` searches the open web, extracts
-- structured competitions, and upserts them here. The static array stays as the
-- floor: if discovery returns nothing, or Firecrawl is unconfigured, the page
-- still shows the curated set rather than going empty.
--
-- Rows are shared across all users on purpose. A competition discovered for one
-- student studying Physics is the same competition for the next one, and
-- per-user copies would multiply the row count by the user count for no gain.
-- Nothing here is personal data.

CREATE TABLE IF NOT EXISTS public.discovered_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Stable identity for the same competition seen twice. Derived from the
  -- normalised name plus host, so a re-run updates rather than duplicates.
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
  -- ISO date. Nullable because plenty of competitions publish a window rather
  -- than a date, and inventing one would put a false deadline in front of a
  -- student.
  deadline date,

  -- Where this came from, so a claim can be traced rather than trusted.
  source_url text,

  -- Which search produced it. Lets the page serve a cached answer for a repeat
  -- query instead of paying for the same crawl twice.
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

-- The page's actual query shape: "what did we find for this field/country,
-- most recently".
CREATE INDEX IF NOT EXISTS discovered_activities_search_idx
  ON public.discovered_activities (search_field, search_country, updated_at DESC);

CREATE INDEX IF NOT EXISTS discovered_activities_deadline_idx
  ON public.discovered_activities (deadline)
  WHERE deadline IS NOT NULL;

-- Reuse the existing shared trigger rather than defining another one.
DROP TRIGGER IF EXISTS set_discovered_activities_updated_at ON public.discovered_activities;
CREATE TRIGGER set_discovered_activities_updated_at
  BEFORE UPDATE ON public.discovered_activities
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.discovered_activities ENABLE ROW LEVEL SECURITY;

-- Readable by anyone signed in: this is a public catalogue of public
-- competitions, and gating it per-user would mean every student re-crawling
-- what the last one already found.
DROP POLICY IF EXISTS "Signed-in users read discovered activities" ON public.discovered_activities;
CREATE POLICY "Signed-in users read discovered activities"
  ON public.discovered_activities
  FOR SELECT
  TO authenticated
  USING (true);

-- No INSERT, UPDATE or DELETE policy at all, deliberately. Writes happen only
-- through the `refresh-activities` edge function under the service role, which
-- bypasses RLS. Without a policy, a client cannot write here even by guessing
-- the table name — the same shape used for ai_usage_logs and bug_reports.

-- Admins manage the catalogue (prune bad rows, correct a deadline).
DROP POLICY IF EXISTS "Admins manage discovered activities" ON public.discovered_activities;
CREATE POLICY "Admins manage discovered activities"
  ON public.discovered_activities
  FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());
