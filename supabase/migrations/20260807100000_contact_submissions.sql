-- Durable storage for public contact-form submissions.
--
-- Contact.tsx sent its message straight to `send-transactional-email` from the
-- browser. That function is service-role-only by design (it can send any
-- template to any address, so exposing it to the browser would make it an open
-- phishing relay), and it is not in config.toml's verify_jwt=false list -- so an
-- unauthenticated visitor's request was rejected at the gateway before the
-- function even ran. Nothing was ever sent, and nothing was ever stored: every
-- message submitted through /contact was lost.
--
-- The enterprise and feedback forms at least wrote a row first
-- (enterprise_inquiries / admin_feedback) so those messages survived -- only
-- their notification email failed. Contact had no such fallback, so it gets a
-- table of its own here. The row is written by the new `public-contact` edge
-- function BEFORE either email is attempted, so a mail outage can no longer
-- destroy a customer's message.

-- All three public forms log here, not just /contact. Enterprise and feedback
-- keep writing their own domain rows from the browser (enterprise_inquiries,
-- admin_feedback) -- this table additionally records the notification attempt,
-- and gives the three of them a single surface to rate-limit against.
CREATE TABLE IF NOT EXISTS public.contact_submissions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind         text NOT NULL DEFAULT 'contact'
                 CHECK (kind IN ('contact','enterprise','feedback')),
  -- Nullable because feedback carries neither: the widget collects a message
  -- and, optionally, a reply-to address.
  name         text,
  subject      text,
  -- Also nullable: the feedback widget accepts an anonymous guest note.
  email        text,
  message      text NOT NULL,
  -- Set when the sender happened to be signed in. Nullable, and ON DELETE SET
  -- NULL rather than CASCADE: a support thread is a business record and must
  -- outlive the account, same reasoning as email_campaigns.created_by.
  user_id      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- Salted hash, never the address itself -- enough to rate-limit a source
  -- without storing an identifier we have no reason to keep.
  ip_hash      text,
  user_agent   text,
  email_status text NOT NULL DEFAULT 'pending'
                 CHECK (email_status IN ('pending','sent','failed')),
  email_error  text,
  handled_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.contact_submissions ENABLE ROW LEVEL SECURITY;

-- Writes come only from the edge function's service-role client, which bypasses
-- RLS. anon and authenticated get no policy at all, so they are denied by
-- default -- the browser must go through the validated, rate-limited function.
CREATE POLICY "Admins read contact submissions"
  ON public.contact_submissions FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admins update contact submissions"
  ON public.contact_submissions FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT, UPDATE ON public.contact_submissions TO authenticated;
GRANT ALL ON public.contact_submissions TO service_role;

CREATE INDEX contact_submissions_created_idx
  ON public.contact_submissions (created_at DESC);

-- Supports the rate-limit lookup: "how many from this source in the last hour".
CREATE INDEX contact_submissions_ip_recent_idx
  ON public.contact_submissions (ip_hash, created_at DESC)
  WHERE ip_hash IS NOT NULL;
