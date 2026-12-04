-- Onboarding: record the subjects a student actually takes, and the specific
-- programme they take them under.
--
-- The survey has only ever asked for `curriculum` — one free-text line like
-- "IB" or "CBSE" typed by the student. That is enough to render a profile
-- summary and nothing else: it can't tell an IB Diploma candidate from an MYP
-- one, and it says nothing about which subjects the student sits or at what
-- level, which is exactly what course-fit and university-eligibility reasoning
-- needs (an "Extended" Mathematics is a different applicant from a "Core" one).
--
--   * `subjects` is a jsonb array of {name, level?} objects rather than two
--     parallel text[] columns, because level belongs TO a subject — keeping
--     them in separate arrays makes correctness depend on index alignment that
--     nothing enforces. `level` is optional: plenty of curricula don't tier
--     their subjects, and forcing a placeholder there would invent data.
--     Defaults to '[]' so a row that predates the new step reads as "no
--     subjects recorded" rather than NULL, and client code can map over it
--     without a null guard.
--   * `curriculum_programme` is added ALONGSIDE the legacy `curriculum`, not
--     in place of it. `curriculum` is NOT NULL and is read by several existing
--     views and admin queries, so it keeps working untouched for every row
--     written before this step existed; the new column is nullable and stays
--     NULL for those rows.
--
-- No policy work here on purpose: `public.onboarding_data` already has RLS
-- enabled with self-scoped SELECT/INSERT/UPDATE policies (see the original
-- 20251230104815 migration). Policies apply to the row, not the column, so
-- these columns inherit that protection — re-declaring anything would only
-- risk drift.

ALTER TABLE public.onboarding_data
  ADD COLUMN IF NOT EXISTS subjects             jsonb DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS curriculum_programme text;

COMMENT ON COLUMN public.onboarding_data.subjects IS
  'Subjects chosen during onboarding, as a jsonb array of objects: [{"name": "Mathematics", "level": "Extended"}]. `name` is required, `level` is optional and curriculum-specific. Empty array means none recorded.';
COMMENT ON COLUMN public.onboarding_data.curriculum_programme IS
  'The specific programme the student is enrolled in, e.g. "IB-MYP" or "CBSE-10". NULL on rows written before the subject-selection step; the legacy free-text `curriculum` column remains the fallback.';
