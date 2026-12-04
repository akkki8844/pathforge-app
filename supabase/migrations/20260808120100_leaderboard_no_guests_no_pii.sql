-- Leaderboard: stop leaking email addresses, and stop listing guest accounts.
--
-- Live state before this migration (verified against production, not against
-- this folder — the two had drifted):
--
--   * `display_name` fell back to `split_part(profiles.email, '@', 1)`, so 66
--     non-guest students had the local part of their real email address printed
--     on a leaderboard every other student can read. That is a PII leak, not a
--     cosmetic problem.
--   * 21 of 97 profiles are anonymous/guest sessions (`auth.users.is_anonymous`).
--     They were ranked alongside real students, which is meaningless — a guest
--     session is disposable and its "rank" belongs to nobody.
--   * `JourneyLeaderboard.tsx` already tests display names against
--     /^Student-[A-Z0-9]{4}$/ to offer "set a real display name". The comment
--     there claimed the backend produced that shape. It did not. It does now.
--
-- The signature and the returned column list are deliberately unchanged so the
-- existing frontend keeps working without a redeploy.
--
-- Naming precedence is username -> full_name -> a stable pseudonymous handle
-- derived from md5(user_id). md5 rather than a raw substring of the uuid so the
-- handle can't be used to probe for a user id prefix.

CREATE OR REPLACE FUNCTION public.get_journey_leaderboard(
  scope text DEFAULT 'global'::text,
  limit_count integer DEFAULT 1000
)
RETURNS TABLE(
  rank integer,
  display_name text,
  grade text,
  school_name text,
  diamonds integer,
  streak integer,
  hearts integer,
  is_me boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid UUID := auth.uid();
  my_school UUID;
  my_grade TEXT;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'auth required'; END IF;

  SELECT od.school_id, od.grade INTO my_school, my_grade
  FROM public.onboarding_data od
  WHERE od.user_id = uid;

  RETURN QUERY
  WITH base AS (
    SELECT
      p.user_id,
      -- Never fall back to email. A student who has set neither a username nor
      -- a full name gets a stable, non-identifying handle instead.
      COALESCE(
        NULLIF(btrim(p.username), ''),
        NULLIF(btrim(p.full_name), ''),
        'Student-' || upper(substr(md5(p.user_id::text), 1, 4))
      ) AS display_name,
      od.grade AS grade_val,
      s.name AS school_name,
      od.school_id,
      COALESCE(js.diamonds, 0)::INTEGER AS diamonds,
      COALESCE(js.hearts, 5)::INTEGER AS hearts,
      CASE
        WHEN js.user_id IS NULL OR COALESCE(jsonb_array_length(js.completed_milestones), 0) = 0 THEN 0
        ELSE LEAST(
          GREATEST(1, CEIL(GREATEST(1, EXTRACT(EPOCH FROM (now() - COALESCE(js.started_at, js.created_at, now()))) / 604800.0))::INTEGER),
          CEIL(COALESCE(jsonb_array_length(js.completed_milestones), 0)::NUMERIC / 1.5)::INTEGER
        )
      END AS streak
    FROM public.profiles p
    -- INNER JOIN, deliberately: it drops guest sessions AND any profile row
    -- whose auth user no longer exists.
    JOIN auth.users u
      ON u.id = p.user_id
     AND COALESCE(u.is_anonymous, false) = false
    LEFT JOIN public.journey_scores js ON js.user_id = p.user_id
    LEFT JOIN public.onboarding_data od ON od.user_id = p.user_id
    LEFT JOIN public.schools s ON s.id = od.school_id
    WHERE COALESCE(p.is_vc, false) = false
  ),
  filtered AS (
    SELECT * FROM base b
    WHERE
      CASE scope
        WHEN 'school' THEN my_school IS NOT NULL AND b.school_id = my_school
        WHEN 'grade'  THEN my_grade  IS NOT NULL AND b.grade_val = my_grade
        ELSE TRUE
      END
  ),
  ranked AS (
    -- Students with no journey activity still appear (the owner wants the board
    -- to show the cohort, not just the top of it) — they simply sort to the
    -- bottom on 0 gems, then alphabetically so the tail is stable between
    -- loads rather than reshuffling on every call.
    SELECT ROW_NUMBER() OVER (
             ORDER BY f.diamonds DESC, f.streak DESC, f.hearts DESC, lower(f.display_name) ASC, f.user_id ASC
           )::INTEGER AS rank,
           f.user_id, f.display_name, f.grade_val, f.school_name, f.diamonds, f.streak, f.hearts
    FROM filtered f
  )
  SELECT r.rank, r.display_name, r.grade_val, r.school_name, r.diamonds, r.streak, r.hearts,
         (r.user_id = uid) AS is_me
  FROM ranked r
  ORDER BY r.rank ASC
  LIMIT GREATEST(1, LEAST(limit_count, 10000));
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_journey_leaderboard(text, integer) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.get_journey_leaderboard(text, integer) TO authenticated;
