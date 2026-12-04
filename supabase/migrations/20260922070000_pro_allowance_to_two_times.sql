-- Pro's monthly allowance drops from 250 to 180 (exactly 2x the free daily
-- allowance's monthly equivalent: 3/day * 30 = 90, so 2 * 90 = 180), to match
-- Pro's new price of $4/month. Max is untouched: 750 already rounds to "About
-- 8x" against the same 90-unit baseline, and its price is changing (to
-- $12/month) without its allowance changing.
--
-- This function is the enforcement side. src/lib/plans.ts is the display
-- side and must carry the same number in PLANS['pro'].allowanceUnits — the
-- file's own header comment says so, and the two must never drift apart.
CREATE OR REPLACE FUNCTION public.monthly_credit_allowance(_plan text)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE public.normalize_plan(_plan)
    WHEN 'pro'        THEN 180
    WHEN 'max'        THEN 750
    WHEN 'enterprise' THEN 750
    WHEN 'admin'      THEN 750
    -- 0 means "no monthly bucket, use the daily limit" — free only.
    ELSE 0
  END;
$function$;
