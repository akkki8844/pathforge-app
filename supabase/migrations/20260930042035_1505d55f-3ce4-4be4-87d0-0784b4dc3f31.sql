CREATE OR REPLACE FUNCTION public.get_recommender_invite(_token text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  _row public.recommender_invites%ROWTYPE;
  _student_name text;
BEGIN
  SELECT * INTO _row
  FROM public.recommender_invites
  WHERE token = _token;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  -- Revoked or expired invites must behave exactly like unknown tokens:
  -- returning student details for them would keep access alive after removal.
  IF _row.status = 'revoked' OR (_row.expires_at IS NOT NULL AND _row.expires_at < now()) THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT COALESCE(NULLIF(TRIM(p.full_name), ''), 'A student')
  INTO _student_name
  FROM public.profiles p
  WHERE p.user_id = _row.user_id;

  RETURN jsonb_build_object(
    'found', true,
    'student_name', COALESCE(_student_name, 'A student'),
    'recommender_name', _row.recommender_name,
    'recommender_email', _row.recommender_email,
    'relationship', _row.relationship,
    'status', _row.status,
    'expires_at', _row.expires_at,
    'submitted_at', _row.submitted_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_recommender_invite(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_recommender_invite(text) TO service_role;