-- Communications: chats, teams, objectives, announcements.
--
-- Pathforge had no messaging layer of any kind before this migration — no
-- conversations, no teams, no objectives. `/teacher/messages` shipped a student
-- list with a Send button wired to nothing, and "announcements" were
-- notification fan-outs (admin_announcements -> notifications) rather than
-- records with priority, read state or acknowledgement. This adds the whole
-- layer in one place.
--
-- Two structural commitments run through the whole file:
--
--  1. A team chat is NOT a second messaging backend. It is a row in
--     `conversations` with `team_id` set, so replies, reactions, pins, mentions,
--     attachments and objective detection work there by construction instead of
--     being reimplemented per surface.
--
--  2. Membership checks go through SECURITY DEFINER helpers, never through a
--     subquery on the table being policed. A policy on `conversation_members`
--     that selects from `conversation_members` recurses until Postgres aborts
--     it, and the error ("infinite recursion detected in policy") appears at
--     query time on an unrelated page. The helpers below break that cycle the
--     same way `teacher_can_view_student` already does for the teacher surface.

-- ============================================================
-- 1. Teams
-- ============================================================

CREATE TABLE public.teams (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id         uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name             text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
  description      text CHECK (description IS NULL OR length(description) <= 2000),
  category         text NOT NULL DEFAULT 'other'
                     CHECK (category IN ('school_project','competition','club','research','startup','sports','other')),
  -- A palette token, never a hex value: Tailwind's JIT only emits CSS for class
  -- strings it can see literally, so a colour interpolated from a stored hex
  -- renders untinted. Resolved by src/lib/comms/accents.ts.
  accent           text NOT NULL DEFAULT 'indigo'
                     CHECK (accent IN ('indigo','violet','emerald','amber','rose','cyan','orange','slate')),
  image_path       text,
  archived_at      timestamptz,
  -- Denormalised so the Teams grid can sort by liveliness without a correlated
  -- subquery per card. Maintained by trigger on message/objective insert.
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.team_members (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id   uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role      text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','admin','member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id)
);

CREATE TABLE public.team_invites (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id         uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  invited_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  invited_by      uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  responded_at    timestamptz,
  UNIQUE (team_id, invited_user_id)
);

-- ============================================================
-- 2. Conversations and messages
-- ============================================================

CREATE TABLE public.conversations (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind            text NOT NULL CHECK (kind IN ('dm','group','team')),
  -- Null for DMs: a DM's name is the other participant, resolved at render time
  -- so it stays correct when they change their display name.
  title           text CHECK (title IS NULL OR length(btrim(title)) BETWEEN 1 AND 120),
  accent          text CHECK (accent IS NULL OR accent IN ('indigo','violet','emerald','amber','rose','cyan','orange','slate')),
  image_path      text,
  team_id         uuid REFERENCES public.teams(id) ON DELETE CASCADE,
  -- Canonical "these two people" key, `least(a,b):greatest(a,b)`, set only for
  -- DMs. Without it, two users opening each other simultaneously each create a
  -- conversation and end up talking past one another in separate threads. The
  -- unique index makes that a constraint violation the RPC can absorb rather
  -- than a race nobody notices until the messages are split.
  dm_key          text UNIQUE,
  created_by      uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  last_message_at timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversations_team_kind CHECK (
    (kind = 'team' AND team_id IS NOT NULL) OR (kind <> 'team' AND team_id IS NULL)
  ),
  CONSTRAINT conversations_dm_key_kind CHECK (
    (kind = 'dm' AND dm_key IS NOT NULL) OR (kind <> 'dm' AND dm_key IS NULL)
  )
);

-- One team, one chat.
CREATE UNIQUE INDEX conversations_one_per_team ON public.conversations (team_id)
  WHERE team_id IS NOT NULL;

CREATE TABLE public.conversation_members (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- The unread high-water mark. Comparing this against messages.created_at makes
  -- "unread" a derived value rather than a counter that can drift out of
  -- agreement with the messages themselves.
  last_read_at    timestamptz,
  muted           boolean NOT NULL DEFAULT false,
  pinned          boolean NOT NULL DEFAULT false,
  joined_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, user_id)
);

