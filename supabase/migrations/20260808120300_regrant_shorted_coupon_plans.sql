-- One-off repair for accounts that the old `redeem_coupon` shorted.
--
-- Under the previous function, every plan-grant coupon overwrote
-- `free_plan_grant` unconditionally, so redeeming a lower tier after a higher
-- one downgraded the user. Confirmed live: two accounts redeemed MAXYMAX
-- (max, 365d) and then PATH365 (pro, 365d) and are sitting on `pro`; a third
-- redeemed PRO4PROS + PATH365 + MAXYMAX and is sitting on `free` with a valid
-- 2027 `plan_expires_at`, i.e. entitled to something and receiving nothing.
--
-- This derives, per user, the highest-ranked plan they have EVER redeemed a
-- coupon for, and raises them to it. It is deliberately set-based and matched
-- through `coupon_redemptions` -> `coupons`, so no user id is hard-coded and
-- anyone else caught by the same bug is repaired at the same time.
--
-- Safety properties:
--   * Only ever raises a plan. `plan` is left untouched when the derived tier
--     is not strictly better than the current one.
--   * Only ever extends an expiry. `GREATEST` against the existing value.
--   * Idempotent. On a second run nothing satisfies the WHERE clause, because
--     the plan is already at least the derived rank and the expiry is already
--     at least the derived expiry.
--   * Depends on public.plan_rank(), created in 20260808120100.

WITH redeemed AS (
  SELECT
    cr.user_id,
    lower(btrim(c.plan_grant)) AS plan_grant,
    public.plan_rank(c.plan_grant) AS rnk,
    cr.redeemed_at + (c.plan_grant_duration_days || ' days')::interval AS expiry
  FROM public.coupon_redemptions cr
  JOIN public.coupons c ON upper(c.code) = upper(cr.code)
  WHERE c.plan_grant IS NOT NULL
    AND c.plan_grant_duration_days IS NOT NULL
    AND c.plan_grant_duration_days > 0
),
best AS (
  -- Best tier first; among equal tiers, the one that runs longest.
  SELECT DISTINCT ON (user_id) user_id, plan_grant, rnk, expiry
  FROM redeemed
  ORDER BY user_id, rnk DESC, expiry DESC
)
UPDATE public.user_credits uc
SET
  plan = CASE
    WHEN b.rnk > public.plan_rank(uc.plan) THEN b.plan_grant
    ELSE uc.plan
  END,
  -- Extend only when the coupon tier is at least what they already hold. A
  -- stale Pro coupon must not stretch an Enterprise entitlement.
  plan_expires_at = CASE
    WHEN b.rnk >= public.plan_rank(uc.plan)
      THEN GREATEST(COALESCE(uc.plan_expires_at, b.expiry), b.expiry)
    ELSE uc.plan_expires_at
  END,
  -- A tier change earns a fresh monthly bucket; a pure expiry extension does not.
  credits_used_month = CASE
    WHEN b.rnk > public.plan_rank(uc.plan) AND public.monthly_credit_allowance(b.plan_grant) > 0 THEN 0
    ELSE uc.credits_used_month
  END,
  month_reset_at = CASE
    WHEN b.rnk > public.plan_rank(uc.plan) AND public.monthly_credit_allowance(b.plan_grant) > 0 THEN now()
    ELSE uc.month_reset_at
  END,
  -- Any pending unlock at or below the tier they now hold is dead weight.
  free_plan_grant = CASE
    WHEN uc.free_plan_grant IS NULL THEN NULL
    WHEN public.plan_rank(uc.free_plan_grant) <= GREATEST(b.rnk, public.plan_rank(uc.plan)) THEN NULL
    ELSE uc.free_plan_grant
  END,
  free_plan_grant_days = CASE
    WHEN uc.free_plan_grant IS NULL THEN NULL
    WHEN public.plan_rank(uc.free_plan_grant) <= GREATEST(b.rnk, public.plan_rank(uc.plan)) THEN NULL
    ELSE uc.free_plan_grant_days
  END,
  updated_at = now()
FROM best b
WHERE uc.user_id = b.user_id
  -- An entitlement that already ran out is not restored retroactively.
  AND b.expiry > now()
  AND (
        b.rnk > public.plan_rank(uc.plan)
     OR uc.plan_expires_at IS NULL
     OR uc.plan_expires_at < b.expiry
     OR (uc.free_plan_grant IS NOT NULL
         AND public.plan_rank(uc.free_plan_grant) <= GREATEST(b.rnk, public.plan_rank(uc.plan)))
  );
