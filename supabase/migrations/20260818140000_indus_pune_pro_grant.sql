-- Grant Pro to every student from Indus International School, Pune — both the
-- ones already registered and anyone who signs up from that school later.
--
-- admin_set_user_plan()'s upsert logic (user_credits row shape, the
-- far-future expiry so revert_user_if_expired() never claws it back, the
-- bonus-credit default) is extracted into a shared, non-admin-gated helper so
-- this bulk/automatic path and the human admin path stay identical instead of
-- drifting into two slightly different plan-grant implementations.

-- ---------------------------------------------------------------------------
-- 1. Shared grant logic, factored out of admin_set_user_plan's body.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._apply_plan_grant(
  _target_user_id uuid,
  _plan text,
  _bonus_credits integer DEFAULT NULL,
  _duration_days integer DEFAULT NULL
)
RETURNS void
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
  _plan := lower(btrim(_plan));

  IF _plan NOT IN ('free', 'pro', 'max', 'enterprise') THEN
    RAISE EXCEPTION 'Invalid plan: %. Valid plans are free, pro, max, enterprise.', _plan;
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
      free_plan_grant = CASE
        WHEN user_credits.free_plan_grant IS NULL THEN NULL
        WHEN public.plan_rank(user_credits.free_plan_grant) <= public.plan_rank(EXCLUDED.plan) THEN NULL
        ELSE user_credits.free_plan_grant END;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public._apply_plan_grant(uuid, text, integer, integer) FROM anon, public, authenticated;

-- admin_set_user_plan now just gate-checks and delegates, instead of carrying
-- its own copy of the upsert.
CREATE OR REPLACE FUNCTION public.admin_set_user_plan(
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
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  IF _bonus_credits IS NOT NULL AND _bonus_credits < 0 THEN
    RAISE EXCEPTION 'Credits must be zero or greater';
  END IF;

  IF _duration_days IS NOT NULL AND _duration_days < 1 THEN
    RAISE EXCEPTION 'Duration must be at least one day';
  END IF;

  PERFORM public._apply_plan_grant(_target_user_id, _plan, _bonus_credits, _duration_days);

  RETURN json_build_object('success', true, 'plan', lower(btrim(_plan)));
END;
$function$;

-- ---------------------------------------------------------------------------
-- 2. Auto-grant trigger: any onboarding row (new or edited) naming Indus
--    International School, Pune gets Pro. Runs on onboarding_data, not
--    profiles — high_school_name only exists there, and it's the point at
--    which we actually learn which school a student is from.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._grant_pro_for_indus_pune()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.high_school_name = 'Indus International School, Pune' THEN
    PERFORM public._apply_plan_grant(NEW.user_id, 'pro', NULL, NULL);
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_grant_pro_for_indus_pune ON public.onboarding_data;
CREATE TRIGGER trg_grant_pro_for_indus_pune
AFTER INSERT OR UPDATE OF high_school_name ON public.onboarding_data
FOR EACH ROW
EXECUTE FUNCTION public._grant_pro_for_indus_pune();

-- ---------------------------------------------------------------------------
-- 3. One-time backfill for students already registered from that school.
--    Only ever upgrades — a student already on Max or Enterprise is left
--    alone rather than being knocked down to Pro.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  _row RECORD;
BEGIN
  FOR _row IN
    SELECT DISTINCT o.user_id
    FROM public.onboarding_data o
    LEFT JOIN public.user_credits uc ON uc.user_id = o.user_id
    WHERE o.high_school_name = 'Indus International School, Pune'
      AND public.plan_rank(COALESCE(uc.plan, 'free')) < public.plan_rank('pro')
  LOOP
    PERFORM public._apply_plan_grant(_row.user_id, 'pro', NULL, NULL);
  END LOOP;
END;
$$;
