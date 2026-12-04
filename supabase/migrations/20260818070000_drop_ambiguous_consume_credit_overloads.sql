-- Fixes a production bug: users with a valid, positive credit balance were being
-- rejected by two frontend flows (Placement Test, Journey proof submissions) as if
-- they had zero credits.
--
-- Investigated hypothesis, ruled out by inspecting the LIVE database directly
-- (this repo's migrations do not always match production — see the two
-- consume_credit()/consume_credits(integer) overloads referenced below, which the
-- migration history never drops but which are already absent live): a lingering
-- ambiguous zero-argument `consume_credit()` overload colliding with
-- `consume_credit(_feature_type text DEFAULT 'general')`. Dropped here anyway as
-- a defensive no-op, since nothing guarantees every environment (e.g. staging)
-- has already converged to one signature the way production has.
--
-- ACTUAL root cause, confirmed against production: `ai_usage_logs.feature_type`
-- has a CHECK constraint allow-list that does NOT include 'general' — which is
-- the literal DEFAULT value of `consume_credit(_feature_type text DEFAULT
-- 'general')`. `CreditsContext.tsx`'s `consumeCredit()` (Placement Test) and
-- `useProofSubmissions.ts` both called `consume_credit()` with zero arguments,
-- so every invocation ran `INSERT INTO ai_usage_logs (..., 'general', ...)`,
-- violated the CHECK constraint, and raised — rolling back the whole function
-- call (including the credit UPDATE that had already succeeded) and returning
-- an error to the caller. Both call sites then collapsed that error into the
-- same UI path as "insufficient credits", producing exactly the reported
-- symptom for users with a real, positive balance. Confirmed live:
-- `ai_usage_logs` has exactly one row total, and zero rows with
-- feature_type = 'general', despite that being the function's own default.
--
-- The frontend call sites are also being updated to pass an explicit, specific
-- `_feature_type` ("placement_test", "proof_submission") instead of relying on
-- the default — but the default itself must still be a value the constraint
-- accepts, since nothing stops a future caller from invoking consume_credit()
-- with no arguments again.

DROP FUNCTION IF EXISTS public.consume_credit();
DROP FUNCTION IF EXISTS public.consume_credits(integer);

-- Defensive: confirm the surviving canonical signatures keep their grants.
GRANT EXECUTE ON FUNCTION public.consume_credit(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.consume_credits(integer, text) TO authenticated;

ALTER TABLE public.ai_usage_logs DROP CONSTRAINT IF EXISTS ai_usage_logs_feature_type_check;
ALTER TABLE public.ai_usage_logs ADD CONSTRAINT ai_usage_logs_feature_type_check
  CHECK (feature_type = ANY (ARRAY[
    'advisor','essay_refiner','linkedin_analysis','support_chat','report_card',
    'activity_search','admissions','counselor_strategy','essay','find_professors',
    'journey','linkedin_grow','lor_request','lor_request_email','lor_strategy',
    'lor_strength','refine_text','requirements','resume','voice_advisor',
    -- Added by this migration: 'general' is consume_credit()'s own DEFAULT
    -- value, so the constraint must accept it or every zero-argument call
    -- fails by construction. 'placement_test' / 'proof_submission' are the
    -- specific values the two previously-broken call sites now pass.
    'general','placement_test','proof_submission'
  ]::text[]));
