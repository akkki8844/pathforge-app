CREATE TABLE IF NOT EXISTS public.email_infra_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  check_name text NOT NULL,
  severity text NOT NULL DEFAULT 'warning',
  detail text NOT NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.email_infra_alerts TO authenticated;
GRANT ALL ON public.email_infra_alerts TO service_role;

ALTER TABLE public.email_infra_alerts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view email infra alerts" ON public.email_infra_alerts;
CREATE POLICY "Admins can view email infra alerts"
  ON public.email_infra_alerts
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE INDEX IF NOT EXISTS email_infra_alerts_created_at_idx
  ON public.email_infra_alerts (created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS email_infra_alerts_open_unique
  ON public.email_infra_alerts (check_name) WHERE resolved_at IS NULL;

CREATE OR REPLACE FUNCTION public.email_infra_healthcheck()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _findings jsonb := '[]'::jsonb;
  _queued bigint;
  _stuck bigint;
  _retry timestamptz;
  _dlq_recent bigint;
  _has_cron boolean;
BEGIN
  SELECT (SELECT count(*) FROM pgmq.q_auth_emails)
       + (SELECT count(*) FROM pgmq.q_transactional_emails)
    INTO _queued;

  SELECT (SELECT count(*) FROM pgmq.q_auth_emails WHERE enqueued_at < now() - interval '10 minutes')
       + (SELECT count(*) FROM pgmq.q_transactional_emails WHERE enqueued_at < now() - interval '10 minutes')
    INTO _stuck;

  SELECT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'process-email-queue') INTO _has_cron;
  SELECT retry_after_until FROM public.email_send_state WHERE id = 1 INTO _retry;

  SELECT count(*) FROM public.email_send_log
    WHERE status = 'dlq' AND created_at > now() - interval '1 hour'
    INTO _dlq_recent;

  IF _queued > 0 AND NOT _has_cron THEN
    _findings := _findings || jsonb_build_object(
      'check', 'cron_missing',
      'detail', format('%s message(s) queued but no process-email-queue cron job exists', _queued));
    BEGIN
      PERFORM cron.schedule('process-email-queue', '5 seconds',
        $cron$ SELECT public.email_queue_dispatch(); $cron$);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;

  IF _stuck > 0 THEN
    _findings := _findings || jsonb_build_object(
      'check', 'queue_stuck',
      'detail', format('%s message(s) queued longer than 10 minutes', _stuck));
  END IF;

  IF _retry IS NOT NULL AND _retry > now() + interval '30 minutes' THEN
    _findings := _findings || jsonb_build_object(
      'check', 'retry_after_stuck',
      'detail', format('email_send_state.retry_after_until is %s', _retry));
    UPDATE public.email_send_state SET retry_after_until = NULL WHERE id = 1;
  END IF;

  IF _dlq_recent > 0 THEN
    _findings := _findings || jsonb_build_object(
      'check', 'dlq_growth',
      'detail', format('%s email(s) dead-lettered in the last hour', _dlq_recent));
  END IF;

  INSERT INTO public.email_infra_alerts (check_name, detail)
  SELECT f->>'check', f->>'detail'
  FROM jsonb_array_elements(_findings) f
  ON CONFLICT (check_name) WHERE resolved_at IS NULL DO NOTHING;

  UPDATE public.email_infra_alerts
  SET resolved_at = now()
  WHERE resolved_at IS NULL
    AND check_name NOT IN (
      SELECT f->>'check' FROM jsonb_array_elements(_findings) f
    );

  RETURN jsonb_build_object(
    'queued', _queued,
    'stuck', _stuck,
    'cron_present', _has_cron,
    'retry_after_until', _retry,
    'dlq_last_hour', _dlq_recent,
    'findings', _findings
  );
END;
$$;

REVOKE ALL ON FUNCTION public.email_infra_healthcheck() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_infra_healthcheck() TO service_role;