ALTER TABLE public.github_oauth_states
  ALTER COLUMN user_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'connect';

ALTER TABLE public.github_oauth_states
  ADD CONSTRAINT github_oauth_states_mode_check CHECK (mode IN ('connect', 'signin'));