CREATE TABLE public.github_oauth_states (
  state text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  redirect_to text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes')
);

GRANT SELECT, INSERT, DELETE ON public.github_oauth_states TO authenticated;
GRANT ALL ON public.github_oauth_states TO service_role;

ALTER TABLE public.github_oauth_states ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their own github oauth states"
ON public.github_oauth_states FOR ALL TO authenticated
USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.user_github_connections (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  access_token text NOT NULL,
  refresh_token text,
  token_expires_at timestamptz,
  scope text,
  github_login text,
  github_avatar_url text,
  github_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, DELETE ON public.user_github_connections TO authenticated;
GRANT ALL ON public.user_github_connections TO service_role;

ALTER TABLE public.user_github_connections ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own github connection"
ON public.user_github_connections FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own github connection"
ON public.user_github_connections FOR DELETE TO authenticated
USING (auth.uid() = user_id);