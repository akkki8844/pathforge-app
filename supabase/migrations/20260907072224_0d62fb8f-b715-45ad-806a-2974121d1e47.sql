DROP POLICY IF EXISTS "Users can insert their own credits with defaults only" ON public.user_credits;

CREATE POLICY "Users can insert their own credits with defaults only"
ON public.user_credits
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND plan = 'free'::text
  AND max_daily_credits = 3
  AND credits_used_today = 0
  AND bonus_credits = 0
  AND credits_used_month = 0
  AND bonus_credits_used = 0
  AND plan_expires_at IS NULL
  AND month_reset_at IS NULL
  AND free_plan_grant IS NULL
  AND free_plan_grant_days IS NULL
);