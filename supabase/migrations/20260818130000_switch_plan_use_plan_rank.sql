-- switch_plan() computed _current_rank with its own hardcoded CASE instead of
-- the shared public.plan_rank()/normalize_plan() every other ranking
-- function uses (monthly_credit_allowance, redeem_coupon's guard, and now
-- apply_subscription_credits' downgrade guard all route through it). If
-- user_credits.plan ever holds a suffixed/legacy variant (e.g.
-- 'pro_monthly') that normalize_plan() knows how to fold to 'pro' but this
-- CASE didn't, _current_rank fell to the ELSE 0 branch -- ranking a paying
-- user as free and letting a same-or-lower "downgrade" request through
-- unchecked. No live data currently hits this (plans are already stored
-- normalized), but it's a latent correctness/consistency gap. Route through
-- plan_rank() so this function can't drift from the others again.
CREATE OR REPLACE FUNCTION public.switch_plan(_target_plan text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid UUID := auth.uid();
  _current TEXT;
  _current_rank INT;
  _target_rank INT;
  _has_paid_sub BOOLEAN;
BEGIN
  IF _uid IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  IF _target_plan NOT IN ('free', 'pro', 'max') THEN
    RETURN json_build_object('success', false, 'error', 'Not a valid plan');
  END IF;

  SELECT plan INTO _current FROM public.user_credits WHERE user_id = _uid;
  _current := COALESCE(_current, 'free');

  _current_rank := public.plan_rank(_current);
  _target_rank  := public.plan_rank(_target_plan);

  IF _target_rank >= _current_rank THEN
    RETURN json_build_object('success', false, 'error', 'Redeem a coupon or upgrade to move to a higher plan');
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.subscriptions
    WHERE user_id = _uid
      AND status IN ('active', 'trialing')
      AND (current_period_end IS NULL OR current_period_end > now())
  ) INTO _has_paid_sub;

  IF _has_paid_sub THEN
    RETURN json_build_object('success', false, 'error', 'You have an active subscription — cancel it from Manage Subscription first');
  END IF;

  UPDATE public.user_credits
  SET plan = _target_plan,
      plan_expires_at = CASE WHEN _target_plan = 'free' THEN NULL ELSE plan_expires_at END,
      credits_used_month = 0,
      month_reset_at = now(),
      updated_at = now()
  WHERE user_id = _uid;

  RETURN json_build_object('success', true, 'plan', _target_plan);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.switch_plan(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.switch_plan(text) TO authenticated;
