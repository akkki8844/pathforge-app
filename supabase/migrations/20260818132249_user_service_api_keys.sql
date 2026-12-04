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
