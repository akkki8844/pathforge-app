-- Admin coupon management.
--
-- The admin UI wrote coupons straight through PostgREST against the
-- "Admins manage coupons" RLS policy. That works, but it means every rule about
-- what a valid coupon IS lives only in TypeScript: nothing stopped a coupon
-- being saved with plan_grant='max' and a NULL duration (which `redeem_coupon`
-- silently ignores — the user gets the credits and no plan), or with a
-- lowercase code that `upper(code) = _normalized` would then fail to match on
-- some paths, or with a negative usage limit.
--
-- These RPCs put the validation next to the data, and give the UI an edit path
-- and a per-coupon redeemer list, neither of which existed.

-- ---------------------------------------------------------------------------
-- 1. Create or update a coupon. `_id` NULL creates; otherwise updates in place.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_upsert_coupon(
  _code text,
  _credits integer DEFAULT 0,
  _plan_grant text DEFAULT NULL,
  _plan_grant_duration_days integer DEFAULT NULL,
  _usage_limit integer DEFAULT NULL,
  _expires_at timestamptz DEFAULT NULL,
  _notes text DEFAULT NULL,
  _is_active boolean DEFAULT true,
  _id uuid DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _normalized TEXT := upper(btrim(COALESCE(_code, '')));
  _plan       TEXT := NULLIF(lower(btrim(COALESCE(_plan_grant, ''))), '');
  _row        public.coupons;
  _clash      UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  IF length(_normalized) = 0 THEN
    RETURN json_build_object('success', false, 'error', 'A code is required');
  END IF;

  IF _normalized !~ '^[A-Z0-9._-]{3,32}$' THEN
    RETURN json_build_object('success', false, 'error',
      'Codes are 3-32 characters, letters, numbers, dot, dash or underscore only');
  END IF;

  IF COALESCE(_credits, 0) < 0 THEN
    RETURN json_build_object('success', false, 'error', 'Credits cannot be negative');
  END IF;

  IF _plan IS NOT NULL AND _plan NOT IN ('pro', 'max', 'enterprise') THEN
    RETURN json_build_object('success', false, 'error', 'Plan grant must be pro, max or enterprise');
  END IF;

  -- The exact shape `redeem_coupon` requires. Without both halves the plan
  -- grant is silently a no-op, which is how a "Max coupon" can hand out nothing.
  IF _plan IS NOT NULL AND COALESCE(_plan_grant_duration_days, 0) < 1 THEN
    RETURN json_build_object('success', false, 'error', 'A plan grant needs a duration of at least 1 day');
  END IF;

  IF _plan IS NULL AND COALESCE(_credits, 0) = 0 THEN
    RETURN json_build_object('success', false, 'error', 'A coupon must grant credits, a plan, or both');
  END IF;

  IF _usage_limit IS NOT NULL AND _usage_limit < 1 THEN
    RETURN json_build_object('success', false, 'error', 'Usage limit must be at least 1, or blank for unlimited');
  END IF;

  SELECT id INTO _clash FROM public.coupons
  WHERE upper(code) = _normalized AND (_id IS NULL OR id <> _id);
  IF _clash IS NOT NULL THEN
    RETURN json_build_object('success', false, 'error', 'That code already exists');
  END IF;

  IF _id IS NULL THEN
    INSERT INTO public.coupons (
      code, credits, plan_grant, plan_grant_duration_days,
      usage_limit, expires_at, notes, is_active, created_by
    )
    VALUES (
      _normalized, COALESCE(_credits, 0), _plan,
      CASE WHEN _plan IS NULL THEN NULL ELSE _plan_grant_duration_days END,
      _usage_limit, _expires_at, NULLIF(btrim(COALESCE(_notes, '')), ''),
      COALESCE(_is_active, true), auth.uid()
    )
    RETURNING * INTO _row;
  ELSE
    UPDATE public.coupons
    SET code = _normalized,
        credits = COALESCE(_credits, 0),
        plan_grant = _plan,
        plan_grant_duration_days = CASE WHEN _plan IS NULL THEN NULL ELSE _plan_grant_duration_days END,
        usage_limit = _usage_limit,
        expires_at = _expires_at,
        notes = NULLIF(btrim(COALESCE(_notes, '')), ''),
        is_active = COALESCE(_is_active, true),
        updated_at = now()
    WHERE id = _id
    RETURNING * INTO _row;

    IF _row.id IS NULL THEN
      RETURN json_build_object('success', false, 'error', 'Coupon not found');
    END IF;
  END IF;

  RETURN json_build_object('success', true, 'coupon', row_to_json(_row));
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_upsert_coupon(text, integer, text, integer, integer, timestamptz, text, boolean, uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_upsert_coupon(text, integer, text, integer, integer, timestamptz, text, boolean, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Deactivate / delete.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_coupon_active(_id uuid, _is_active boolean)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  UPDATE public.coupons SET is_active = COALESCE(_is_active, false), updated_at = now()
  WHERE id = _id;

  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Coupon not found');
  END IF;

  RETURN json_build_object('success', true, 'is_active', COALESCE(_is_active, false));
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_set_coupon_active(uuid, boolean) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_set_coupon_active(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_delete_coupon(_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE _code text;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  DELETE FROM public.coupons WHERE id = _id RETURNING code INTO _code;

  IF _code IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Coupon not found');
  END IF;

  -- coupon_redemptions is intentionally left alone: it is the audit trail for
  -- credits and plans that have already been handed out.
  RETURN json_build_object('success', true, 'code', _code);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_coupon(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_delete_coupon(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Stats, now carrying the plan-grant columns the admin table needs to show
--    what a coupon actually does, and a richer redemption feed.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_get_coupon_stats()
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE result JSON;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  SELECT json_build_object(
    'totals', json_build_object(
      'coupons_total',  (SELECT COUNT(*) FROM public.coupons),
      'coupons_active', (SELECT COUNT(*) FROM public.coupons
                         WHERE is_active = true AND (expires_at IS NULL OR expires_at > now())),
      'coupons_expired',(SELECT COUNT(*) FROM public.coupons
                         WHERE expires_at IS NOT NULL AND expires_at <= now()),
      'redemptions_total', (SELECT COUNT(*) FROM public.coupon_redemptions),
      'credits_distributed', (SELECT COALESCE(SUM(credits_granted), 0) FROM public.coupon_redemptions),
      'plans_granted', (
        SELECT COUNT(*) FROM public.coupon_redemptions cr
        JOIN public.coupons c ON upper(c.code) = upper(cr.code)
        WHERE c.plan_grant IS NOT NULL
      )
    ),
    'per_coupon', (
      SELECT COALESCE(json_agg(row_to_json(c)), '[]'::json) FROM (
        SELECT
          c.id, c.code, c.credits, c.usage_limit, c.times_used, c.is_active,
          c.expires_at, c.created_at, c.notes,
          c.plan_grant, c.plan_grant_duration_days,
          (SELECT COALESCE(SUM(cr.credits_granted), 0)
             FROM public.coupon_redemptions cr WHERE upper(cr.code) = upper(c.code)) AS credits_distributed,
          (SELECT COUNT(*) FROM public.coupon_redemptions cr
             WHERE upper(cr.code) = upper(c.code)) AS redemptions,
          (SELECT MAX(cr.redeemed_at) FROM public.coupon_redemptions cr
             WHERE upper(cr.code) = upper(c.code)) AS last_redeemed_at
        FROM public.coupons c
        ORDER BY c.created_at DESC
      ) c
    ),
    'recent_redemptions', (
      SELECT COALESCE(json_agg(row_to_json(r)), '[]'::json) FROM (
        SELECT cr.code, cr.credits_granted, cr.redeemed_at,
               p.email, p.full_name, p.username,
               co.plan_grant, co.plan_grant_duration_days,
               uc.plan AS current_plan, uc.plan_expires_at AS current_plan_expires_at
        FROM public.coupon_redemptions cr
        LEFT JOIN public.profiles p ON p.user_id = cr.user_id
        LEFT JOIN public.coupons co ON upper(co.code) = upper(cr.code)
        LEFT JOIN public.user_credits uc ON uc.user_id = cr.user_id
        ORDER BY cr.redeemed_at DESC
        LIMIT 50
      ) r
    )
  ) INTO result;

  RETURN result;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_get_coupon_stats() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_get_coupon_stats() TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Who redeemed one specific code, and what they ended up on. This is the
--    question an admin actually asks when a student says "my coupon didn't
--    work" — the stats feed alone can't answer it past the 50 most recent.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_list_coupon_redemptions(
  _code text DEFAULT NULL,
  _limit integer DEFAULT 200
)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _normalized TEXT := NULLIF(upper(btrim(COALESCE(_code, ''))), '');
  result JSON;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Access denied: Admin role required';
  END IF;

  SELECT COALESCE(json_agg(row_to_json(r)), '[]'::json) INTO result FROM (
    SELECT cr.user_id, cr.code, cr.credits_granted, cr.redeemed_at,
           p.email, p.full_name, p.username,
           co.plan_grant, co.plan_grant_duration_days,
           uc.plan AS current_plan, uc.plan_expires_at AS current_plan_expires_at,
           uc.free_plan_grant AS pending_plan_grant
    FROM public.coupon_redemptions cr
    LEFT JOIN public.profiles p ON p.user_id = cr.user_id
    LEFT JOIN public.coupons co ON upper(co.code) = upper(cr.code)
    LEFT JOIN public.user_credits uc ON uc.user_id = cr.user_id
    WHERE _normalized IS NULL OR upper(cr.code) = _normalized
    ORDER BY cr.redeemed_at DESC
    LIMIT GREATEST(1, LEAST(COALESCE(_limit, 200), 1000))
  ) r;

  RETURN result;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_list_coupon_redemptions(text, integer) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.admin_list_coupon_redemptions(text, integer) TO authenticated;
