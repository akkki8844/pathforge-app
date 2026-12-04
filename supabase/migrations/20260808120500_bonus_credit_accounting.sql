-- The credit meter has no way to know that a bonus credit was spent.
--
-- `get_credits` returns `bonus_credits` as a live BALANCE and nothing else, so
-- the client's only available arithmetic was:
--
--   totalCapacity = bonus + cap
--   totalUsed     = totalCapacity - (bonus + (cap - used))   -- = used
--
-- `bonus` cancels out. Spending a bonus credit shrinks the denominator and
-- leaves the numerator untouched, so the ring sits at 0% while a user with a
-- 500-credit coupon balance burns through it, then jumps the moment the plan
-- bucket is finally touched. That is the reported "meter is glitching".
--
-- Fixing it needs a baseline: how much of the bonus wallet has been spent in
-- the current window. Two candidate sources:
--
--   * `ai_usage_logs` — rejected. `tokens_used` is not a credit count. Three
--     edge functions (counselor-strategy, lor-strategy, lor-request-email)
--     write `aiJson.usage.total_tokens` into that same column, so summing it
--     yields five-digit "credit" totals. It is a polluted ledger.
--   * a counter on `user_credits`, written by the one function that actually
--     decrements the bonus wallet. Chosen: `consume_credits` is the only
--     spender and `refund_credit` the only un-spender, so there are exactly two
--     writers to keep in step, both defined here.
--
-- The counter is per-window, not lifetime: it resets alongside whichever bucket
-- governs the account, so the meter always reads "spent this period / available
-- this period". (A plan change mid-window does not reset it; the discrepancy is
-- bounded by one window and self-corrects on the next roll.)

ALTER TABLE public.user_credits
  ADD COLUMN IF NOT EXISTS bonus_credits_used INTEGER NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- Window roll: clear the bonus-spend counter with the governing bucket.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.roll_credit_windows(_user_id UUID)
RETURNS public.user_credits
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  r         public.user_credits;
  allowance INTEGER;
BEGIN
  SELECT * INTO r FROM public.user_credits WHERE user_id = _user_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  allowance := public.monthly_credit_allowance(r.plan);

  -- Daily window (free tier, and the fallback for anything unrecognised).
  IF EXTRACT(EPOCH FROM (now() - r.last_reset_at)) / 3600.0 >= 24 THEN
    UPDATE public.user_credits
      SET credits_used_today = 0,
          last_reset_at = now(),
          -- Only the governing window clears the bonus counter, or a paid
          -- account would have its meter zeroed every midnight.
          bonus_credits_used = CASE WHEN allowance > 0 THEN COALESCE(bonus_credits_used, 0) ELSE 0 END,
          updated_at = now()
      WHERE user_id = _user_id RETURNING * INTO r;
  END IF;

  IF allowance > 0 THEN
    IF r.month_reset_at IS NULL
       OR EXTRACT(EPOCH FROM (now() - r.month_reset_at)) / 86400.0 >= 30 THEN
      UPDATE public.user_credits
        SET credits_used_month = 0,
            month_reset_at = now(),
            bonus_credits_used = 0,
            updated_at = now()
        WHERE user_id = _user_id RETURNING * INTO r;
    END IF;
  END IF;

  RETURN r;
END;
$$;

-- ---------------------------------------------------------------------------
-- consume_credits: identical spend logic, plus the bonus counter.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- refund_credit: the inverse, including the counter. Unchanged otherwise.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- get_credits: expose the counter. Every existing key keeps its meaning, so
-- clients that don't read the new one are unaffected.
-- ---------------------------------------------------------------------------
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
    -- Bonus credits spent inside the CURRENT window. The client needs this to
    -- put a numerator on the meter; the balance alone cancels out of the ratio.
    'bonus_credits_used', GREATEST(0, COALESCE(r.bonus_credits_used, 0)),
    'last_reset_at', r.last_reset_at,
    'period', period,
    'period_reset_at', reset_at,
    'is_admin', false,
    'plan_expires_at', r.plan_expires_at,
    'free_plan_grant', r.free_plan_grant,
    'free_plan_grant_days', r.free_plan_grant_days
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_credits() TO authenticated;
GRANT EXECUTE ON FUNCTION public.consume_credits(integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.refund_credit() TO authenticated;

-- roll_credit_windows(uuid) is deliberately NOT granted to `authenticated`.
-- It takes an arbitrary _user_id, performs no authorisation check, and returns
-- the whole user_credits row, so an EXECUTE grant to a client role lets any
-- signed-in user read anyone else's plan, expiry and credit balance straight
-- past that table's RLS. It was granted to anon and PUBLIC in production until
-- 20260808120000_lock_down_email_queue_rpcs.sql revoked it; re-granting it here
-- would silently undo that fix.
--
-- Nothing legitimate needs the grant: its only callers -- consume_credits(),
-- refund_credit() and get_credits() -- are themselves SECURITY DEFINER, so they
-- execute as the function owner and reach it regardless of client-role ACLs.
-- CREATE OR REPLACE above preserves the existing (service_role-only) ACL.
REVOKE ALL ON FUNCTION public.roll_credit_windows(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.roll_credit_windows(UUID) TO service_role;
