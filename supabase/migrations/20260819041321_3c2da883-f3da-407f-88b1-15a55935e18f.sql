-- ============================================================
-- Communications: people directory and reachability
-- ============================================================
--
-- The schema migration (20260819090000) gives Communications its tables, but a
-- chat also has to answer two questions the tables cannot:
--
--   1. "Who is this?"  — rendering a message needs the sender's name and
--      avatar. `public.profiles` is locked to `auth.uid() = user_id` plus
--      admins plus a verified teacher's own linked students. A student has *no*
--      policy that lets them read a classmate's profile row, so without this
--      file every message in a group chat renders as an unnamed avatar and
--      every member list is a column of UUIDs.
--
--   2. "Who may I start a conversation with?" — `start_dm` as written accepts
--      any user id that exists. On a platform used by minors, an unbounded
--      "message anyone by id" primitive is not acceptable, and hiding the
--      search box would not close it: the RPC is callable directly.
--
-- Both are answered here through SECURITY DEFINER functions rather than by
-- widening the RLS policy on `profiles`. That is deliberate. A policy broad
-- enough to cover chat would also expose `email`, `is_vc` and the rest of the
-- row to every `select("*")` anywhere in the app; a function returns exactly
-- four display fields and nothing else, and the set of people it will return is
-- written down in one place that can be audited.

