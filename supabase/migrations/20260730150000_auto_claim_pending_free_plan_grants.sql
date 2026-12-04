-- Users who redeemed a plan-grant coupon (MAXYMAX, PATH365, PRO4PROS, etc.)
-- via Settings > Billing before today's fix never saw an "Activate for $0"
-- button — BillingSection.tsx discarded `plan_unlocked` from the response
-- entirely. Their unlock sat in `free_plan_grant` untouched and was never
-- applied, so they redeemed a coupon and got nothing: no Pro features, no
-- error, no indication anything was wrong.
--
-- Auto-claim every currently-pending grant now, on their behalf, giving the
-- full promised duration starting today (not backdated against the time the
-- unlock sat unclaimed due to the bug).
WITH pending AS (
  SELECT user_id, free_plan_grant, free_plan_grant_days
  FROM public.user_credits
  WHERE free_plan_grant IS NOT NULL
    AND free_plan_grant_days IS NOT NULL
)
UPDATE public.user_credits uc
SET plan = p.free_plan_grant,
    plan_expires_at = now() + (p.free_plan_grant_days || ' days')::interval,
    credits_used_month = CASE WHEN public.monthly_credit_allowance(p.free_plan_grant) > 0 THEN 0 ELSE credits_used_month END,
    month_reset_at     = CASE WHEN public.monthly_credit_allowance(p.free_plan_grant) > 0 THEN now() ELSE month_reset_at END,
    free_plan_grant = NULL,
    free_plan_grant_days = NULL,
    updated_at = now()
FROM pending p
WHERE uc.user_id = p.user_id;
