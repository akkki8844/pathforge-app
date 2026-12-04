-- refund_credit() has never refunded anything.
--
-- The body introduced in 20260521091735_88cb7547-…sql:15-17 was:
--
--   UPDATE public.profiles
--   SET daily_credits_used = GREATEST(0, COALESCE(daily_credits_used, 0) - 1)
--   WHERE id = v_user;
--
-- Three independent faults, any one of which is fatal:
--   * credits live in public.user_credits, not public.profiles;
--   * public.profiles is keyed by user_id -- its `id` is a separate surrogate
--     PK (20251230104815_…sql:2-4), so `WHERE id = auth.uid()` matches nothing;
--   * profiles has no daily_credits_used column, in this or any other of the
--     151 migrations. The statement cannot even parse at runtime.
--
-- It therefore raised undefined_column on every call -- and the blanket
-- `EXCEPTION WHEN OTHERS THEN RETURN false` swallowed it and reported a clean
-- `false`. That is why this went unnoticed: ten call sites across analyze-essay,
-- analyze-linkedin, analyze-report-card, college-requirements, refine-text,
-- generate-resume and linkedin-grow all believe they hand the credit back when
-- an AI call fails. None of them ever did.
--
-- The replacement is the exact inverse of consume_credits
-- (20260729120000_…sql:56-99), and has to mirror three of its behaviours:
--
--  1. Which counter. consume_credits writes credits_used_month when the plan
--     has a monthly allowance and credits_used_today otherwise. Refunding the
--     wrong counter would leave the spent credit in place and mint a new one in
--     the other bucket.
--  2. Bonus ordering. consume_credits spends bonus_credits FIRST, then the plan
--     allowance. The refund unwinds last-in-first-out: it reduces the plan usage
--     counter first, and only returns to bonus_credits once that counter is at
--     zero -- so a refund can never inflate a user's bonus balance.
--  3. The exempt paths. consume_credits returns true WITHOUT consuming for
--     admins and VC users, so refunding them would hand out real credits for
--     spend that never happened. Same guard, same order.
--
-- Signature stays no-argument on purpose. All ten call sites invoke it with no
-- arguments and src/integrations/supabase/types.ts:3164 declares `Args: never`;
-- adding an `_amount integer DEFAULT 1` would make every one of those calls an
-- ambiguous overload. Callers that spent 2 credits already call it twice
-- (generate-resume/index.ts:20-21, linkedin-grow/index.ts:32-33).
--
-- The blanket EXCEPTION handler is deliberately NOT carried over. It is what
-- hid this defect; every caller already wraps the rpc in its own try/catch and
-- treats the refund as best-effort, so a genuine failure is better surfaced
-- than reported as a successful no-op.

CREATE OR REPLACE FUNCTION public.refund_credit()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r         public.user_credits;
  v_user    uuid := auth.uid();
  allowance integer;
  used      integer;
  to_plan   integer;
BEGIN
  IF v_user IS NULL THEN
    RETURN false;
  END IF;

  -- Never consumed for these, so never refund to them.
  IF public.is_admin() OR public.is_vc_user(v_user) THEN
    RETURN true;
  END IF;

  SELECT * INTO r FROM public.user_credits WHERE user_id = v_user FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  allowance := public.monthly_credit_allowance(r.plan);

  IF allowance > 0 THEN
    used := COALESCE(r.credits_used_month, 0);
  ELSE
    used := COALESCE(r.credits_used_today, 0);
  END IF;

  -- Unwind the plan counter first; anything left over goes back to bonus.
  to_plan := LEAST(1, used);

  IF allowance > 0 THEN
    UPDATE public.user_credits
      SET credits_used_month = GREATEST(0, COALESCE(credits_used_month, 0) - to_plan),
          bonus_credits      = bonus_credits + (1 - to_plan),
          updated_at         = now()
      WHERE user_id = v_user;
  ELSE
    UPDATE public.user_credits
      SET credits_used_today = GREATEST(0, COALESCE(credits_used_today, 0) - to_plan),
          bonus_credits      = bonus_credits + (1 - to_plan),
          updated_at         = now()
      WHERE user_id = v_user;
  END IF;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.refund_credit() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.refund_credit() TO authenticated;
