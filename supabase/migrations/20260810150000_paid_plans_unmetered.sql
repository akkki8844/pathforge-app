-- ============================================================================
-- Paid plans are unmetered, and a paid plan is recognised as one.
-- ============================================================================
--
-- Two defects, and the second is why the first was invisible.
--
-- 1. THE PLAN STRING IS NOT ALWAYS A TIER NAME.
--    `apply_subscription_credits(target_user_id, plan_name, credits)` is called
--    by the Paddle webhook with `plan_name = <product external id>` -- values
--    like `pro_monthly`, `max_annual`, and the older `pro_100`..`pro_7000`
--    catalogue. That string is written verbatim into `user_credits.plan`.
--
--    Every allowance function in this schema is a CASE over exact tier names:
--      monthly_credit_allowance('pro_monthly') -> 0
--      advisor_token_allowance('pro_monthly')  -> 25000   (the free pool)
--      plan_rank('pro_monthly')                -> 0       (i.e. free)
--    and 0 from monthly_credit_allowance() is not "no credits", it is the
--    sentinel meaning "fall back to the DAILY bucket". So a paying subscriber
--    was metered at three credits a day and a free-tier token pool, and
--    `planTierFromString` on the client agreed with the DB that they were free
--    -- which also locked them out of the paid advisor models.
--
--    Fixed by routing every one of those functions through `normalize_plan()`,
--    which strips the product suffix and folds the historical aliases, so there
--    is exactly one place that has to know what a plan string can look like.
--
-- 2. PAID PLANS SHOULD NOT BE METERED AT ALL.
--    Product decision: anyone on a paid plan gets full access to credits and
--    advisor tokens. `plan_is_unlimited()` encodes it and `consume_credits()`,
--    `get_credits()` and the advisor token functions honour it.
--
--    Usage is still RECORDED -- `ai_usage_logs` and `advisor_token_usage` keep
--    filling, because the Usage tab reads the first and support reads the
--    second, and an unmetered plan is not an unobservable one. Only the refusal
--    is gone.
--
-- Nothing about the FREE tier changes: same 3/day, same daily window, same
-- bonus-credit accounting, same refund path.
-- ============================================================================

-- ───────────────────────────────────────────────── one canonical plan name ──

