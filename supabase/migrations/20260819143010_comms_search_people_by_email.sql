-- Outlook-style "To:" search for New Chat: matching on email as well as
-- name/username, and returning the email alongside the name so the picker
-- can show "Name <email@...>" the way a mail client's address field does.
--
-- Still routed through `comms_can_reach` (20260819041321) — matching by email
-- is a second lookup key, not a bypass of "you already share a school, class,
-- team or conversation with this person." This is a platform used by minors;
-- an unrestricted email-lookup-to-DM primitive would let a student plug in any
-- address (or brute-force common ones) and open a thread with a stranger, which
-- is the exact hole that migration closed. Returning email here is a much
-- smaller step than that: it is only ever shown for people the caller could
-- already find and message by name.
DROP FUNCTION IF EXISTS public.comms_search_people(text, integer);

CREATE OR REPLACE FUNCTION public.comms_search_people(
  _query text,
  _limit integer DEFAULT 20
)
RETURNS TABLE (
  user_id    uuid,
  full_name  text,
  username   text,
  avatar_url text,
  email      text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.full_name, p.username, p.avatar_url, au.email
  FROM public.profiles p
  JOIN auth.users au ON au.id = p.user_id
  WHERE auth.uid() IS NOT NULL
    AND length(btrim(coalesce(_query, ''))) >= 2
    AND p.user_id <> auth.uid()
    AND COALESCE(p.is_vc, false) = false
    AND (
      lower(coalesce(p.username, ''))  LIKE '%' || lower(btrim(_query)) || '%'
      OR lower(coalesce(p.full_name, '')) LIKE '%' || lower(btrim(_query)) || '%'
      OR lower(au.email) LIKE '%' || lower(btrim(_query)) || '%'
    )
    AND public.comms_can_reach(p.user_id, auth.uid())
  ORDER BY
    (lower(coalesce(p.username, '')) LIKE lower(btrim(_query)) || '%') DESC,
    lower(coalesce(p.full_name, p.username, '')) ASC
  LIMIT GREATEST(1, LEAST(coalesce(_limit, 20), 50));
$$;

REVOKE EXECUTE ON FUNCTION public.comms_search_people(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.comms_search_people(text, integer) TO authenticated;

COMMENT ON FUNCTION public.comms_search_people(text, integer) IS
  'People search for New Chat and team invites. Matches username, full name and email, requires 2+ characters, and filters every candidate through comms_can_reach. Returns email only for candidates the caller is already allowed to reach.';