CREATE TABLE public.messages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  body            text NOT NULL DEFAULT '' CHECK (length(body) <= 8000),
  -- SET NULL, not CASCADE: deleting a message must not silently delete every
  -- reply to it.
  reply_to_id     uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  -- Resolved user ids, written at send time rather than re-parsed from body, so
  -- a renamed user doesn't break an existing mention and notification fan-out
  -- doesn't need to understand the text format.
  mentions        uuid[] NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now(),
  edited_at       timestamptz,
  -- Soft delete: a hard delete would orphan every reply_to_id pointing here, so
  -- the row keeps its place in the thread and renders as "message deleted".
  deleted_at      timestamptz
);

CREATE INDEX messages_conversation_created ON public.messages (conversation_id, created_at DESC);
CREATE INDEX messages_sender ON public.messages (sender_id);

CREATE TABLE public.message_reactions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji      text NOT NULL CHECK (length(emoji) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Makes toggling a reaction an upsert/delete rather than needing a read first.
  UNIQUE (message_id, user_id, emoji)
);

CREATE TABLE public.message_attachments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id      uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  -- Denormalised so storage policies and RLS can authorise without joining
  -- through messages on every object read.
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  storage_path    text NOT NULL,
  file_name       text NOT NULL,
  mime_type       text NOT NULL,
  file_size       integer NOT NULL CHECK (file_size >= 0),
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX message_attachments_conversation ON public.message_attachments (conversation_id);

CREATE TABLE public.message_pins (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  message_id      uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  pinned_by       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, message_id)
);

-- ============================================================
-- 3. Objectives
-- ============================================================

CREATE TABLE public.objectives (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title           text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 300),
  description     text CHECK (description IS NULL OR length(description) <= 4000),
  -- 'suggested' is an AI proposal nobody has accepted. It shares this table with
  -- accepted work so the Detected inbox and My Objectives read one source of
  -- truth, but it is a distinct status rather than a flag on an otherwise-real
  -- objective, so a suggestion can never be mistaken for a commitment.
  status          text NOT NULL DEFAULT 'todo'
                    CHECK (status IN ('suggested','todo','in_progress','done','dismissed')),
  priority        text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  -- Null means "not specified". The extractor never guesses an assignee.
  assignee_id     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_by     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  team_id         uuid REFERENCES public.teams(id) ON DELETE CASCADE,
  due_at          timestamptz,
  source_type     text NOT NULL DEFAULT 'manual' CHECK (source_type IN ('message','announcement','manual')),
  -- Deliberately not an FK: source_id points at whichever table source_type
  -- names, the same polymorphic soft-reference the routine_focus_sessions
  -- target_type/target_id pair already uses.
  source_id       uuid,
  confidence      numeric(3,2) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  -- The Routine task this objective owns. Writing a real routine_tasks row is
  -- how an objective's deadline reaches Today, Calendar and the existing
  -- deadline-reminder cron without a second kind of deadline record existing.
  routine_task_id uuid REFERENCES public.routine_tasks(id) ON DELETE SET NULL,
  created_by      uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  completed_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  -- A suggestion must carry its provenance; a human-typed objective must not
  -- carry a fake confidence score.
  CONSTRAINT objectives_suggested_has_source CHECK (
    status <> 'suggested' OR (source_type <> 'manual' AND source_id IS NOT NULL)
  )
);

CREATE INDEX objectives_assignee_status ON public.objectives (assignee_id, status);
CREATE INDEX objectives_team_status ON public.objectives (team_id, status);
CREATE INDEX objectives_due ON public.objectives (due_at) WHERE status IN ('todo','in_progress');
-- One suggestion per message: re-running the extractor over the same message
-- must not stack duplicate cards under it.
CREATE UNIQUE INDEX objectives_one_suggestion_per_source
  ON public.objectives (source_type, source_id)
  WHERE status = 'suggested' AND source_id IS NOT NULL;

