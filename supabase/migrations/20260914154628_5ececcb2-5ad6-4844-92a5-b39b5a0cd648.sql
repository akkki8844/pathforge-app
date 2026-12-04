DROP FUNCTION IF EXISTS public.resolve_user_id_by_email(text);

CREATE OR REPLACE FUNCTION public.invite_event_guest_by_email(_event_id uuid, _email text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _caller uuid := auth.uid();
  _invitee uuid;
BEGIN
  IF _caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.routine_events
    WHERE id = _event_id AND user_id = _caller
  ) THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  SELECT p.user_id
    INTO _invitee
  FROM public.profiles p
  WHERE lower(p.email) = lower(btrim(_email))
    AND p.user_id <> _caller
    AND public.comms_can_reach(p.user_id, _caller)
  LIMIT 1;

  IF _invitee IS NOT NULL THEN
    INSERT INTO public.routine_event_guests (
      event_id,
      inviter_id,
      invitee_id,
      invitee_email
    ) VALUES (
      _event_id,
      _caller,
      _invitee,
      lower(btrim(_email))
    )
    ON CONFLICT (event_id, invitee_id) DO NOTHING;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.invite_event_guest_by_email(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_event_guest_by_email(uuid, text) TO authenticated;