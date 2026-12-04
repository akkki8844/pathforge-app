CREATE OR REPLACE FUNCTION public.grant_indus_pune_pro(_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _plan     TEXT := 'pro';
  _grant    INTEGER := 100;
  _days     INTEGER := 3650;
  _daily    INTEGER;
  _allowance INTEGER;
  _expiry   TIMESTAMPTZ := now() + (3650 || ' days')::interval;
  _current  TEXT;
BEGIN
  IF _target_user_id IS NULL THEN RETURN; END IF;

  SELECT plan INTO _current FROM public.user_credits WHERE user_id = _target_user_id;
  IF _current IS NOT NULL AND public.plan_rank(_current) >= public.plan_rank(_plan) THEN
    RETURN;
  END IF;

  SELECT max_daily_credits INTO _daily FROM public.ai_plan_limits WHERE plan = _plan;
  IF _daily IS NULL THEN _daily := 25; END IF;
  _allowance := public.monthly_credit_allowance(_plan);

  INSERT INTO public.user_credits (
    user_id, plan, max_daily_credits, credits_used_today, bonus_credits,
    plan_expires_at, last_reset_at, credits_used_month, month_reset_at)
  VALUES (
    _target_user_id, _plan, _daily, 0, _grant,
    _expiry, now(), 0, CASE WHEN _allowance > 0 THEN now() ELSE NULL END)
  ON CONFLICT (user_id) DO UPDATE
  SET plan = EXCLUDED.plan,
      max_daily_credits = EXCLUDED.max_daily_credits,
      bonus_credits = EXCLUDED.bonus_credits,
      credits_used_today = 0,
      plan_expires_at = EXCLUDED.plan_expires_at,
      last_reset_at = now(),
      credits_used_month = CASE WHEN _allowance > 0 THEN 0 ELSE user_credits.credits_used_month END,
      month_reset_at = CASE WHEN _allowance > 0 THEN now() ELSE user_credits.month_reset_at END,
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
  VALUES (_target_user_id, COALESCE(auth.uid(), _target_user_id), _grant,
    'School grant: Indus International School, Pune -> pro with '
      || _grant::text || ' credits for ' || _days::text || ' days');
END;
$function$;

REVOKE ALL ON FUNCTION public.grant_indus_pune_pro(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.grant_indus_pune_pro(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.grant_indus_pune_pro(uuid) FROM authenticated;

CREATE OR REPLACE FUNCTION public.tg_indus_pune_pro_grant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.high_school_name = 'Indus International School, Pune' THEN
    PERFORM public.grant_indus_pune_pro(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS indus_pune_pro_grant ON public.onboarding_data;
CREATE TRIGGER indus_pune_pro_grant
AFTER INSERT OR UPDATE OF high_school_name ON public.onboarding_data
FOR EACH ROW
EXECUTE FUNCTION public.tg_indus_pune_pro_grant();

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT DISTINCT user_id FROM public.onboarding_data
    WHERE high_school_name = 'Indus International School, Pune'
      AND user_id IS NOT NULL
  LOOP
    PERFORM public.grant_indus_pune_pro(r.user_id);
  END LOOP;
END $$;