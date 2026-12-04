-- ============================================================================
-- apply_subscription_credits: refuse to downgrade an active, unexpired plan
--
-- apply_subscription_credits() is called by the Paddle webhook with a
-- target_user_id taken from Paddle's custom_data, which is set client-side
-- (src/hooks/usePaddleCheckout.ts) before Checkout opens. That value is
-- ordinary JS, editable in devtools before the call, and the webhook never
-- verifies it matches the authenticated session that actually initiated
-- checkout -- Paddle's signature proves the payload came from Paddle, not
-- that custom_data.userId is who paid.
--
-- redeem_coupon() already guards against exactly this shape of problem for
-- the coupon path: it only ever moves a user's rank up
-- (20260808120200_coupon_upgrade_only_and_admin_max.sql). This function had
-- no equivalent guard, so a tampered checkout could silently overwrite any
-- target account's plan/bonus_credits -- including downgrading a Max account
-- to Pro, since the ON CONFLICT clause writes EXCLUDED.plan unconditionally.
--
-- This migration adds the same upgrade-only check here: if the target
-- account already holds a higher-ranked, unexpired plan than the incoming
-- one, the plan/expiry/daily-limit fields are left untouched and only the
-- credit grant (never negative, never a downgrade signal on its own) is
-- allowed through as a bonus top-up. A same-rank call (renewal) still
-- refreshes plan_expires_at/bonus_credits/monthly counters as before.
--
-- This does not close the full gap (a checkout tampered to target another
-- user's uuid still lands a payment on that account rather than the payer's
-- own), but it removes the concretely harmful case: an attacker cannot use
-- this path to strip an existing paying user down to a lower tier.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.apply_subscription_credits(
  target_user_id uuid,
  plan_name text,
  credits_to_grant integer,
  period_end timestamptz DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _plan           TEXT    := public.normalize_plan(plan_name);
  _allowance      INTEGER := public.monthly_credit_allowance(_plan);
  _grant          INTEGER := GREATEST(0, COALESCE(credits_to_grant, 0));
  _daily          INTEGER;
  _expiry         TIMESTAMPTZ;
  _incoming_rank  INTEGER := public.plan_rank(_plan);
  _active_plan    TEXT;
  _active_expires TIMESTAMPTZ;
  _active_rank    INTEGER;
  _is_downgrade   BOOLEAN := false;
BEGIN
  SELECT plan, plan_expires_at INTO _active_plan, _active_expires
  FROM public.user_credits WHERE user_id = target_user_id;

  _active_rank := public.plan_rank(_active_plan);

  -- Only an unexpired paid plan blocks a downgrade -- once plan_expires_at
  -- has passed, revert_user_if_expired() would drop the account to free
  -- anyway, so there is nothing left to protect.
  IF _active_plan IS NOT NULL
     AND _active_rank > _incoming_rank
     AND (_active_expires IS NULL OR _active_expires > now()) THEN
    _is_downgrade := true;
  END IF;

  SELECT max_daily_credits INTO _daily FROM public.ai_plan_limits WHERE plan = _plan;
  IF _daily IS NULL THEN
    _daily := CASE _plan WHEN 'enterprise' THEN 100 WHEN 'max' THEN 100 WHEN 'pro' THEN 25 ELSE 5 END;
  END IF;

  _expiry := CASE
    WHEN _plan = 'free' THEN NULL
    ELSE COALESCE(period_end, now() + INTERVAL '30 days') + INTERVAL '1 day'
  END;

  IF _is_downgrade THEN
    -- Leave plan/expiry/daily-limit alone; still let the paid credit grant
    -- land as a bonus top-up so a legitimate payment is never silently lost.
    UPDATE public.user_credits
    SET bonus_credits = bonus_credits + _grant,
        updated_at    = now()
    WHERE user_id = target_user_id;

    IF NOT FOUND THEN
      INSERT INTO public.user_credits (
        user_id, plan, max_daily_credits, credits_used_today, bonus_credits,
        plan_expires_at, credits_used_month, month_reset_at
      )
      VALUES (
        target_user_id, _plan, _daily, 0, _grant,
        _expiry, 0, CASE WHEN _allowance > 0 THEN now() ELSE NULL END
      );
    END IF;

    RETURN;
  END IF;

  INSERT INTO public.user_credits (
    user_id, plan, max_daily_credits, credits_used_today, bonus_credits,
    plan_expires_at, credits_used_month, month_reset_at
  )
  VALUES (
    target_user_id, _plan, _daily, 0, _grant,
    _expiry, 0, CASE WHEN _allowance > 0 THEN now() ELSE NULL END
  )
  ON CONFLICT (user_id) DO UPDATE
  SET plan               = EXCLUDED.plan,
      max_daily_credits  = EXCLUDED.max_daily_credits,
      bonus_credits      = EXCLUDED.bonus_credits,
      plan_expires_at    = EXCLUDED.plan_expires_at,
      credits_used_month = CASE WHEN _allowance > 0 THEN 0 ELSE user_credits.credits_used_month END,
      month_reset_at     = CASE WHEN _allowance > 0 THEN now() ELSE user_credits.month_reset_at END,
      updated_at         = now();
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.apply_subscription_credits(uuid, text, integer, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_subscription_credits(uuid, text, integer, timestamptz) TO service_role;