CREATE TABLE public.objective_activity (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  objective_id uuid NOT NULL REFERENCES public.objectives(id) ON DELETE CASCADE,
  -- Null for system-generated entries, e.g. a cron marking something overdue.
  actor_id     uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  kind         text NOT NULL CHECK (length(kind) <= 64),
  detail       text CHECK (detail IS NULL OR length(detail) <= 1000),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX objective_activity_objective ON public.objective_activity (objective_id, created_at DESC);

-- ============================================================
-- 4. Announcements
-- ============================================================
--
-- This does NOT replace admin_announcements. That table is platform-wide, is
-- driven by the admin panel and AnnouncementBanner, and already fans out to
-- notifications by trigger. The global Communications feed reads both and merges
-- them, so no existing record is migrated, duplicated, or invalidated.

CREATE TABLE public.announcements (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  scope        text NOT NULL CHECK (scope IN ('team','class','school')),
  team_id      uuid REFERENCES public.teams(id) ON DELETE CASCADE,
  class_id     uuid REFERENCES public.classes(id) ON DELETE CASCADE,
  school_id    uuid REFERENCES public.schools(id) ON DELETE CASCADE,
  title        text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  body         text NOT NULL CHECK (length(body) BETWEEN 1 AND 8000),
  priority     text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','important','urgent')),
  requires_ack boolean NOT NULL DEFAULT false,
  pinned       boolean NOT NULL DEFAULT false,
  is_active    boolean NOT NULL DEFAULT true,
  published_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  -- Exactly one target column set, matching the declared scope. Without this a
  -- 'team' announcement with a null team_id would be visible to nobody and
  -- silently lost.
  CONSTRAINT announcements_scope_target CHECK (
    (scope = 'team'   AND team_id  IS NOT NULL AND class_id IS NULL AND school_id IS NULL) OR
    (scope = 'class'  AND class_id IS NOT NULL AND team_id  IS NULL AND school_id IS NULL) OR
    (scope = 'school' AND school_id IS NOT NULL AND team_id IS NULL AND class_id IS NULL)
  )
);

CREATE INDEX announcements_team ON public.announcements (team_id, published_at DESC);
CREATE INDEX announcements_feed ON public.announcements (is_active, published_at DESC);

CREATE TABLE public.announcement_reads (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  read_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (announcement_id, user_id)
);

CREATE TABLE public.announcement_acknowledgements (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (announcement_id, user_id)
);

-- ============================================================
-- 5. AI team summaries
-- ============================================================

CREATE TABLE public.team_summaries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id      uuid NOT NULL UNIQUE REFERENCES public.teams(id) ON DELETE CASCADE,
  summary      text NOT NULL,
  -- Hash of the inputs the summary was generated from. The edge function skips
  -- regeneration when it matches, which is what stops this from becoming an AI
  -- call on every counsellor dashboard load.
  content_hash text NOT NULL,
  model        text,
  generated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- 6. Membership helpers (SECURITY DEFINER — see file header)
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_team_member(_team_id uuid, _uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_members
    WHERE team_id = _team_id AND user_id = _uid
  );
$$;

CREATE OR REPLACE FUNCTION public.team_role(_team_id uuid, _uid uuid DEFAULT auth.uid())
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.team_members
  WHERE team_id = _team_id AND user_id = _uid;
$$;

CREATE OR REPLACE FUNCTION public.is_conversation_member(_conversation_id uuid, _uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members
    WHERE conversation_id = _conversation_id AND user_id = _uid
  );
$$;

-- Whether a message is in a conversation the caller belongs to. Reactions and
-- attachments police themselves through this rather than each re-deriving the
-- join, so there is one definition of "can see this message" to audit.
CREATE OR REPLACE FUNCTION public.is_message_visible(_message_id uuid, _uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.messages m
    JOIN public.conversation_members cm
      ON cm.conversation_id = m.conversation_id AND cm.user_id = _uid
    WHERE m.id = _message_id
  );
$$;

-- The counsellor gate.
--
-- A team's *metadata* (name, members, objectives, AI summary) becomes visible to
-- a verified counsellor when at least one member is a student they are already
-- authorized to see, reusing teacher_can_view_student rather than inventing a
-- second notion of authority.
--
-- Note what this function is NOT used for: there is deliberately no
-- counsellor-facing policy on `conversations`, `messages`, `message_reactions`
-- or `message_attachments` anywhere in this file. Counsellor visibility is
-- bounded by the absence of a policy, not by a filter a future edit could widen
-- by accident. Private DMs are structurally unreachable.
CREATE OR REPLACE FUNCTION public.can_view_team_metadata(_team_id uuid, _uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_verified_teacher(_uid) AND EXISTS (
    SELECT 1 FROM public.team_members tm
    WHERE tm.team_id = _team_id
      AND public.teacher_can_view_student(_uid, tm.user_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_objective_visible(_objective_id uuid, _uid uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.objectives o
    WHERE o.id = _objective_id
      AND (
        o.assignee_id = _uid
        OR o.created_by = _uid
        OR (o.team_id IS NOT NULL AND public.is_team_member(o.team_id, _uid))
        OR (o.team_id IS NOT NULL AND public.can_view_team_metadata(o.team_id, _uid))
      )
  );
$$;

REVOKE EXECUTE ON FUNCTION public.is_team_member(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.team_role(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_conversation_member(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_message_visible(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.can_view_team_metadata(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_objective_visible(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_team_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.team_role(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_conversation_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_message_visible(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_team_metadata(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_objective_visible(uuid, uuid) TO authenticated;

-- ============================================================
-- 7. Row level security
-- ============================================================

ALTER TABLE public.teams                         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_invites                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages                      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_attachments           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_pins                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objectives                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.objective_activity            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcements                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcement_reads            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcement_acknowledgements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_summaries                ENABLE ROW LEVEL SECURITY;

-- Teams -------------------------------------------------------
CREATE POLICY teams_select ON public.teams FOR SELECT
  USING (public.is_team_member(id) OR public.can_view_team_metadata(id));
CREATE POLICY teams_insert ON public.teams FOR INSERT
  WITH CHECK (auth.uid() = owner_id);
CREATE POLICY teams_update ON public.teams FOR UPDATE
  USING (public.team_role(id) IN ('owner','admin'))
  WITH CHECK (public.team_role(id) IN ('owner','admin'));
CREATE POLICY teams_delete ON public.teams FOR DELETE
  USING (auth.uid() = owner_id);

-- Team members ------------------------------------------------
CREATE POLICY team_members_select ON public.team_members FOR SELECT
  USING (public.is_team_member(team_id) OR public.can_view_team_metadata(team_id));
-- The `owner_id` branch is the bootstrap case: immediately after creating a team
-- the creator is not yet a member, so team_role() is null and an owner/admin-only
-- check would lock them out of their own team.
CREATE POLICY team_members_insert ON public.team_members FOR INSERT
  WITH CHECK (
    public.team_role(team_id) IN ('owner','admin')
    OR EXISTS (SELECT 1 FROM public.teams t WHERE t.id = team_id AND t.owner_id = auth.uid())
  );
CREATE POLICY team_members_update ON public.team_members FOR UPDATE
  USING (public.team_role(team_id) IN ('owner','admin'))
  WITH CHECK (public.team_role(team_id) IN ('owner','admin'));
-- Either an admin removing someone, or the member themselves leaving.
CREATE POLICY team_members_delete ON public.team_members FOR DELETE
  USING (public.team_role(team_id) IN ('owner','admin') OR user_id = auth.uid());

-- Team invites ------------------------------------------------
CREATE POLICY team_invites_select ON public.team_invites FOR SELECT
  USING (invited_user_id = auth.uid() OR public.is_team_member(team_id));
CREATE POLICY team_invites_insert ON public.team_invites FOR INSERT
  WITH CHECK (invited_by = auth.uid() AND public.team_role(team_id) IN ('owner','admin'));
-- The invitee accepts or declines their own invite; an admin may revoke it.
CREATE POLICY team_invites_update ON public.team_invites FOR UPDATE
  USING (invited_user_id = auth.uid() OR public.team_role(team_id) IN ('owner','admin'))
  WITH CHECK (invited_user_id = auth.uid() OR public.team_role(team_id) IN ('owner','admin'));
CREATE POLICY team_invites_delete ON public.team_invites FOR DELETE
  USING (public.team_role(team_id) IN ('owner','admin'));

-- Conversations -----------------------------------------------
CREATE POLICY conversations_select ON public.conversations FOR SELECT
  USING (public.is_conversation_member(id));
CREATE POLICY conversations_insert ON public.conversations FOR INSERT
  WITH CHECK (auth.uid() = created_by);
CREATE POLICY conversations_update ON public.conversations FOR UPDATE
  USING (
    created_by = auth.uid()
    OR (team_id IS NOT NULL AND public.team_role(team_id) IN ('owner','admin'))
  )
  WITH CHECK (
    created_by = auth.uid()
    OR (team_id IS NOT NULL AND public.team_role(team_id) IN ('owner','admin'))
  );
CREATE POLICY conversations_delete ON public.conversations FOR DELETE
  USING (created_by = auth.uid());

-- Conversation members ----------------------------------------
CREATE POLICY conversation_members_select ON public.conversation_members FOR SELECT
  USING (public.is_conversation_member(conversation_id));
CREATE POLICY conversation_members_insert ON public.conversation_members FOR INSERT
  WITH CHECK (
    public.is_conversation_member(conversation_id)
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id AND c.created_by = auth.uid()
    )
  );
-- Only your own row: last_read_at, muted and pinned are per-viewer state.
CREATE POLICY conversation_members_update ON public.conversation_members FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
CREATE POLICY conversation_members_delete ON public.conversation_members FOR DELETE
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id AND c.created_by = auth.uid()
    )
  );

-- Messages ----------------------------------------------------
CREATE POLICY messages_select ON public.messages FOR SELECT
  USING (public.is_conversation_member(conversation_id));
CREATE POLICY messages_insert ON public.messages FOR INSERT
  WITH CHECK (sender_id = auth.uid() AND public.is_conversation_member(conversation_id));
-- Edit and soft-delete are both UPDATEs, and both are the author's alone.
CREATE POLICY messages_update ON public.messages FOR UPDATE
  USING (sender_id = auth.uid())
  WITH CHECK (sender_id = auth.uid());
CREATE POLICY messages_delete ON public.messages FOR DELETE
  USING (sender_id = auth.uid());

-- Reactions ---------------------------------------------------
CREATE POLICY message_reactions_select ON public.message_reactions FOR SELECT
  USING (public.is_message_visible(message_id));
CREATE POLICY message_reactions_insert ON public.message_reactions FOR INSERT
  WITH CHECK (user_id = auth.uid() AND public.is_message_visible(message_id));
CREATE POLICY message_reactions_delete ON public.message_reactions FOR DELETE
  USING (user_id = auth.uid());

-- Attachments -------------------------------------------------
CREATE POLICY message_attachments_select ON public.message_attachments FOR SELECT
  USING (public.is_conversation_member(conversation_id));
CREATE POLICY message_attachments_insert ON public.message_attachments FOR INSERT
  WITH CHECK (
    public.is_conversation_member(conversation_id)
    AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_id AND m.sender_id = auth.uid())
  );
CREATE POLICY message_attachments_delete ON public.message_attachments FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_id AND m.sender_id = auth.uid()));

-- Pins --------------------------------------------------------
CREATE POLICY message_pins_select ON public.message_pins FOR SELECT
  USING (public.is_conversation_member(conversation_id));
CREATE POLICY message_pins_insert ON public.message_pins FOR INSERT
  WITH CHECK (pinned_by = auth.uid() AND public.is_conversation_member(conversation_id));
CREATE POLICY message_pins_delete ON public.message_pins FOR DELETE
  USING (public.is_conversation_member(conversation_id));

-- Objectives --------------------------------------------------
CREATE POLICY objectives_select ON public.objectives FOR SELECT
  USING (
    assignee_id = auth.uid()
    OR created_by = auth.uid()
    OR (team_id IS NOT NULL AND public.is_team_member(team_id))
    OR (team_id IS NOT NULL AND public.can_view_team_metadata(team_id))
  );
CREATE POLICY objectives_insert ON public.objectives FOR INSERT
  WITH CHECK (
    created_by = auth.uid()
    AND (team_id IS NULL OR public.is_team_member(team_id))
  );
-- Assignee can move status; creator and team admins can edit fully. A counsellor
-- has no UPDATE policy, so their read access never becomes write access.
CREATE POLICY objectives_update ON public.objectives FOR UPDATE
  USING (
    assignee_id = auth.uid()
    OR created_by = auth.uid()
    OR (team_id IS NOT NULL AND public.team_role(team_id) IN ('owner','admin'))
  )
  WITH CHECK (
    assignee_id = auth.uid()
    OR created_by = auth.uid()
    OR (team_id IS NOT NULL AND public.team_role(team_id) IN ('owner','admin'))
  );
CREATE POLICY objectives_delete ON public.objectives FOR DELETE
  USING (
    created_by = auth.uid()
    OR (team_id IS NOT NULL AND public.team_role(team_id) IN ('owner','admin'))
  );

CREATE POLICY objective_activity_select ON public.objective_activity FOR SELECT
  USING (public.is_objective_visible(objective_id));
CREATE POLICY objective_activity_insert ON public.objective_activity FOR INSERT
  WITH CHECK (actor_id = auth.uid() AND public.is_objective_visible(objective_id));
-- Deliberately no UPDATE or DELETE policy: an activity log that can be rewritten
-- is not a log.

-- Announcements -----------------------------------------------
CREATE POLICY announcements_select ON public.announcements FOR SELECT
  USING (
    is_active
    AND (expires_at IS NULL OR expires_at > now())
    AND (
      author_id = auth.uid()
      OR (scope = 'team' AND (public.is_team_member(team_id) OR public.can_view_team_metadata(team_id)))
      OR (scope = 'class' AND (
            EXISTS (SELECT 1 FROM public.class_members cm WHERE cm.class_id = class_id AND cm.student_id = auth.uid())
            OR EXISTS (SELECT 1 FROM public.classes c WHERE c.id = class_id AND c.teacher_id = auth.uid())
          ))
      OR (scope = 'school' AND (
            EXISTS (SELECT 1 FROM public.onboarding_data od WHERE od.user_id = auth.uid() AND od.school_id = school_id)
            OR public.teacher_school_id(auth.uid()) = school_id
          ))
    )
  );
CREATE POLICY announcements_insert ON public.announcements FOR INSERT
  WITH CHECK (
    author_id = auth.uid()
    AND (
      (scope = 'team' AND public.team_role(team_id) IN ('owner','admin'))
      OR (scope = 'class' AND EXISTS (SELECT 1 FROM public.classes c WHERE c.id = class_id AND c.teacher_id = auth.uid()))
      OR (scope = 'school' AND public.is_verified_teacher(auth.uid()) AND public.teacher_school_id(auth.uid()) = school_id)
    )
  );
CREATE POLICY announcements_update ON public.announcements FOR UPDATE
  USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());
CREATE POLICY announcements_delete ON public.announcements FOR DELETE
  USING (author_id = auth.uid());

CREATE POLICY announcement_reads_select ON public.announcement_reads FOR SELECT
  USING (user_id = auth.uid());
CREATE POLICY announcement_reads_insert ON public.announcement_reads FOR INSERT
  WITH CHECK (user_id = auth.uid());
CREATE POLICY announcement_reads_delete ON public.announcement_reads FOR DELETE
  USING (user_id = auth.uid());

CREATE POLICY announcement_acks_select ON public.announcement_acknowledgements FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.announcements a WHERE a.id = announcement_id AND a.author_id = auth.uid())
  );
CREATE POLICY announcement_acks_insert ON public.announcement_acknowledgements FOR INSERT
  WITH CHECK (user_id = auth.uid());

-- Team summaries ----------------------------------------------
-- Read-only to clients. Written only by the summarize-team edge function under
-- the service role, which bypasses RLS — so there are no write policies here at
-- all and a client cannot fabricate a summary.
CREATE POLICY team_summaries_select ON public.team_summaries FOR SELECT
  USING (public.is_team_member(team_id) OR public.can_view_team_metadata(team_id));

-- ============================================================
-- 8. Triggers
-- ============================================================

CREATE TRIGGER trg_teams_updated BEFORE UPDATE ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_conversations_updated BEFORE UPDATE ON public.conversations
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_objectives_updated BEFORE UPDATE ON public.objectives
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER trg_announcements_updated BEFORE UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Keep the denormalised ordering columns current. Doing this in a trigger rather
-- than from the client means the conversation list stays correctly ordered even
-- when a message is inserted by an edge function or a backfill.
CREATE OR REPLACE FUNCTION public.comms_touch_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.conversations
     SET last_message_at = NEW.created_at
   WHERE id = NEW.conversation_id;

  UPDATE public.teams t
     SET last_activity_at = NEW.created_at
    FROM public.conversations c
   WHERE c.id = NEW.conversation_id
     AND c.team_id = t.id;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_message_touch AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.comms_touch_on_message();

-- The sender has, by definition, read their own message. Without this the author
-- sees their own send as an unread item until they click the conversation again.
CREATE OR REPLACE FUNCTION public.comms_mark_sender_read()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.conversation_members
     SET last_read_at = NEW.created_at
   WHERE conversation_id = NEW.conversation_id
     AND user_id = NEW.sender_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_message_sender_read AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.comms_mark_sender_read();

-- Objective <-> Routine task completion sync.
--
-- An objective owns a routine_tasks row so its deadline shows up on Today and
-- Calendar. Completing it in either place has to be completing it in both, or
-- the two views disagree and the user stops trusting either. Both directions
-- guard on the value already matching before writing, so the pair settles
-- instead of ping-ponging.
CREATE OR REPLACE FUNCTION public.objective_sync_to_task()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.routine_task_id IS NULL OR NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'done' THEN
    UPDATE public.routine_tasks
       SET status = 'done', completed_at = COALESCE(NEW.completed_at, now())
     WHERE id = NEW.routine_task_id AND status <> 'done';
  ELSIF OLD.status = 'done' THEN
    UPDATE public.routine_tasks
       SET status = 'todo', completed_at = NULL
     WHERE id = NEW.routine_task_id AND status = 'done';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_objective_sync_task AFTER UPDATE OF status ON public.objectives
  FOR EACH ROW EXECUTE FUNCTION public.objective_sync_to_task();

CREATE OR REPLACE FUNCTION public.task_sync_to_objective()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'done' THEN
    UPDATE public.objectives
       SET status = 'done', completed_at = COALESCE(NEW.completed_at, now())
     WHERE routine_task_id = NEW.id AND status <> 'done';
  ELSIF OLD.status = 'done' THEN
    UPDATE public.objectives
       SET status = 'in_progress', completed_at = NULL
     WHERE routine_task_id = NEW.id AND status = 'done';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_task_sync_objective AFTER UPDATE OF status ON public.routine_tasks
  FOR EACH ROW EXECUTE FUNCTION public.task_sync_to_objective();

-- ============================================================
-- 9. RPCs for the multi-row operations
-- ============================================================
--
-- These three exist because each is several inserts that must either all land or
-- none: doing them from the client leaves a team with no owner, or a DM with one
-- participant, whenever the second request fails or a tab closes mid-flow.

-- Creates a team, its owner membership, and its chat, atomically.
CREATE OR REPLACE FUNCTION public.create_team(
  _name text,
  _description text DEFAULT NULL,
  _category text DEFAULT 'other',
  _accent text DEFAULT 'indigo'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid  uuid := auth.uid();
  _team uuid;
BEGIN
  IF _uid IS NULL THEN
    RAISE EXCEPTION 'not signed in';
  END IF;
  IF length(btrim(COALESCE(_name, ''))) = 0 THEN
    RAISE EXCEPTION 'team name is required';
  END IF;

  INSERT INTO public.teams (owner_id, name, description, category, accent)
  VALUES (_uid, btrim(_name), NULLIF(btrim(COALESCE(_description, '')), ''), _category, _accent)
  RETURNING id INTO _team;

  INSERT INTO public.team_members (team_id, user_id, role)
  VALUES (_team, _uid, 'owner');

  INSERT INTO public.conversations (kind, title, accent, team_id, created_by)
  VALUES ('team', btrim(_name), _accent, _team, _uid);

  INSERT INTO public.conversation_members (conversation_id, user_id, last_read_at)
  SELECT c.id, _uid, now() FROM public.conversations c WHERE c.team_id = _team;

  RETURN _team;
END;
$$;

-- Accepts an invite: flips the invite and adds the membership plus the team
-- chat seat in one step.
CREATE OR REPLACE FUNCTION public.accept_team_invite(_invite_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _uid  uuid := auth.uid();
  _team uuid;
BEGIN
  SELECT team_id INTO _team
    FROM public.team_invites
   WHERE id = _invite_id AND invited_user_id = _uid AND status = 'pending';

  IF _team IS NULL THEN
    RAISE EXCEPTION 'no pending invite for this user';
  END IF;

  UPDATE public.team_invites
     SET status = 'accepted', responded_at = now()
   WHERE id = _invite_id;

  INSERT INTO public.team_members (team_id, user_id, role)
  VALUES (_team, _uid, 'member')
  ON CONFLICT (team_id, user_id) DO NOTHING;

  INSERT INTO public.conversation_members (conversation_id, user_id)
  SELECT c.id, _uid FROM public.conversations c WHERE c.team_id = _team
  ON CONFLICT (conversation_id, user_id) DO NOTHING;

  RETURN _team;
END;
$$;

-- Finds or creates the one DM between the caller and another user.
--
-- The ON CONFLICT on dm_key is what makes this safe when both people click at
-- the same moment: the loser of the race re-reads the winner's conversation
-- instead of creating a second thread.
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

  _key := least(_uid::text, _other_user_id::text) || ':' || greatest(_uid::text, _other_user_id::text);

  SELECT id INTO _conv FROM public.conversations WHERE dm_key = _key;

  IF _conv IS NULL THEN
    INSERT INTO public.conversations (kind, dm_key, created_by)
    VALUES ('dm', _key, _uid)
    ON CONFLICT (dm_key) DO NOTHING
    RETURNING id INTO _conv;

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

REVOKE EXECUTE ON FUNCTION public.create_team(text, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.accept_team_invite(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.start_dm(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_team(text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_team_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_dm(uuid) TO authenticated;

-- ============================================================
-- 10. Storage
-- ============================================================
--
-- Private, like proof-uploads. Paths are `{conversation_id}/{message_id}/{file}`,
-- so the first folder segment is the authorisation subject and membership can be
-- checked without joining messages. Objects are only ever reachable through a
-- signed URL.
-- Bucket 'comms-attachments' created out-of-band via the storage bucket tool
-- (private, 25 MB limit, same allowed mime types) because the migration tool
-- rejects direct writes to storage.buckets.

CREATE POLICY "Conversation members upload attachments"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'comms-attachments'
    AND public.is_conversation_member(((storage.foldername(name))[1])::uuid)
  );

CREATE POLICY "Conversation members read attachments"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'comms-attachments'
    AND public.is_conversation_member(((storage.foldername(name))[1])::uuid)
  );

CREATE POLICY "Uploaders delete their attachments"
  ON storage.objects FOR DELETE
  USING (
    bucket_id = 'comms-attachments'
    AND owner = auth.uid()
    AND public.is_conversation_member(((storage.foldername(name))[1])::uuid)
  );

-- ============================================================
-- 11. Realtime
-- ============================================================
--
-- REPLICA IDENTITY FULL so an UPDATE or DELETE payload carries the old row and
-- the client can evict it from the right query cache -- same reasoning as the
-- Routine tables.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'conversations','conversation_members','messages','message_reactions',
    'message_pins','team_members','team_invites','objectives','announcements'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', t);
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION
      WHEN duplicate_object THEN NULL;   -- already published
      WHEN undefined_object THEN NULL;   -- publication absent in this environment
    END;
  END LOOP;
END;
$$;

-- ============================================================
-- 12. Documentation
-- ============================================================

COMMENT ON TABLE public.conversations IS
  'DMs, group chats and team chats in one table. A team chat is kind=team with team_id set, not a separate messaging backend. dm_key is the canonical least:greatest participant pair, unique, so two people opening each other simultaneously cannot create two threads.';
COMMENT ON TABLE public.conversation_members IS
  'Membership plus per-viewer state. last_read_at is the unread high-water mark: unread is derived by comparing it to messages.created_at rather than stored as a counter that can drift.';
COMMENT ON TABLE public.messages IS
  'deleted_at is a soft delete because a hard delete would orphan every reply_to_id pointing at the row. mentions is stored resolved rather than re-parsed from body.';
COMMENT ON TABLE public.objectives IS
  'Commitments, including AI suggestions (status=suggested, which must carry a source). routine_task_id links to the routine_tasks row that carries the deadline onto Today, Calendar and the deadline-reminder cron -- there is no second kind of deadline record.';
COMMENT ON TABLE public.announcements IS
  'Team/class/school announcements. Does NOT replace admin_announcements, which stays platform-wide and admin-owned; the Communications feed reads both and merges them.';
COMMENT ON TABLE public.team_summaries IS
  'AI team summaries, written only by the summarize-team edge function under the service role (no client write policy). content_hash gates regeneration so this is not an AI call per page load.';
COMMENT ON FUNCTION public.can_view_team_metadata(uuid, uuid) IS
  'Counsellor gate for team METADATA only. There is deliberately no counsellor policy on conversations/messages/reactions/attachments anywhere, so message content and DMs are unreachable by construction rather than by a filter.';