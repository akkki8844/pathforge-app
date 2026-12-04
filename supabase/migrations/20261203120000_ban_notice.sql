-- Ban notice: tell a banned person why they were banned.
--
-- Bans are Supabase Auth bans (auth.users.banned_until, set by the
-- admin-ban-user edge function), so a banned person never gets a session and
-- cannot read anything under RLS. The cause is kept in
-- auth.users.raw_app_meta_data ->> 'ban_reason' (only the service role can
-- write app metadata).
--
-- ban_notice() returns that cause to the person themselves: it answers only
-- when the email and password match a currently banned account, so it tells a
-- stranger nothing (not even whether an account exists). For a banned account
-- with no recorded cause it returns an empty string; otherwise NULL.

CREATE OR REPLACE FUNCTION public.ban_notice(_email text, _password text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  _reason text;
BEGIN
  IF _email IS NULL OR _password IS NULL OR length(_password) > 200 THEN
    RETURN NULL;
  END IF;

  SELECT coalesce(u.raw_app_meta_data ->> 'ban_reason', '')
    INTO _reason
    FROM auth.users u
   WHERE lower(u.email) = lower(trim(_email))
     AND u.banned_until IS NOT NULL
     AND u.banned_until > now()
     AND u.encrypted_password IS NOT NULL
     AND u.encrypted_password = extensions.crypt(_password, u.encrypted_password)
   LIMIT 1;

  RETURN _reason;
END;
$$;

REVOKE ALL ON FUNCTION public.ban_notice(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ban_notice(text, text) TO anon, authenticated;
