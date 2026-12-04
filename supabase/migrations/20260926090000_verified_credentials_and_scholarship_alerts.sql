-- Verified credentials (Credly) and scholarship alerts.
--
-- 1. verified_credentials
--    Badges a student has linked from Credly. Every row is written by the
--    `credly-verify` edge function after it has fetched the badge's Open Badges
--    2.0 assertion from Credly's hosted-verification endpoint, so a row here
--    means "Credly says this badge exists and has not been revoked". Students
--    can read, re-categorise and delete their own rows, but cannot insert or
--    edit the verified fields: there is no INSERT policy, and the UPDATE policy
--    is limited by a trigger to the two fields that are the student's to set.
--
-- 2. scholarship_alert_prefs / scholarship_alerts
--    Opt-in alerts for new or niche scholarships matching a student's major,
--    courses and country. The `scholarship-alerts` edge function finds them
--    and writes both the alert row and a bell notification.

CREATE TABLE IF NOT EXISTS public.verified_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'credly' CHECK (source IN ('credly')),
  -- The assertion id on the source platform (Credly's badge uuid).
  external_id text NOT NULL,
  badge_url text NOT NULL,
  name text NOT NULL,
  description text,
  image_url text,
  issuer_name text,
  issuer_url text,
  criteria_url text,
  skills text[] NOT NULL DEFAULT '{}',
  issued_on date,
  expires_on date,
  earner_name text,
  -- True when the assertion's hashed recipient is this account's email.
  recipient_email_match boolean NOT NULL DEFAULT false,
  -- True when the name Credly shows on the badge matches this account's name.
  recipient_name_match boolean NOT NULL DEFAULT false,
  revoked boolean NOT NULL DEFAULT false,
  -- 'competition' covers olympiads; 'test' covers SAT/ACT/AP/IELTS and the like.
  category text NOT NULL DEFAULT 'certification'
    CHECK (category IN ('competition', 'test', 'certification', 'course', 'other')),
  -- Optional free-text link to an activity or test on the student's file.
  linked_to text,
  verified_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, source, external_id)
);

CREATE INDEX IF NOT EXISTS idx_verified_credentials_user
  ON public.verified_credentials (user_id, category, issued_on DESC);

ALTER TABLE public.verified_credentials ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own credentials"
  ON public.verified_credentials FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users update own credential labels"
  ON public.verified_credentials FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users delete own credentials"
  ON public.verified_credentials FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- Counsellors see the credentials of students they are linked to, the same
-- way they see the rest of the student's file.
CREATE POLICY "Counsellors read linked student credentials"
  ON public.verified_credentials FOR SELECT
  TO authenticated
  USING (public.teacher_can_view_student(auth.uid(), user_id));

-- A student may relabel a credential (category, linked_to) but never touch
-- what Credly verified. Anything else in an UPDATE from a signed-in user is
-- reset to the stored value. The service role (the edge function) is exempt.
CREATE OR REPLACE FUNCTION public.verified_credentials_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;
  NEW.user_id := OLD.user_id;
  NEW.source := OLD.source;
  NEW.external_id := OLD.external_id;
  NEW.badge_url := OLD.badge_url;
  NEW.name := OLD.name;
  NEW.description := OLD.description;
  NEW.image_url := OLD.image_url;
  NEW.issuer_name := OLD.issuer_name;
  NEW.issuer_url := OLD.issuer_url;
  NEW.criteria_url := OLD.criteria_url;
  NEW.skills := OLD.skills;
  NEW.issued_on := OLD.issued_on;
  NEW.expires_on := OLD.expires_on;
  NEW.earner_name := OLD.earner_name;
  NEW.recipient_email_match := OLD.recipient_email_match;
  NEW.recipient_name_match := OLD.recipient_name_match;
  NEW.revoked := OLD.revoked;
  NEW.verified_at := OLD.verified_at;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS verified_credentials_guard ON public.verified_credentials;
CREATE TRIGGER verified_credentials_guard
  BEFORE UPDATE ON public.verified_credentials
  FOR EACH ROW EXECUTE FUNCTION public.verified_credentials_guard();

-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.scholarship_alert_prefs (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  -- Fields to watch. Defaults to the intended major at the time of opting in.
  fields text[] NOT NULL DEFAULT '{}',
  -- Courses the student takes (AP/IB/A-level subjects), used as extra terms.
  courses text[] NOT NULL DEFAULT '{}',
  country text,
  last_run_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.scholarship_alert_prefs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own alert prefs"
  ON public.scholarship_alert_prefs FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.scholarship_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Normalised name + host, so the same award found twice alerts once.
  dedupe_key text NOT NULL,
  name text NOT NULL,
  provider text,
  amount text,
  deadline date,
  url text NOT NULL,
  summary text,
  match_reason text,
  seen_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_scholarship_alerts_user
  ON public.scholarship_alerts (user_id, created_at DESC);

ALTER TABLE public.scholarship_alerts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read own scholarship alerts"
  ON public.scholarship_alerts FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users update own scholarship alerts"
  ON public.scholarship_alerts FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users delete own scholarship alerts"
  ON public.scholarship_alerts FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());
