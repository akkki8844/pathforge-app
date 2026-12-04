-- 1. user_github_connections: writes are service-role only (OAuth edge functions).
REVOKE INSERT, UPDATE, TRUNCATE, REFERENCES, TRIGGER ON public.user_github_connections FROM authenticated;

-- Column-level SELECT: never expose OAuth tokens to the client.
REVOKE SELECT ON public.user_github_connections FROM authenticated;
GRANT SELECT (user_id, scope, github_login, github_avatar_url, github_name, created_at, updated_at)
  ON public.user_github_connections TO authenticated;

GRANT DELETE ON public.user_github_connections TO authenticated;
GRANT ALL ON public.user_github_connections TO service_role;

-- Explicit deny-by-default documentation policies (no owner INSERT/UPDATE allowed).
DROP POLICY IF EXISTS "No client inserts on github connections" ON public.user_github_connections;
CREATE POLICY "No client inserts on github connections"
  ON public.user_github_connections FOR INSERT TO authenticated, anon
  WITH CHECK (false);

DROP POLICY IF EXISTS "No client updates on github connections" ON public.user_github_connections;
CREATE POLICY "No client updates on github connections"
  ON public.user_github_connections FOR UPDATE TO authenticated, anon
  USING (false) WITH CHECK (false);

-- 2. email_send_state: internal operational config, server-side only.
REVOKE ALL ON public.email_send_state FROM authenticated;
REVOKE ALL ON public.email_send_state FROM anon;
GRANT ALL ON public.email_send_state TO service_role;