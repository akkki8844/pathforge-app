-- ============================================================
-- Communications: read models for the conversation list
-- ============================================================
--
-- The conversation list needs six things per row that no single table holds:
-- the conversation, the viewer's own membership state (pinned / muted /
-- last_read_at), the unread count, the last message's preview and author, the
-- member count, and — for a DM — who the other person actually is.
--
-- Assembled client-side that is four round trips plus an N+1 for "last message
-- per conversation", which PostgREST cannot express (there is no DISTINCT ON,
-- and `limit` applies to the whole result, not per group). Assembled here it is
-- one query with a LATERAL join.
--
-- These are SECURITY INVOKER on purpose. Every table they touch already has an
-- RLS policy that says exactly the right thing, so running as the caller means
-- the list cannot return a conversation the caller could not have read
-- directly — the function adds no authority of its own, only shape.

-- ------------------------------------------------------------
-- 1. The conversation list
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.comms_conversation_list()
RETURNS TABLE (
  id                     uuid,
  kind                   text,
  title                  text,
  accent                 text,
  image_path             text,
  team_id                uuid,
  created_by             uuid,
  last_message_at        timestamptz,
  created_at             timestamptz,
  pinned                 boolean,
  muted                  boolean,
  last_read_at           timestamptz,
  unread_count           integer,
  member_count           integer,
  -- The other participant in a DM. Null for groups and team chats, whose name
  -- comes from `title` instead.
  other_user_id          uuid,
  last_message_id        uuid,
  last_message_body      text,
  last_message_sender_id uuid,
  last_message_deleted   boolean
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT
    c.id,
    c.kind,
    c.title,
    c.accent,
    c.image_path,
    c.team_id,
    c.created_by,
    c.last_message_at,
    c.created_at,
    me.pinned,
    me.muted,
    me.last_read_at,
    (
      SELECT count(*)
      FROM public.messages m
      WHERE m.conversation_id = c.id
        AND m.deleted_at IS NULL
        -- Your own messages are never unread to you. The schema also marks the
        -- sender read on insert, but this keeps the count honest even if that
        -- trigger is ever removed.
        AND m.sender_id <> auth.uid()
        AND (me.last_read_at IS NULL OR m.created_at > me.last_read_at)
    )::integer AS unread_count,
    (
      SELECT count(*) FROM public.conversation_members cm2
      WHERE cm2.conversation_id = c.id
    )::integer AS member_count,
    CASE WHEN c.kind = 'dm' THEN (
      SELECT cm3.user_id FROM public.conversation_members cm3
      WHERE cm3.conversation_id = c.id AND cm3.user_id <> auth.uid()
      LIMIT 1
    ) END AS other_user_id,
    last.id,
    -- A soft-deleted message keeps its slot in the ordering, but its text must
    -- not survive as a list preview.
    CASE WHEN last.deleted_at IS NULL THEN last.body ELSE NULL END,
    last.sender_id,
    (last.deleted_at IS NOT NULL)
  FROM public.conversation_members me
  JOIN public.conversations c ON c.id = me.conversation_id
  LEFT JOIN LATERAL (
    SELECT m.id, m.body, m.sender_id, m.deleted_at
    FROM public.messages m
    WHERE m.conversation_id = c.id
    ORDER BY m.created_at DESC
    LIMIT 1
  ) AS last ON true
  WHERE me.user_id = auth.uid()
  ORDER BY
    me.pinned DESC,
    COALESCE(c.last_message_at, c.created_at) DESC;
$$;

-- ------------------------------------------------------------
-- 2. Total unread, for the navbar badge
-- ------------------------------------------------------------
--
-- Muted conversations are excluded: a badge that a user cannot silence is a
-- badge they learn to ignore.
CREATE OR REPLACE FUNCTION public.comms_unread_total()
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(sum(x.n), 0)::integer
  FROM (
    SELECT (
      SELECT count(*)
      FROM public.messages m
      WHERE m.conversation_id = me.conversation_id
        AND m.deleted_at IS NULL
        AND m.sender_id <> auth.uid()
        AND (me.last_read_at IS NULL OR m.created_at > me.last_read_at)
    ) AS n
    FROM public.conversation_members me
    WHERE me.user_id = auth.uid() AND me.muted = false
  ) x;
$$;

-- ------------------------------------------------------------
-- 3. Mark a conversation read
-- ------------------------------------------------------------
--
-- A plain UPDATE would do, and the RLS policy already restricts it to the
-- caller's own row — but the client would then have to invent the timestamp,
-- and a clock a few seconds fast silently marks messages that have not arrived
-- yet as read. `now()` here is the database's clock, which is the same clock
-- `messages.created_at` was stamped from.
CREATE OR REPLACE FUNCTION public.comms_mark_read(_conversation_id uuid)
RETURNS void
LANGUAGE sql
VOLATILE
SET search_path = public
AS $$
  UPDATE public.conversation_members
  SET last_read_at = now()
  WHERE conversation_id = _conversation_id
    AND user_id = auth.uid();
$$;

REVOKE EXECUTE ON FUNCTION public.comms_conversation_list() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.comms_unread_total() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.comms_mark_read(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.comms_conversation_list() TO authenticated;
GRANT EXECUTE ON FUNCTION public.comms_unread_total() TO authenticated;
GRANT EXECUTE ON FUNCTION public.comms_mark_read(uuid) TO authenticated;

COMMENT ON FUNCTION public.comms_conversation_list() IS
  'One row per conversation the caller belongs to, with their own pinned/muted/read state, unread count, member count, DM counterpart and last-message preview. SECURITY INVOKER: shape only, no added authority.';
COMMENT ON FUNCTION public.comms_unread_total() IS
  'Total unread messages across unmuted conversations, for the navbar badge.';
COMMENT ON FUNCTION public.comms_mark_read(uuid) IS
  'Advances the caller''s last_read_at for one conversation using the database clock, so a fast client clock cannot mark unarrived messages as read.';