-- The LinkedIn profile analysis was billed, rendered once, and then discarded.
--
-- `analyze-linkedin` charges 2 credits (consume_credits with amount => 2,
-- _feature_type 'linkedin_analysis'), calls the model, and returns the result
-- to the browser and nowhere else. `linkedin_imports` had no column to put it
-- in, so the analysis lived only in React state: navigating away or reloading
-- the page destroyed it, and the only route back to the exact same answer was
-- to pay another 2 credits for it. That is a billing-integrity bug, not a
-- cosmetic one.
--
-- This mirrors, deliberately, the pair of columns the same table already uses
-- for the Grow plan -- `grow_plan jsonb` + `grow_plan_updated_at timestamptz`,
-- which supabase/functions/linkedin-grow/index.ts writes server-side straight
-- after it spends its own 2 credits. Same table, same ownership rules, same
-- shape, so there is nothing new to reason about.
--
-- Additive only, on purpose:
--   * no existing column, type, default, constraint or index is touched;
--   * both columns are nullable with no default, so every existing row stays
--     valid and simply reads back NULL, meaning "never analysed";
--   * no RLS change. `linkedin_imports` already carries four row-level
--     policies -- SELECT / INSERT / UPDATE / DELETE, each `auth.uid() =
--     user_id` -- and Postgres RLS is evaluated per row, not per column, so
--     the existing "Users update own linkedin import" policy already
--     authorises the owner (and the edge function acting with the owner's JWT)
--     to write these two columns. Adding a policy here would be redundant and
--     could only widen access, so none is added.

ALTER TABLE public.linkedin_imports
  ADD COLUMN IF NOT EXISTS analysis JSONB,
  ADD COLUMN IF NOT EXISTS analyzed_at TIMESTAMPTZ;

COMMENT ON COLUMN public.linkedin_imports.analysis IS
  'Last profile analysis returned by the analyze-linkedin edge function (costs 2 credits). Persisted server-side, in the same request that spends the credits, so revisiting the page renders the already-paid-for result instead of billing again.';

COMMENT ON COLUMN public.linkedin_imports.analyzed_at IS
  'When public.linkedin_imports.analysis was last written. NULL means the profile has never been analysed.';
