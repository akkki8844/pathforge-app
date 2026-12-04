-- Enterprise had no monthly credit allowance.
--
-- `monthly_credit_allowance()` returns 0 for any plan it does not recognise,
-- and 0 is not "no credits" — it is the sentinel that tells get_credits() and
-- consume_credits() to fall back to the DAILY bucket. Enterprise fell through
-- to that ELSE branch, so an enterprise account was metered against
-- `ai_plan_limits.max_daily_credits`, which is still 5 for that plan. A paying
-- institution was getting five credits a day.
--
-- The number is not invented here, it is the one the rest of the system
-- already commits to:
--   * src/lib/plans.ts maps 'enterprise' onto the `max` tier — "custom/highest
--     -tier plan, at least Max-level access".
--   * The pricing page sells Enterprise as "Everything in Max" plus a custom
--     credit pool.
--   * admin_set_user_plan() already treats enterprise as max-or-better: same
--     100 daily fallback as max, and a larger default bonus grant.
-- Max is 750 credits per month, so enterprise is 750 — the floor, not the
-- ceiling. The "custom credit pool" an institution negotiates is delivered on
-- top of this as `bonus_credits`, which consume_credits() spends first.
--
-- Everything else about the function is unchanged: same signature, same
-- LANGUAGE sql / IMMUTABLE / search_path, same values for every other plan.

CREATE OR REPLACE FUNCTION public.monthly_credit_allowance(_plan TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE lower(COALESCE(_plan, 'free'))
    WHEN 'pro'    THEN 250
    WHEN 'starter' THEN 250
    WHEN 'growth' THEN 250
    WHEN 'power'  THEN 250
    WHEN 'max'    THEN 750
    -- At least Max. Anything an institution buys beyond this arrives as
    -- bonus_credits rather than by editing this branch.
    WHEN 'enterprise' THEN 750
    -- 0 means "no monthly bucket, use the daily limit" — free, and anything
    -- unrecognised.
    ELSE 0
  END;
$function$;

-- CREATE OR REPLACE resets the function's ACL to the default (EXECUTE to
-- PUBLIC and nothing else recorded). The pre-change ACL was
--   {=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,
--    service_role=X/postgres,sandbox_exec_aupymiiwhfnaoduvxyzt=X/postgres}
-- so it is re-applied verbatim below, in the same order, to leave privileges
-- exactly as they were. There were no REVOKEs to restore.
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO postgres;
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO service_role;

-- The sandbox role is environment-specific; guarded so this migration still
-- applies cleanly anywhere it does not exist.
DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sandbox_exec_aupymiiwhfnaoduvxyzt') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO sandbox_exec_aupymiiwhfnaoduvxyzt';
  END IF;
END
$do$;