-- Every plan string the product can produce, folded onto one of:
--   'free' | 'pro' | 'max' | 'enterprise' | 'admin'
--
-- The suffix split is what makes this future-proof against the price catalogue:
-- a new `pro_quarterly` product resolves to 'pro' on the day it is created
-- rather than silently selling a free account. Mirrors `planTierFromString`
-- in src/lib/plans.ts, which does the same split for the client.
CREATE OR REPLACE FUNCTION public.normalize_plan(_plan TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE split_part(lower(btrim(COALESCE(_plan, 'free'))), '_', 1)
    WHEN 'pro'        THEN 'pro'
    -- Historical names for Pro, still on live rows from coupon and admin grants.
    WHEN 'starter'    THEN 'pro'
    WHEN 'growth'     THEN 'pro'
    WHEN 'power'      THEN 'pro'
    WHEN 'max'        THEN 'max'
    WHEN 'enterprise' THEN 'enterprise'
    WHEN 'admin'      THEN 'admin'
    ELSE 'free'
  END;
$$;

GRANT EXECUTE ON FUNCTION public.normalize_plan(TEXT) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.normalize_plan(TEXT) TO anon, authenticated, service_role;

-- Is this plan exempt from metering? Every paid tier, plus admin.
CREATE OR REPLACE FUNCTION public.plan_is_unlimited(_plan TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT public.normalize_plan(_plan) <> 'free';
$$;

GRANT EXECUTE ON FUNCTION public.plan_is_unlimited(TEXT) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.plan_is_unlimited(TEXT) TO anon, authenticated, service_role;

-- ────────────────────────────────────────── allowances, now suffix-tolerant ──

-- Same numbers as 20260809100000_enterprise_monthly_allowance.sql. The only
-- change is that the CASE now runs on the normalised name, so `pro_monthly` is
-- no longer treated as an unrecognised plan and dropped onto the daily bucket.
-- 'admin' is added for completeness: is_admin() short-circuits before this in
-- every caller, but a row whose plan column literally reads 'admin' should not
-- resolve to the free allowance if one ever reaches here.
CREATE OR REPLACE FUNCTION public.monthly_credit_allowance(_plan TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $function$
  SELECT CASE public.normalize_plan(_plan)
    WHEN 'pro'        THEN 250
    WHEN 'max'        THEN 750
    WHEN 'enterprise' THEN 750
    WHEN 'admin'      THEN 750
    -- 0 means "no monthly bucket, use the daily limit" — free only.
    ELSE 0
  END;
$function$;

-- CREATE OR REPLACE resets the ACL; re-applied verbatim, as in the migration
-- that last touched this function.
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO postgres;
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO service_role;

DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sandbox_exec_aupymiiwhfnaoduvxyzt') THEN
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.monthly_credit_allowance(TEXT) TO sandbox_exec_aupymiiwhfnaoduvxyzt';
  END IF;
END
$do$;

-- Same ordering as before; enterprise and admin stay above max because a
-- coupon must never be able to take an institutional or admin plan away.
CREATE OR REPLACE FUNCTION public.plan_rank(_plan text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT CASE public.normalize_plan(_plan)
    WHEN 'free'       THEN 0
    WHEN 'pro'        THEN 1
    WHEN 'max'        THEN 2
    WHEN 'enterprise' THEN 3
    WHEN 'admin'      THEN 3
    ELSE 0
  END;
$$;

GRANT EXECUTE ON FUNCTION public.plan_rank(text) TO authenticated, service_role;

-- Advisor token pool. Retained because the ledger and the abuse ceiling in
-- supabase/functions/voice-advisor/index.ts are both stated as multiples of it;
-- it is no longer a limit on a paid plan.
CREATE OR REPLACE FUNCTION public.advisor_token_allowance(_plan text)
RETURNS bigint
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
AS $$
  SELECT CASE public.normalize_plan(_plan)
    WHEN 'pro'        THEN 100000
    WHEN 'max'        THEN 250000
    WHEN 'enterprise' THEN 250000
    WHEN 'admin'      THEN 250000
    ELSE 25000
  END::bigint;
$$;

-- ──────────────────────────────────────────────────────── credit consumption ──

-- Identical to 20260808120500_bonus_credit_accounting.sql except for the
-- unlimited branch: a paid plan logs the request and returns true without
-- touching either bucket, so the Usage tab keeps its data and nothing can be
-- refused. Every other path -- free tier, bonus-first ordering, the
-- bonus_credits_used counter, the not-found insert -- is byte-for-byte the
-- previous behaviour.
CREATE OR REPLACE FUNCTION public.consume_credits(amount integer, _feature_type text DEFAULT 'general')
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r          public.user_credits;
  needed     INTEGER := GREATEST(1, COALESCE(amount, 1));
  allowance  INTEGER;
  cap        INTEGER;
  used       INTEGER;
  remaining  INTEGER;
  from_bonus INTEGER;
  from_plan  INTEGER;
BEGIN
  IF public.is_admin() OR public.is_vc_user(auth.uid()) THEN RETURN true; END IF;
  PERFORM public.revert_user_if_expired(auth.uid());

  SELECT * INTO r FROM public.user_credits WHERE user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.user_credits (user_id, plan, credits_used_today, max_daily_credits)
    VALUES (auth.uid(), 'free', needed, 3);
    INSERT INTO public.ai_usage_logs (user_id, feature_type, tokens_used)
    VALUES (auth.uid(), COALESCE(_feature_type, 'general'), needed);
    RETURN true;
  END IF;

  -- Paid plans are unmetered. Logged, not charged.
  IF public.plan_is_unlimited(r.plan) THEN
    INSERT INTO public.ai_usage_logs (user_id, feature_type, tokens_used)
    VALUES (auth.uid(), COALESCE(_feature_type, 'general'), needed);
    RETURN true;
  END IF;

  r := public.roll_credit_windows(auth.uid());
  allowance := public.monthly_credit_allowance(r.plan);

  IF allowance > 0 THEN
    cap := allowance;
    used := COALESCE(r.credits_used_month, 0);
  ELSE
    cap := public.effective_daily_credit_limit(auth.uid(), r.plan, r.max_daily_credits);
    used := r.credits_used_today;
  END IF;

  remaining := GREATEST(0, cap - used);
  IF r.bonus_credits + remaining < needed THEN RETURN false; END IF;

  from_bonus := LEAST(needed, r.bonus_credits);
  from_plan  := needed - from_bonus;

  IF allowance > 0 THEN
    UPDATE public.user_credits
      SET bonus_credits = bonus_credits - from_bonus,
          bonus_credits_used = COALESCE(bonus_credits_used, 0) + from_bonus,
          credits_used_month = COALESCE(credits_used_month, 0) + from_plan,
          updated_at = now()
      WHERE user_id = auth.uid();
  ELSE
    UPDATE public.user_credits
      SET bonus_credits = bonus_credits - from_bonus,
          bonus_credits_used = COALESCE(bonus_credits_used, 0) + from_bonus,
          credits_used_today = credits_used_today + from_plan,
          updated_at = now()
      WHERE user_id = auth.uid();
  END IF;

  INSERT INTO public.ai_usage_logs (user_id, feature_type, tokens_used)
  VALUES (auth.uid(), COALESCE(_feature_type, 'general'), needed);

  RETURN true;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.consume_credits(integer, text) TO authenticated;

-- ───────────────────────────────────────────────────────────── the read side ──

-- get_credits gains ONE key, `unlimited`. Every existing key keeps its meaning
-- and its type, so a client that has not shipped yet is unaffected: an
-- unmetered account still reports a plausible cap and a used figure, it just
-- also says that neither is a limit.
CREATE OR REPLACE FUNCTION public.get_credits()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  r         public.user_credits;
  allowance INTEGER;
  cap       INTEGER;
  used      INTEGER;
  period    TEXT;
  reset_at  TIMESTAMPTZ;
BEGIN
  IF public.is_admin() THEN
    RETURN json_build_object(
      'plan', 'admin', 'credits_used_today', 0, 'max_daily_credits', 999999,
      'bonus_credits', 0, 'bonus_credits_used', 0, 'last_reset_at', now(),
      'period', 'month', 'period_reset_at', now() + INTERVAL '30 days', 'is_admin', true,
      'unlimited', true,
      'plan_expires_at', null, 'free_plan_grant', null, 'free_plan_grant_days', null
    );
  END IF;

  PERFORM public.revert_user_if_expired(auth.uid());

  SELECT * INTO r FROM public.user_credits WHERE user_id = auth.uid();
  IF NOT FOUND THEN
    INSERT INTO public.user_credits (user_id, plan, credits_used_today, max_daily_credits)
    VALUES (auth.uid(), 'free', 0, 3) RETURNING * INTO r;
  END IF;

  r := public.roll_credit_windows(auth.uid());
  allowance := public.monthly_credit_allowance(r.plan);

  IF allowance > 0 THEN
    cap := allowance;
    used := LEAST(COALESCE(r.credits_used_month, 0), cap);
    period := 'month';
    reset_at := COALESCE(r.month_reset_at, now()) + INTERVAL '30 days';
  ELSE
    cap := public.effective_daily_credit_limit(auth.uid(), r.plan, r.max_daily_credits);
    used := LEAST(r.credits_used_today, cap);
    period := 'day';
    reset_at := r.last_reset_at + INTERVAL '24 hours';
  END IF;

  RETURN json_build_object(
    'plan', r.plan,
    'credits_used_today', used,
    'max_daily_credits', cap,
    'bonus_credits', r.bonus_credits,
    'bonus_credits_used', GREATEST(0, COALESCE(r.bonus_credits_used, 0)),
    'last_reset_at', r.last_reset_at,
    'period', period,
    'period_reset_at', reset_at,
    'is_admin', false,
    -- New: the client draws "Unlimited" instead of a ratio, and stops offering
    -- an upgrade to someone who has already paid for one.
    'unlimited', public.plan_is_unlimited(r.plan),
    'plan_expires_at', r.plan_expires_at,
    'free_plan_grant', r.free_plan_grant,
    'free_plan_grant_days', r.free_plan_grant_days
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_credits() TO authenticated;

-- ────────────────────────────────────────────────────────── advisor tokens ──

-- Unlimited for paid plans, exactly as for admins and demo accounts. The plan
-- is still returned so a client can tell why.
CREATE OR REPLACE FUNCTION public.advisor_tokens_status()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid       uuid := auth.uid();
  _plan      text;
  _allowance bigint;
  r          public.advisor_token_usage;
BEGIN
  IF _uid IS NULL THEN
    RETURN json_build_object('authenticated', false);
  END IF;

  IF public.is_admin() OR public.is_vc_user(_uid) THEN
    RETURN json_build_object(
      'authenticated', true, 'unlimited', true,
      'used', 0, 'allowance', 0, 'remaining', 0);
  END IF;

  PERFORM public.revert_user_if_expired(_uid);
  SELECT plan INTO _plan FROM public.user_credits WHERE user_id = _uid;
  _allowance := public.advisor_token_allowance(_plan);
  r := public.advisor_roll_token_window(_uid);

  RETURN json_build_object(
    'authenticated', true,
    -- Paid plans have no advisor token budget to spend down. `used` is still
    -- reported because it is a real figure the account can be asked about.
    'unlimited',     public.plan_is_unlimited(_plan),
    'plan',          COALESCE(_plan, 'free'),
    'used',          r.tokens_used_month,
    'allowance',     _allowance,
    'remaining',     GREATEST(0, _allowance - r.tokens_used_month),
    'resets_at',     r.month_reset_at + INTERVAL '30 days'
  );
END;
$$;

-- The gate. On a paid plan it never refuses.
--
-- voice-advisor already ignores the `allowed` verdict and reads only the raw
-- counter for its abuse ceiling, so this is belt-and-braces -- but any other
-- caller, and the not-yet-deployed edge function, must not be able to refuse a
-- turn to someone who has paid.
CREATE OR REPLACE FUNCTION public.advisor_tokens_begin(_model text DEFAULT NULL)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid       uuid := auth.uid();
  _plan      text;
  _allowance bigint;
  r          public.advisor_token_usage;
BEGIN
  IF _uid IS NULL THEN
    RETURN json_build_object('allowed', false, 'reason', 'not_authenticated');
  END IF;

  IF public.is_admin() OR public.is_vc_user(_uid) THEN
    RETURN json_build_object('allowed', true, 'unlimited', true, 'weight', 1);
  END IF;

  PERFORM public.revert_user_if_expired(_uid);
  SELECT plan INTO _plan FROM public.user_credits WHERE user_id = _uid;
  _allowance := public.advisor_token_allowance(_plan);
  r := public.advisor_roll_token_window(_uid);

  IF public.plan_is_unlimited(_plan) THEN
    RETURN json_build_object(
      'allowed',   true,
      'unlimited', true,
      'weight',    public.advisor_model_weight(_model),
      -- The counter is still surfaced: it is what the edge function's abuse
      -- ceiling is measured against, and that ceiling still applies.
      'used',      r.tokens_used_month,
      'allowance', _allowance);
  END IF;

  IF r.tokens_used_month >= _allowance THEN
    RETURN json_build_object(
      'allowed',   false,
      'reason',    'out_of_tokens',
      'used',      r.tokens_used_month,
      'allowance', _allowance,
      'remaining', 0,
      'resets_at', r.month_reset_at + INTERVAL '30 days');
  END IF;

  RETURN json_build_object(
    'allowed',   true,
    'unlimited', false,
    'weight',    public.advisor_model_weight(_model),
    'used',      r.tokens_used_month,
    'allowance', _allowance,
    'remaining', GREATEST(0, _allowance - r.tokens_used_month));
END;
$$;

-- Recording is unchanged for paid plans on purpose: the ledger is what answers
-- "is this account unusually heavy?", and an unmetered plan is not an
-- unobservable one. It simply reports `unlimited` so the client does not draw
-- a countdown from it.
CREATE OR REPLACE FUNCTION public.advisor_tokens_record(
  _model             text DEFAULT NULL,
  _prompt_tokens     integer DEFAULT 0,
  _completion_tokens integer DEFAULT 0
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid       uuid := auth.uid();
  _plan      text;
  _allowance bigint;
  _weight    numeric;
  _billed    bigint;
  r          public.advisor_token_usage;
BEGIN
  IF _uid IS NULL THEN
    RETURN json_build_object('recorded', false, 'reason', 'not_authenticated');
  END IF;

  IF public.is_admin() OR public.is_vc_user(_uid) THEN
    RETURN json_build_object('recorded', false, 'unlimited', true, 'billed', 0);
  END IF;

  _weight := public.advisor_model_weight(_model);
  _billed := ceil(
    (GREATEST(0, COALESCE(_prompt_tokens, 0)) * public.advisor_input_token_weight()
     + GREATEST(0, COALESCE(_completion_tokens, 0))) * _weight
  )::bigint;

  SELECT plan INTO _plan FROM public.user_credits WHERE user_id = _uid;
  _allowance := public.advisor_token_allowance(_plan);
  r := public.advisor_roll_token_window(_uid);

  IF _billed > 0 THEN
    UPDATE public.advisor_token_usage
      SET tokens_used_month = tokens_used_month + _billed,
          tokens_used_total = tokens_used_total + _billed,
          updated_at        = now()
      WHERE user_id = _uid
      RETURNING * INTO r;
  END IF;

  RETURN json_build_object(
    'recorded',  true,
    'unlimited', public.plan_is_unlimited(_plan),
    'billed',    _billed,
    'weight',    _weight,
    'used',      r.tokens_used_month,
    'allowance', _allowance,
    'remaining', GREATEST(0, _allowance - r.tokens_used_month));
END;
$$;

-- ───────────────────────────────────────────────────────────────── refunds ──

-- The inverse of consume_credits, and it has to learn the same exemption.
--
-- Every edge function that fails after charging calls refund_credit(), and its
-- fallback when the plan bucket shows nothing spent is to hand back a BONUS
-- credit (`bonus_credits + (1 - to_plan)`). On an unmetered plan nothing was
-- ever spent, so every failed generation would mint a bonus credit out of thin
-- air and quietly inflate the wallet — a wallet that matters again the moment
-- the subscription lapses and the account reverts to free.
--
-- Identical to 20260808120500_bonus_credit_accounting.sql apart from the
-- unlimited branch. Returning true rather than false is deliberate: the caller
-- treats false as "the refund failed" and logs it, and there is nothing wrong
-- here — there was simply nothing to give back.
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

  IF public.is_admin() OR public.is_vc_user(v_user) THEN
    RETURN true;
  END IF;

  SELECT * INTO r FROM public.user_credits WHERE user_id = v_user FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Nothing was charged, so there is nothing to refund.
  IF public.plan_is_unlimited(r.plan) THEN
    RETURN true;
  END IF;

  allowance := public.monthly_credit_allowance(r.plan);

  IF allowance > 0 THEN
    used := COALESCE(r.credits_used_month, 0);
  ELSE
    used := COALESCE(r.credits_used_today, 0);
  END IF;

  to_plan := LEAST(1, used);

  IF allowance > 0 THEN
    UPDATE public.user_credits
      SET credits_used_month = GREATEST(0, COALESCE(credits_used_month, 0) - to_plan),
          bonus_credits      = bonus_credits + (1 - to_plan),
          bonus_credits_used = GREATEST(0, COALESCE(bonus_credits_used, 0) - (1 - to_plan)),
          updated_at         = now()
      WHERE user_id = v_user;
  ELSE
    UPDATE public.user_credits
      SET credits_used_today = GREATEST(0, COALESCE(credits_used_today, 0) - to_plan),
          bonus_credits      = bonus_credits + (1 - to_plan),
          bonus_credits_used = GREATEST(0, COALESCE(bonus_credits_used, 0) - (1 - to_plan)),
          updated_at         = now()
      WHERE user_id = v_user;
  END IF;

  RETURN true;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.refund_credit() TO authenticated;

-- ─────────────────────────────────────────── the webhook's entitlement write ──

-- apply_subscription_credits is the ONLY thing that turns a Paddle payment into
-- an entitlement, and it had three problems:
--
--   * it wrote the raw product id into `plan`, which nothing downstream could
--     read (see the header of this file);
--   * it never set `plan_expires_at`, so entitlement depended entirely on the
--     `subscriptions` row surviving -- and `revert_user_if_expired` reverts a
--     paid plan to free the moment it cannot find an active one;
--   * it forced `max_daily_credits = 5`, a free-tier number, on a paying
--     account.
--
-- The 3-arg form is dropped and replaced by a 4-arg form with a default so the
-- existing named-argument caller keeps working while it is redeployed. Both are
-- dropped first: leaving the old one would make a 3-arg call ambiguous.
DROP FUNCTION IF EXISTS public.apply_subscription_credits(uuid, text, integer);
DROP FUNCTION IF EXISTS public.apply_subscription_credits(uuid, text, integer, timestamptz);

CREATE FUNCTION public.apply_subscription_credits(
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
  _plan      TEXT    := public.normalize_plan(plan_name);
  _allowance INTEGER := public.monthly_credit_allowance(_plan);
  _grant     INTEGER := GREATEST(0, COALESCE(credits_to_grant, 0));
  _daily     INTEGER;
  _expiry    TIMESTAMPTZ;
BEGIN
  SELECT max_daily_credits INTO _daily FROM public.ai_plan_limits WHERE plan = _plan;
  -- Same fallbacks admin_set_user_plan() uses, so the two paths onto a paid
  -- plan cannot disagree about what the (unused on a paid plan) daily figure is.
  IF _daily IS NULL THEN
    _daily := CASE _plan WHEN 'enterprise' THEN 100 WHEN 'max' THEN 100 WHEN 'pro' THEN 25 ELSE 5 END;
  END IF;

  -- A one-day cushion past the billing period: Paddle's renewal webhook can
  -- land minutes after the period ends, and without the cushion the account
  -- flips to free in between and loses its bonus wallet to
  -- revert_user_if_expired().
  _expiry := CASE
    WHEN _plan = 'free' THEN NULL
    ELSE COALESCE(period_end, now() + INTERVAL '30 days') + INTERVAL '1 day'
  END;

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
      -- RESET, not accumulate — the caller is idempotent about when it fires,
      -- and this preserves the behaviour established in 20260417145003.
      bonus_credits      = EXCLUDED.bonus_credits,
      plan_expires_at    = EXCLUDED.plan_expires_at,
      credits_used_month = CASE WHEN _allowance > 0 THEN 0 ELSE user_credits.credits_used_month END,
      month_reset_at     = CASE WHEN _allowance > 0 THEN now() ELSE user_credits.month_reset_at END,
      updated_at         = now();
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.apply_subscription_credits(uuid, text, integer, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_subscription_credits(uuid, text, integer, timestamptz) TO service_role;

-- ────────────────────────────────────────────────────────────────  backfill ──

-- 1. Rows already carrying a raw product id get the tier name they should
--    always have had. Restricted to strings that normalise to something other
--    than what is stored, so nothing else is touched.
UPDATE public.user_credits
SET plan = public.normalize_plan(plan),
    updated_at = now()
WHERE plan IS NOT NULL
  AND plan <> public.normalize_plan(plan)
  AND public.normalize_plan(plan) <> 'free';

-- 2. Anyone with a live Paddle subscription who was never given a plan at all,
--    because the webhook's product->credits map no longer matched the catalogue
--    and it returned before calling apply_subscription_credits. They paid; give
--    them the tier their price id names, and an expiry that outlives the period.
UPDATE public.user_credits uc
SET plan = public.normalize_plan(s.product_id),
    plan_expires_at = GREATEST(
      COALESCE(uc.plan_expires_at, now()),
      COALESCE(s.current_period_end, now() + INTERVAL '30 days') + INTERVAL '1 day'
    ),
    month_reset_at = COALESCE(uc.month_reset_at, now()),
    credits_used_month = COALESCE(uc.credits_used_month, 0),
    updated_at = now()
FROM public.subscriptions s
WHERE s.user_id = uc.user_id
  AND s.status IN ('active', 'trialing')
  AND (s.current_period_end IS NULL OR s.current_period_end > now())
  AND public.plan_rank(s.product_id) > public.plan_rank(uc.plan);
