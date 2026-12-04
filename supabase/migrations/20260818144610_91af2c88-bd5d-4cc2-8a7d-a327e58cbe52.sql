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

-- Bring-your-own-key storage for third-party services a user connects
-- themselves (starting with Composio). Pathforge holds no shared API key
-- for these — each user pastes their own in Settings, so their usage and
-- billing on that service is entirely theirs.
--
-- The raw key is never readable by the authenticated client, even by
-- accident: `api_key` is withheld at the column-privilege level (not just
-- RLS), so a client query that asks for it fails in Postgres itself rather
-- than depending on every call site remembering to leave it out. The client
-- can only ever see `key_last4` + `updated_at` — enough to show "a key is
-- saved, ending in 8f2a" — plus write a brand new value (which is the same
-- one-way exposure any password field has: you can set it, you can't read
-- it back).
CREATE TABLE public.user_service_api_keys (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  service text NOT NULL,
  api_key text NOT NULL,
  key_last4 text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, service)
);

ALTER TABLE public.user_service_api_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own api key metadata"
ON public.user_service_api_keys FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can save their own api key"
ON public.user_service_api_keys FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can replace their own api key"
ON public.user_service_api_keys FOR UPDATE TO authenticated
USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own api key"
ON public.user_service_api_keys FOR DELETE TO authenticated
USING (auth.uid() = user_id);

-- Column-level grants: `api_key` is deliberately excluded from every one of
-- these, including SELECT. service_role (edge functions) still gets it via
-- the ALL grant below, which is unaffected by column privileges.
GRANT SELECT (user_id, service, key_last4, created_at, updated_at)
  ON public.user_service_api_keys TO authenticated;
GRANT INSERT (user_id, service, api_key, key_last4)
  ON public.user_service_api_keys TO authenticated;
GRANT UPDATE (api_key, key_last4, updated_at)
  ON public.user_service_api_keys TO authenticated;
GRANT DELETE ON public.user_service_api_keys TO authenticated;
GRANT ALL ON public.user_service_api_keys TO service_role;

-- Cache the per-user Composio auth config id once created (see
-- composio-connect-init), so reconnecting or connecting a second toolkit
-- later doesn't call POST /auth_configs again for one already made.
ALTER TABLE public.user_composio_connections
  ADD COLUMN auth_config_id text;