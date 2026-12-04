-- Reminder delivery: one preference surface, one dedup ledger, two channels.
ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS notify_activities boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS reminder_channel text NOT NULL DEFAULT 'both';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'user_preferences_reminder_channel_check'
  ) THEN
    ALTER TABLE public.user_preferences
      ADD CONSTRAINT user_preferences_reminder_channel_check
      CHECK (reminder_channel IN ('email', 'in_app', 'both', 'off'));
  END IF;
END $$;

COMMENT ON COLUMN public.user_preferences.notify_activities IS
  'Whether planner/activity reminders may be sent at all. Separate from notify_deadlines, which governs Routine deadlines and LOR due dates.';
COMMENT ON COLUMN public.user_preferences.reminder_channel IS
  'How reminders reach this student: email, in_app (notification bell), both, or off. Enforced server-side in _shared/reminder-delivery.ts -- a preference the sender ignores is worse than no preference.';

CREATE TABLE IF NOT EXISTS public.reminder_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reminder_type text NOT NULL,
  dedup_key text NOT NULL,
  channels text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reminder_deliveries_unique UNIQUE (user_id, reminder_type, dedup_key)
);

GRANT SELECT ON public.reminder_deliveries TO authenticated;
GRANT ALL ON public.reminder_deliveries TO service_role;

CREATE INDEX IF NOT EXISTS idx_reminder_deliveries_user_created
  ON public.reminder_deliveries (user_id, created_at DESC);

ALTER TABLE public.reminder_deliveries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users view own reminder deliveries" ON public.reminder_deliveries;
CREATE POLICY "Users view own reminder deliveries"
  ON public.reminder_deliveries FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

COMMENT ON TABLE public.reminder_deliveries IS
  'Claim-before-send ledger for reminder senders that lack a dedicated one. A row exists because a reminder was CLAIMED; senders delete it again when delivery fails, so a transient mail error cannot permanently swallow a reminder.';

CREATE OR REPLACE FUNCTION public.prune_reminder_deliveries()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  removed integer;
BEGIN
  DELETE FROM public.reminder_deliveries
  WHERE created_at < now() - interval '90 days';
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.prune_reminder_deliveries() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prune_reminder_deliveries() FROM anon, authenticated;