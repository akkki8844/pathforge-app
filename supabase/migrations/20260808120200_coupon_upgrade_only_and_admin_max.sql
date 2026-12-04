-- Coupon + plan-grant correctness.
--
-- Three defects fixed here, all confirmed against live data:
--
--  1. `redeem_coupon` wrote `free_plan_grant = <coupon plan>` unconditionally.
--     Redeeming a *lower* tier after a higher one silently demoted the user:
--     two accounts redeemed MAXYMAX (max, 365d) and then PATH365 (pro, 365d)
--     and ended up on `pro`. A coupon must never take something away.
--
--  2. Redemption was a two-step flow (redeem -> "Activate for $0" on /pricing).
--     The second step is not discoverable, so users redeemed a code, saw a
--     congratulations screen, and got nothing. Redemption now applies the plan
--     immediately. `free_plan_grant` stays in the schema and `claim_free_plan`
--     stays callable, because rows written by the old flow may still be pending.
--
--  3. `admin_set_user_plan` rejected 'max' outright, so an admin could not
--     grant the top tier at all. It also wrote `plan_expires_at = NULL`, which
--     `revert_user_if_expired` reads as "no active entitlement" and reverts to
--     free on the user's very next `get_credits()` call — admin grants
--     evaporated within seconds. Both fixed.

