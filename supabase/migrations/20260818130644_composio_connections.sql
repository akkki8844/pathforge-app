-- Composio connector: lets a user link an external account (starting with
-- Gmail) through Composio's managed OAuth so the Advisor can later act on
-- their behalf (e.g. sending email). Mirrors the github_oauth_states /
-- user_github_connections pair exactly: a short-lived, single-use state row
-- carries the callback back to the right user, and the connection row is
-- the durable "are we connected" record the Settings UI reads.
--
-- status/connected_account_id/account_email are never writable by the
-- authenticated client — only service-role edge functions set them, after
-- actually verifying the connection with Composio. A user can see and
-- delete their own row (disconnect), but cannot self-grant "connected".
CREATE TABLE public.composio_oauth_states (
  state text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  toolkit text NOT NULL,
  connected_account_id text NOT NULL,
  redirect_to text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes')
);

GRANT ALL ON public.composio_oauth_states TO service_role;

ALTER TABLE public.composio_oauth_states ENABLE ROW LEVEL SECURITY;
-- No policies for `authenticated` — this table is only ever touched by the
-- service-role client inside composio-connect-init / composio-oauth-callback.

CREATE TABLE public.user_composio_connections (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  toolkit text NOT NULL DEFAULT 'gmail',
  connected_account_id text NOT NULL,
  status text NOT NULL DEFAULT 'INITIATED',
  account_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, DELETE ON public.user_composio_connections TO authenticated;
GRANT ALL ON public.user_composio_connections TO service_role;

ALTER TABLE public.user_composio_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own composio connection"
ON public.user_composio_connections FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own composio connection"
ON public.user_composio_connections FOR DELETE TO authenticated
USING (auth.uid() = user_id);