-- ------------------------------------------------------------
-- 1. Reachability
-- ------------------------------------------------------------
--
-- Whether `_uid` is allowed to initiate contact with `_other_user_id`.
--
-- The rule is "you already share a context": a conversation, a team, a class, a
-- school, or a counsellor relationship. It is not a friend graph — students at
-- the same school should be able to find each other to start a project without
-- an approval step — but it is bounded, so a user cannot enumerate or message
-- the whole platform.
--
-- Note this is about *initiating*. Once a conversation exists, membership is
-- what governs, so removing a school link later never orphans an existing
-- thread.
CREATE OR REPLACE FUNCTION public.comms_can_reach(
  _other_user_id uuid,
  _uid uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    _uid IS NOT NULL
    AND _other_user_id IS NOT NULL
    AND (
      _other_user_id = _uid
      -- Already talking.
      OR EXISTS (
        SELECT 1
        FROM public.conversation_members a
        JOIN public.conversation_members b ON b.conversation_id = a.conversation_id
        WHERE a.user_id = _uid AND b.user_id = _other_user_id
      )
      -- Already building something together.
      OR EXISTS (
        SELECT 1
        FROM public.team_members a
        JOIN public.team_members b ON b.team_id = a.team_id
        WHERE a.user_id = _uid AND b.user_id = _other_user_id
      )
      -- Same class.
      OR EXISTS (
        SELECT 1
        FROM public.class_members a
        JOIN public.class_members b ON b.class_id = a.class_id
        WHERE a.student_id = _uid AND b.student_id = _other_user_id
      )
      -- Same school. Matched on the linked school row when both students have
      -- one, and otherwise on the normalised free-text name, because school
      -- linking is still incomplete for a large share of accounts and the
      -- free-text fallback is what `teacher_can_view_student` already trusts.
      OR EXISTS (
        SELECT 1
        FROM public.onboarding_data a
        JOIN public.onboarding_data b ON b.user_id = _other_user_id
        WHERE a.user_id = _uid
          AND (
            (a.school_id IS NOT NULL AND a.school_id = b.school_id)
            OR (
              public.normalized_school_name(a.high_school_name) <> ''
              AND public.normalized_school_name(a.high_school_name)
                = public.normalized_school_name(b.high_school_name)
            )
          )
      )
      -- A counsellor and their student, in either direction: the counsellor can
      -- open a thread with a student they are authorised to see, and that
      -- student can open one back.
      OR public.teacher_can_view_student(_uid, _other_user_id)
      OR public.teacher_can_view_student(_other_user_id, _uid)
    );
$$;

-- ------------------------------------------------------------
-- 2. Directory lookup
-- ------------------------------------------------------------
--
-- Display details for people already on screen: message senders, team members,
-- objective assignees, announcement authors.
--
-- The gate here is narrower than `comms_can_reach` on purpose — being at the
-- same school lets you *search* for someone, but it does not entitle you to
-- resolve arbitrary user ids in bulk. This returns only people you actually
-- share a conversation or team with, plus counsellor/student pairs (so an
-- announcement from a counsellor renders with their name), plus yourself.
--
-- `email` is never returned. Nothing in Communications displays it, and a
-- directory that leaks the email addresses of minors to their classmates would
-- be a far worse problem than an unnamed avatar.
CREATE OR REPLACE FUNCTION public.comms_directory(_user_ids uuid[])
RETURNS TABLE (
  user_id    uuid,
  full_name  text,
  username   text,
  avatar_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.full_name, p.username, p.avatar_url
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    -- Bounded so a caller cannot ask for the whole user table in one round
    -- trip. 200 comfortably covers the distinct senders in a loaded thread
    -- plus a team's member list.
    AND p.user_id = ANY (_user_ids[1:200])
    AND (
      p.user_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.conversation_members a
        JOIN public.conversation_members b ON b.conversation_id = a.conversation_id
        WHERE a.user_id = auth.uid() AND b.user_id = p.user_id
      )
      OR EXISTS (
        SELECT 1
        FROM public.team_members a
        JOIN public.team_members b ON b.team_id = a.team_id
        WHERE a.user_id = auth.uid() AND b.user_id = p.user_id
      )
      OR public.teacher_can_view_student(auth.uid(), p.user_id)
      OR public.teacher_can_view_student(p.user_id, auth.uid())
    );
$$;

-- ------------------------------------------------------------
-- 3. People search
-- ------------------------------------------------------------
--
-- Backs "New chat" and "Invite to team".
--
-- Matches on username and full name only — never on email, so an address
-- cannot be confirmed by probing, and a result never carries one back.
-- Requires two characters, so a single letter cannot be used to walk the
-- directory, and every candidate is filtered through `comms_can_reach`.
CREATE OR REPLACE FUNCTION public.comms_search_people(
  _query text,
  _limit integer DEFAULT 20
)
RETURNS TABLE (
  user_id    uuid,
  full_name  text,
  username   text,
  avatar_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.full_name, p.username, p.avatar_url
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND length(btrim(coalesce(_query, ''))) >= 2
    AND p.user_id <> auth.uid()
    AND COALESCE(p.is_vc, false) = false
    AND (
      lower(coalesce(p.username, ''))  LIKE '%' || lower(btrim(_query)) || '%'
      OR lower(coalesce(p.full_name, '')) LIKE '%' || lower(btrim(_query)) || '%'
    )
    AND public.comms_can_reach(p.user_id, auth.uid())
  ORDER BY
    -- Prefix matches first: typing "sam" should surface "sam" before "hisam".
    (lower(coalesce(p.username, '')) LIKE lower(btrim(_query)) || '%') DESC,
    lower(coalesce(p.full_name, p.username, '')) ASC
  LIMIT GREATEST(1, LEAST(coalesce(_limit, 20), 50));
$$;

-- ------------------------------------------------------------
-- 4. Enforce reachability on DM creation
-- ------------------------------------------------------------
--
-- Replaces the version in 20260819090000. Identical apart from the
-- `comms_can_reach` check: a `start_dm` that accepts any existing user id lets
-- a caller open a thread with any account on the platform straight from the
-- browser console, which is exactly the kind of permission problem that must
-- not be solved by hiding a button.
CREATE OR REPLACE FUNCTION public.start_dm(_other_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid  uuid := auth.uid();
  _key  text;
  _conv uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not signed in';
  END IF;
  IF _other_user_id IS NULL OR _other_user_id = _uid THEN
    RAISE EXCEPTION 'a direct message needs another participant';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = _other_user_id) THEN
    RAISE EXCEPTION 'no such user';
  END IF;
  IF NOT public.comms_can_reach(_other_user_id, _uid) THEN
    RAISE EXCEPTION 'you can only message people you share a school, class, team or conversation with';
  END IF;

  _key := least(_uid::text, _other_user_id::text) || ':' || greatest(_uid::text, _other_user_id::text);

  SELECT id INTO _conv FROM public.conversations WHERE dm_key = _key;

  IF _conv IS NULL THEN
    INSERT INTO public.conversations (kind, dm_key, created_by)
    VALUES ('dm', _key, _uid)
    ON CONFLICT (dm_key) DO NOTHING
    RETURNING id INTO _conv;

    -- Lost the race: the other person's insert won, so read theirs.
    IF _conv IS NULL THEN
      SELECT id INTO _conv FROM public.conversations WHERE dm_key = _key;
    END IF;

    INSERT INTO public.conversation_members (conversation_id, user_id)
    VALUES (_conv, _uid), (_conv, _other_user_id)
    ON CONFLICT (conversation_id, user_id) DO NOTHING;
  END IF;

  RETURN _conv;
END;
$$;

-- ------------------------------------------------------------
-- 5. Group creation
-- ------------------------------------------------------------
--
-- Creating a group and adding its first members has to happen in one
-- transaction: a group conversation with only its creator in it is not a thing
-- the UI can recover from, and the `conversation_members` INSERT policy quite
-- correctly refuses to let a caller add rows for other people.
--
-- Every invitee is checked against `comms_can_reach`, so a group cannot be used
-- as a side door around the DM restriction.
CREATE OR REPLACE FUNCTION public.create_group_conversation(
  _title text,
  _member_ids uuid[],
  _accent text DEFAULT 'indigo'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid   uuid := auth.uid();
  _conv  uuid;
  _other uuid;
  _clean uuid[];
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not signed in';
  END IF;
  IF btrim(coalesce(_title, '')) = '' THEN
    RAISE EXCEPTION 'a group needs a name';
  END IF;

  SELECT array_agg(DISTINCT m) INTO _clean
  FROM unnest(coalesce(_member_ids, '{}'::uuid[])) AS m
  WHERE m <> _uid;
  _clean := coalesce(_clean, '{}'::uuid[]);

  IF array_length(_clean, 1) IS NULL THEN
    RAISE EXCEPTION 'a group needs at least one other member';
  END IF;
  IF array_length(_clean, 1) > 100 THEN
    RAISE EXCEPTION 'a group can start with at most 100 members';
  END IF;

  FOREACH _other IN ARRAY _clean LOOP
    IF NOT public.comms_can_reach(_other, _uid) THEN
      RAISE EXCEPTION 'you can only add people you share a school, class, team or conversation with';
    END IF;
  END LOOP;

  INSERT INTO public.conversations (kind, title, accent, created_by)
  VALUES ('group', btrim(_title), coalesce(_accent, 'indigo'), _uid)
  RETURNING id INTO _conv;

  INSERT INTO public.conversation_members (conversation_id, user_id)
  SELECT _conv, m FROM unnest(_clean || _uid) AS m
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN _conv;
END;
$$;

-- ------------------------------------------------------------
-- 6. Grants
-- ------------------------------------------------------------

REVOKE EXECUTE ON FUNCTION public.comms_can_reach(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.comms_directory(uuid[]) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.comms_search_people(text, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.create_group_conversation(text, uuid[], text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.comms_can_reach(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.comms_directory(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.comms_search_people(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_group_conversation(text, uuid[], text) TO authenticated;

COMMENT ON FUNCTION public.comms_can_reach(uuid, uuid) IS
  'Whether the first user may initiate contact with the second: already sharing a conversation, team or class, at the same school, or in a counsellor/student relationship. Enforced by start_dm and create_group_conversation.';
COMMENT ON FUNCTION public.comms_directory(uuid[]) IS
  'Display fields (name, username, avatar) for user ids the caller shares a conversation or team with. Never returns email. Exists because profiles RLS deliberately does not let students read each other.';
COMMENT ON FUNCTION public.comms_search_people(text, integer) IS
  'People search for New Chat and team invites. Matches username and full name only, requires 2+ characters, and filters every candidate through comms_can_reach.';