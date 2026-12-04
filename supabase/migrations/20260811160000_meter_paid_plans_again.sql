-- ============================================================================
-- Paid plans are metered again.
-- ============================================================================
--
-- 20260810150000_paid_plans_unmetered.sql (and its re-application in
-- 20260810154430_...sql) made every paid plan exempt from both the credit
-- meter and the advisor's monthly token pool. That was a deliberate product
-- decision at the time; it is no longer wanted. Every plan should have a real,
-- enforced cap again — free on its daily/monthly bucket, Pro and Max on the
-- monthly figures they were always sold at.
--
-- `plan_is_unlimited()` is the single switch every metered function branches
-- on (`consume_credits`, `get_credits`, `refund_credit`, `advisor_tokens_status`,
-- `advisor_tokens_begin`, `advisor_tokens_record`). Each of those already has
-- its full metered code path sitting right behind that branch — it was never
-- deleted, only skipped — so turning the switch off is enough to restore
-- metering everywhere at once, using the allowances already defined in
-- `monthly_credit_allowance()` (250 Pro / 750 Max credits a month) and
-- `advisor_token_allowance()` (100,000 Pro / 250,000 Max tokens a month).
--
-- `normalize_plan()` and the suffix-tolerant plan matching it enabled (reading
-- `pro_monthly`/`max_annual` as `pro`/`max` instead of falling through to
-- free) are correctness fixes unrelated to metering policy and are NOT
-- reverted here — undoing them would put every paying subscriber back on the
-- free daily bucket, which was the original bug.
--
-- Admins and VC/demo accounts are untouched: every function above checks
-- `is_admin() OR is_vc_user()` before it ever looks at `plan_is_unlimited()`.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.plan_is_unlimited(_plan TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT false;
$$;

GRANT EXECUTE ON FUNCTION public.plan_is_unlimited(TEXT) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.plan_is_unlimited(TEXT) TO anon, authenticated, service_role;