-- ---------------------------------------------------------------------------
-- 1. One canonical tier ordering, shared by every plan decision in the DB.
--    Mirrors PLAN_RANK in src/lib/plans.ts.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.plan_rank(_plan text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(btrim(COALESCE(_plan, 'free')))
    WHEN 'free'       THEN 0
    WHEN 'starter'    THEN 1
    WHEN 'growth'     THEN 1
    WHEN 'power'      THEN 1
    WHEN 'pro'        THEN 1
    WHEN 'max'        THEN 2
    WHEN 'enterprise' THEN 3
    WHEN 'admin'      THEN 3
    ELSE 0
  END;
$$;

GRANT EXECUTE ON FUNCTION public.plan_rank(text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. 'max' needs a row in ai_plan_limits — admin_set_user_plan reads its daily
--    cap from there. (max bills from the monthly bucket, so the daily number is
--    only a fallback, but a NULL lookup used to fall through to the free cap.)
-- ---------------------------------------------------------------------------
INSERT INTO public.ai_plan_limits (plan, max_daily_credits)
VALUES
  ('pro', COALESCE((SELECT max_daily_credits FROM public.ai_plan_limits WHERE plan = 'pro'), 100)),
  ('max', COALESCE((SELECT max_daily_credits FROM public.ai_plan_limits WHERE plan = 'max'), 100))
ON CONFLICT (plan) DO UPDATE
SET max_daily_credits = EXCLUDED.max_daily_credits,
    updated_at = now();

-- ---------------------------------------------------------------------------
-- 3. redeem_coupon — upgrade-only, and applied on the spot.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.redeem_coupon(_code text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid            UUID := auth.uid();
  _normalized     TEXT := upper(btrim(_code));
  _coupon_id      UUID;
  _coupon_active  BOOLEAN;
  _coupon_expires TIMESTAMPTZ;
  _coupon_limit   INTEGER;
  _coupon_used    INTEGER;
  _coupon_credits INTEGER;
  _coupon_plan    TEXT;
  _coupon_days    INTEGER;
  _credits        INTEGER;
  _existing       UUID;
  uc              public.user_credits;
  _active_plan    TEXT;
  _active_expiry  TIMESTAMPTZ;
  _active_rank    INTEGER;
  _pending_rank   INTEGER;
  _incoming_rank  INTEGER;
  _target_expiry  TIMESTAMPTZ;
  _new_plan       TEXT;
  _new_expiry     TIMESTAMPTZ;
  _allowance      INTEGER;
  _applied        BOOLEAN := false;
  _kept_plan      TEXT := NULL;
BEGIN
  IF _uid IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  IF _normalized IS NULL OR length(_normalized) = 0 THEN
    RETURN json_build_object('success', false, 'error', 'Invalid coupon code');
  END IF;

  SELECT id INTO _existing
  FROM public.coupon_redemptions
  WHERE user_id = _uid AND upper(code) = _normalized;
  IF _existing IS NOT NULL THEN
    RETURN json_build_object('success', false, 'error', 'You already used this coupon');
  END IF;

  SELECT id, is_active, expires_at, usage_limit, times_used, credits, plan_grant, plan_grant_duration_days
  INTO _coupon_id, _coupon_active, _coupon_expires, _coupon_limit, _coupon_used,
       _coupon_credits, _coupon_plan, _coupon_days
  FROM public.coupons
  WHERE upper(code) = _normalized
  FOR UPDATE;

  IF _coupon_id IS NULL OR NOT _coupon_active THEN
    RETURN json_build_object('success', false, 'error', 'Invalid coupon code');
  END IF;

  IF _coupon_expires IS NOT NULL AND _coupon_expires < now() THEN
    RETURN json_build_object('success', false, 'error', 'Coupon has expired');
  END IF;

  IF _coupon_limit IS NOT NULL AND _coupon_used >= _coupon_limit THEN
    RETURN json_build_object('success', false, 'error', 'Coupon usage limit reached');
  END IF;

  _credits := GREATEST(0, COALESCE(_coupon_credits, 0));

  INSERT INTO public.user_credits (user_id)
  VALUES (_uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO uc FROM public.user_credits WHERE user_id = _uid FOR UPDATE;

  IF _credits > 0 THEN
    UPDATE public.user_credits
    SET bonus_credits = COALESCE(bonus_credits, 0) + _credits, updated_at = now()
    WHERE user_id = _uid;
  END IF;

  IF _coupon_plan IS NOT NULL AND _coupon_days IS NOT NULL AND _coupon_days > 0 THEN
    _coupon_plan   := lower(btrim(_coupon_plan));
    _incoming_rank := public.plan_rank(_coupon_plan);
    _target_expiry := now() + (_coupon_days || ' days')::interval;

    _active_expiry := uc.plan_expires_at;
    -- An expired `plan` column is not an entitlement, whatever it still says.
    _active_plan := CASE
      WHEN _active_expiry IS NOT NULL AND _active_expiry > now() THEN lower(COALESCE(uc.plan, 'free'))
      ELSE 'free'
    END;
    _active_rank  := public.plan_rank(_active_plan);
    -- An unclaimed grant left over from the old two-step flow still counts as
    -- something the user owns, so a lower coupon can't clobber it either.
    _pending_rank := public.plan_rank(uc.free_plan_grant);

    IF _incoming_rank > _active_rank AND _incoming_rank >= _pending_rank THEN
      -- Genuine upgrade. Apply it now; never shorten an expiry already further out.
      _new_plan   := _coupon_plan;
      _new_expiry := GREATEST(_target_expiry, COALESCE(_active_expiry, _target_expiry));
      _applied    := true;
    ELSIF _incoming_rank = _active_rank AND _active_rank > 0 AND _incoming_rank >= _pending_rank THEN
      -- Same tier they are already on: extend to whichever expiry is later.
      _new_plan   := _active_plan;
      _new_expiry := GREATEST(_target_expiry, _active_expiry);
      _applied    := true;
    ELSE
      -- The coupon grants less than the user already holds. Take the credits,
      -- record the redemption, leave the plan alone.
      _kept_plan := CASE
        WHEN _active_rank >= _pending_rank AND _active_rank > 0 THEN _active_plan
        ELSE lower(uc.free_plan_grant)
      END;
    END IF;

    IF _applied THEN
      _allowance := public.monthly_credit_allowance(_new_plan);

      UPDATE public.user_credits
      SET plan            = _new_plan,
          plan_expires_at = _new_expiry,
          -- Only reset the monthly bucket when the tier actually changes;
          -- re-running a same-tier extension must not hand out a free refill.
          credits_used_month = CASE
            WHEN _allowance > 0 AND lower(COALESCE(plan, 'free')) IS DISTINCT FROM _new_plan THEN 0
            ELSE credits_used_month END,
          month_reset_at = CASE
            WHEN _allowance > 0
             AND (month_reset_at IS NULL OR lower(COALESCE(plan, 'free')) IS DISTINCT FROM _new_plan) THEN now()
            ELSE month_reset_at END,
          -- A pending grant that is no better than what we just applied is dead
          -- weight — clearing it stops /pricing offering a pointless "$0" claim.
          free_plan_grant = CASE
            WHEN free_plan_grant IS NULL THEN NULL
            WHEN public.plan_rank(free_plan_grant) <= public.plan_rank(_new_plan) THEN NULL
            ELSE free_plan_grant END,
          free_plan_grant_days = CASE
            WHEN free_plan_grant IS NULL THEN NULL
            WHEN public.plan_rank(free_plan_grant) <= public.plan_rank(_new_plan) THEN NULL
            ELSE free_plan_grant_days END,
          updated_at = now()
      WHERE user_id = _uid;
    END IF;
  END IF;

  INSERT INTO public.coupon_redemptions (user_id, code, credits_granted)
  VALUES (_uid, _normalized, _credits);

  UPDATE public.coupons
  SET times_used = COALESCE(times_used, 0) + 1, updated_at = now()
  WHERE id = _coupon_id;

  RETURN json_build_object(
    'success',            true,
    'code',               _normalized,
    'credits_granted',    _credits,
    -- `plan_unlocked` is kept as the key existing clients read. It now means
    -- "the plan you are on as a result of this code", because there is no
    -- longer a separate claim step.
    'plan_unlocked',      CASE WHEN _applied THEN _new_plan ELSE NULL END,
    'plan_unlocked_days', _coupon_days,
    'plan_activated',     _applied,
    'plan_expires_at',    CASE WHEN _applied THEN _new_expiry ELSE NULL END,
    -- Set when the code was a downgrade and we declined to apply it, so the UI
    -- can say "you already have something better" instead of going silent.
    'plan_kept',          _kept_plan
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.redeem_coupon(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.redeem_coupon(text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. claim_free_plan — still reachable for grants written by the old flow, but
--    it can no longer demote anyone either.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_free_plan()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid         UUID := auth.uid();
  r            public.user_credits;
  _allowance   INTEGER;
  _active_plan TEXT;
  _new_expiry  TIMESTAMPTZ;
BEGIN
  IF _uid IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  SELECT * INTO r FROM public.user_credits WHERE user_id = _uid FOR UPDATE;
  IF NOT FOUND OR r.free_plan_grant IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'No free plan unlock available');
  END IF;

  _active_plan := CASE
    WHEN r.plan_expires_at IS NOT NULL AND r.plan_expires_at > now() THEN lower(COALESCE(r.plan, 'free'))
    ELSE 'free'
  END;

  -- The pending grant is worth less than what they already have: drop the
  -- grant rather than applying it.
  IF public.plan_rank(r.free_plan_grant) < public.plan_rank(_active_plan) THEN
    UPDATE public.user_credits
    SET free_plan_grant = NULL, free_plan_grant_days = NULL, updated_at = now()
    WHERE user_id = _uid;
    RETURN json_build_object('success', true, 'plan', _active_plan, 'plan_expires_at', r.plan_expires_at);
  END IF;

  _new_expiry := GREATEST(
    now() + (COALESCE(r.free_plan_grant_days, 30) || ' days')::interval,
    COALESCE(r.plan_expires_at, now())
  );
  _allowance := public.monthly_credit_allowance(r.free_plan_grant);

  UPDATE public.user_credits
  SET plan = lower(r.free_plan_grant),
      plan_expires_at = _new_expiry,
      credits_used_month = CASE
        WHEN _allowance > 0 AND lower(COALESCE(plan, 'free')) IS DISTINCT FROM lower(r.free_plan_grant) THEN 0
        ELSE credits_used_month END,
      month_reset_at = CASE
        WHEN _allowance > 0
         AND (month_reset_at IS NULL OR lower(COALESCE(plan, 'free')) IS DISTINCT FROM lower(r.free_plan_grant)) THEN now()
        ELSE month_reset_at END,
      free_plan_grant = NULL,
      free_plan_grant_days = NULL,
      updated_at = now()
  WHERE user_id = _uid;

  RETURN json_build_object('success', true, 'plan', lower(r.free_plan_grant), 'plan_expires_at', _new_expiry);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_free_plan() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.claim_free_plan() TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. admin_set_user_plan — accepts 'max', and stops writing a NULL expiry that
--    revert_user_if_expired immediately undoes.
--
--    The 3-arg form is dropped and replaced by a 4-arg form with a default, so
--    existing named-argument callers (AdminUserManagement.tsx) keep working.
--    Both are dropped first: leaving the old one in place would make a 3-arg
--    call ambiguous.
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_set_user_plan(uuid, text, integer);
DROP FUNCTION IF EXISTS public.admin_set_user_plan(uuid, text, integer, integer);

CREATE FUNCTION public.admin_set_user_plan(
  _target_user_id uuid,
  _plan text,
  _bonus_credits integer DEFAULT NULL,
  _duration_days integer DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _grant     INTEGER;
  _daily     INTEGER;
  _allowance INTEGER;
  _expiry    TIMESTAMPTZ;
  _days      INTEGER;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  _plan := lower(btrim(_plan));

  IF _plan NOT IN ('free', 'pro', 'max', 'enterprise') THEN
    RAISE EXCEPTION 'Invalid plan: %. Valid plans are free, pro, max, enterprise.', _plan;
  END IF;

  IF _bonus_credits IS NOT NULL AND _bonus_credits < 0 THEN
    RAISE EXCEPTION 'Credits must be zero or greater';
  END IF;

  IF _duration_days IS NOT NULL AND _duration_days < 1 THEN
    RAISE EXCEPTION 'Duration must be at least one day';
  END IF;

  SELECT max_daily_credits INTO _daily FROM public.ai_plan_limits WHERE plan = _plan;
  IF _daily IS NULL THEN
    _daily := CASE _plan WHEN 'enterprise' THEN 100 WHEN 'max' THEN 100 WHEN 'pro' THEN 25 ELSE 5 END;
  END IF;

  _grant := CASE
    WHEN _plan = 'free' THEN 0
    WHEN _bonus_credits IS NOT NULL THEN _bonus_credits
    WHEN _plan = 'pro' THEN 100
    WHEN _plan = 'max' THEN 250
    WHEN _plan = 'enterprise' THEN 10000
    ELSE 0
  END;

  -- A paid plan with a NULL expiry and no Paddle subscription is reverted to
  -- free by revert_user_if_expired() on the next get_credits() call, which is
  -- why admin-granted plans never stuck. An omitted duration means "until we
  -- say otherwise", encoded as a far-future date rather than NULL.
  _days   := COALESCE(_duration_days, 3650);
  _expiry := CASE WHEN _plan = 'free' THEN NULL ELSE now() + (_days || ' days')::interval END;

  _allowance := public.monthly_credit_allowance(_plan);

  INSERT INTO public.user_credits (
    user_id, plan, max_daily_credits, credits_used_today, bonus_credits,
    plan_expires_at, last_reset_at, credits_used_month, month_reset_at
  )
  VALUES (
    _target_user_id, _plan, _daily, 0, _grant,
    _expiry, now(), 0, CASE WHEN _allowance > 0 THEN now() ELSE NULL END
  )
  ON CONFLICT (user_id) DO UPDATE
  SET plan = EXCLUDED.plan,
      max_daily_credits = EXCLUDED.max_daily_credits,
      bonus_credits = EXCLUDED.bonus_credits,
      credits_used_today = 0,
      plan_expires_at = EXCLUDED.plan_expires_at,
      last_reset_at = now(),
      credits_used_month = CASE WHEN _allowance > 0 THEN 0 ELSE user_credits.credits_used_month END,
      month_reset_at     = CASE WHEN _allowance > 0 THEN now() ELSE user_credits.month_reset_at END,
      -- An admin decision supersedes any pending coupon unlock at or below it.
      free_plan_grant = CASE
        WHEN user_credits.free_plan_grant IS NULL THEN NULL
        WHEN public.plan_rank(user_credits.free_plan_grant) <= public.plan_rank(EXCLUDED.plan) THEN NULL
        ELSE user_credits.free_plan_grant END,
      free_plan_grant_days = CASE
        WHEN user_credits.free_plan_grant IS NULL THEN NULL
        WHEN public.plan_rank(user_credits.free_plan_grant) <= public.plan_rank(EXCLUDED.plan) THEN NULL
        ELSE user_credits.free_plan_grant_days END,
      updated_at = now();

  INSERT INTO public.credit_adjustments (target_user_id, admin_user_id, delta, reason)
  VALUES (
    _target_user_id, auth.uid(), _grant,
    'Admin plan change to ' || _plan || ' with ' || _grant::text || ' credits'
      || CASE WHEN _plan = 'free' THEN '' ELSE ' for ' || _days::text || ' days' END
  );

  RETURN json_build_object(
    'success', true,
    'plan', _plan,
    'bonus_credits', _grant,
    'max_daily_credits', _daily,
    'plan_expires_at', _expiry
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_set_user_plan(uuid, text, integer, integer) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_set_user_plan(uuid, text, integer, integer) TO authenticated;
