DROP FUNCTION IF EXISTS public.comms_search_people(text, integer);

CREATE FUNCTION public.comms_search_people(_query text, _limit integer DEFAULT 20)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  username text,
  avatar_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.full_name, p.username, p.avatar_url
  FROM public.profiles p
  JOIN auth.users au ON au.id = p.user_id
  WHERE auth.uid() IS NOT NULL
    AND length(btrim(coalesce(_query, ''))) >= 2
    AND p.user_id <> auth.uid()
    AND COALESCE(p.is_vc, false) = false
    AND (
      lower(coalesce(p.username, ''))  LIKE '%' || lower(btrim(_query)) || '%'
      OR lower(coalesce(p.full_name, '')) LIKE '%' || lower(btrim(_query)) || '%'
      OR lower(au.email) = lower(btrim(_query))
    )
    AND public.comms_can_reach(p.user_id, auth.uid())
  ORDER BY
    (lower(coalesce(p.username, '')) LIKE lower(btrim(_query)) || '%') DESC,
    lower(coalesce(p.full_name, p.username, '')) ASC
  LIMIT GREATEST(1, LEAST(coalesce(_limit, 20), 50));
$$;

REVOKE ALL ON FUNCTION public.comms_search_people(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.comms_search_people(text, integer) TO authenticated, service_role;