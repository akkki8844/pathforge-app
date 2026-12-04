-- One connector row per (user, toolkit) instead of one per user.
ALTER TABLE public.user_composio_connections
  DROP CONSTRAINT user_composio_connections_pkey;

ALTER TABLE public.user_composio_connections
  ADD CONSTRAINT user_composio_connections_pkey PRIMARY KEY (user_id, toolkit);

-- The pgmq-based email queue was replaced by managed email delivery; the
-- healthcheck that still probes pgmq.q_auth_emails errors every 15 minutes.
SELECT cron.unschedule('email-infra-healthcheck')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'email-infra-healthcheck');

DROP FUNCTION IF EXISTS public.email_infra_healthcheck();