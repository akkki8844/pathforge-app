-- +5 gems the first time a proof submission is approved.
--
-- Gems live in journey_scores.diamonds (verified against the live database —
-- the column is still named `diamonds` for back-compat; see the COMMENT added
-- in 20260727120000_journey_gems_and_monthly_hearts.sql).
--
-- WHY A TRIGGER RATHER THAN A CALL IN THE EDGE FUNCTION
--
-- There are two ways a submission reaches 'approved':
--   1. `verify-proof` decides so, writing with the service role.
--   2. An admin approves a `needs_review` row from AdminProofReview, which is
--      a plain client-side UPDATE under the "Admins update proof submissions"
--      policy.
-- Only (1) passes through edge-function code. Putting the award in the edge
-- function would silently skip every admin approval, and adding a second call
-- site in the admin UI would mean two independent implementations of the same
-- "exactly once" rule. A BEFORE UPDATE trigger on the table sits underneath
-- both paths — and underneath a third one nobody has written yet, including a
-- fix applied by hand in the SQL console.
--
-- IDEMPOTENCY
--
-- `gems_awarded_at` is the marker, and it is set by the same trigger, in the
-- same row, in the same statement that credits the gems. The award fires only
-- when it is still NULL, so:
--   * re-running verification on an approved row awards nothing;
--   * approved -> rejected -> approved awards nothing the second time;
--   * two concurrent UPDATEs cannot both award. Postgres locks the old tuple
--     before firing BEFORE ROW triggers, and under READ COMMITTED the loser
--     re-reads the winner's committed version, so it sees the stamp.
-- There is no window in which the gems are credited but the marker is not:
-- both happen inside one statement, and the statement is atomic.

ALTER TABLE public.proof_submissions
  ADD COLUMN IF NOT EXISTS gems_awarded_at TIMESTAMPTZ;

COMMENT ON COLUMN public.proof_submissions.gems_awarded_at IS
  'When the +5 gem award for this submission was credited. NULL = never awarded. Set by trg_proof_award_gems; the guard that makes the award exactly-once.';

-- ---------------------------------------------------------------------------
-- journey_scores has FORCE ROW LEVEL SECURITY, so the owner is not exempt and
-- a SECURITY DEFINER function cannot count on bypassing it. Its existing
-- policies are all `auth.uid() = user_id`, which is exactly wrong here: the
-- admin approving a proof is not the student being paid.
--
-- This policy is scoped `TO postgres` — it applies only when the current role
-- is the migration owner, which is the case inside a SECURITY DEFINER function
-- owned by postgres and at no other time. `authenticated`, `anon` and
-- `service_role` are not members of postgres, so none of them gain anything
-- from it.
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "System may credit journey rewards" ON public.journey_scores;
CREATE POLICY "System may credit journey rewards"
  ON public.journey_scores FOR UPDATE
  TO postgres
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "System may open a journey row" ON public.journey_scores;
CREATE POLICY "System may open a journey row"
  ON public.journey_scores FOR INSERT
  TO postgres
  WITH CHECK (true);

-- ---------------------------------------------------------------------------
-- The award itself.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.award_gems_on_proof_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  -- One place to change the reward. Referenced by the edge function's response
  -- and by the client's "+5" moment, both of which read the marker rather than
  -- re-deriving the amount.
  award CONSTANT INTEGER := 5;
BEGIN
  -- Not an approval.
  IF NEW.status IS DISTINCT FROM 'approved' THEN
    RETURN NEW;
  END IF;

  -- Already paid, on this transition or any earlier one.
  IF NEW.gems_awarded_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Already approved before this statement — nothing changed hands.
  IF TG_OP = 'UPDATE' AND OLD.status = 'approved' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.journey_scores (user_id, diamonds)
  VALUES (NEW.user_id, award)
  ON CONFLICT (user_id) DO UPDATE
    SET diamonds   = COALESCE(journey_scores.diamonds, 0) + award,
        updated_at = now();

  NEW.gems_awarded_at := now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.award_gems_on_proof_approval() IS
  'Credits +5 journey_scores.diamonds the first time a proof_submissions row reaches status = approved, from any path. Guarded on proof_submissions.gems_awarded_at, which it sets in the same statement.';

DROP TRIGGER IF EXISTS trg_proof_award_gems ON public.proof_submissions;
CREATE TRIGGER trg_proof_award_gems
  BEFORE INSERT OR UPDATE OF status ON public.proof_submissions
  FOR EACH ROW EXECUTE FUNCTION public.award_gems_on_proof_approval();

-- ---------------------------------------------------------------------------
-- Backfill: submissions already approved before this migration.
--
-- Stamped, not paid. Every one of these was approved under the old rules where
-- no gems were on offer, and retro-crediting them would hand a long-standing
-- account a few hundred gems overnight for work the leaderboard has already
-- accounted for. Stamping them is what guarantees they are never picked up
-- later by a re-verification or an admin re-approval.
-- ---------------------------------------------------------------------------
UPDATE public.proof_submissions
   SET gems_awarded_at = COALESCE(reviewed_at, updated_at, created_at)
 WHERE status = 'approved'
   AND gems_awarded_at IS NULL;
