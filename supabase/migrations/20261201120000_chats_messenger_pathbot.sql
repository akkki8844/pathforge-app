-- Chats as a messenger, with Pathbot living inside it.
--
-- 1. Archive: a per-viewer flag on conversation_members, next to pinned and
--    muted. The existing UPDATE policy (own row only) already covers it.
-- 2. Starred messages: one row per (user, message). Private to the user.
-- 3. Pathbot messages: what Pathbot says, and what you said to Pathbot.
--    conversation_id NULL  = your private chat with Pathbot (owner only).
--    conversation_id set   = Pathbot answering an @Pathbot in that chat,
--                            visible to every member, like an assistant that
--                            is part of the conversation.
--    Only the pathbot edge function writes rows (service role); a client can
--    never forge a Pathbot message. The owner may clear their private chat.

-- 1. Archive ---------------------------------------------------------------
ALTER TABLE public.conversation_members
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;

-- 2. Starred messages ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.message_stars (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, message_id)
);
CREATE INDEX IF NOT EXISTS message_stars_user_idx
  ON public.message_stars (user_id, created_at DESC);

ALTER TABLE public.message_stars ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS message_stars_select ON public.message_stars;
CREATE POLICY message_stars_select ON public.message_stars FOR SELECT
  USING (user_id = auth.uid());
DROP POLICY IF EXISTS message_stars_insert ON public.message_stars;
CREATE POLICY message_stars_insert ON public.message_stars FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_conversation_member(conversation_id)
    AND EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND m.conversation_id = message_stars.conversation_id
    )
  );
DROP POLICY IF EXISTS message_stars_delete ON public.message_stars;
CREATE POLICY message_stars_delete ON public.message_stars FOR DELETE
  USING (user_id = auth.uid());

-- 3. Pathbot messages ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pathbot_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE CASCADE,
  -- The chat message that summoned Pathbot (an @Pathbot), when there is one.
  reply_to_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 8000),
  -- What Pathbot did for the user on this turn: [{kind, label, ...}].
  actions jsonb NOT NULL DEFAULT '[]'::jsonb,
  citations jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pathbot_messages_private_idx
  ON public.pathbot_messages (owner_id, created_at)
  WHERE conversation_id IS NULL;
CREATE INDEX IF NOT EXISTS pathbot_messages_conversation_idx
  ON public.pathbot_messages (conversation_id, created_at)
  WHERE conversation_id IS NOT NULL;

ALTER TABLE public.pathbot_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pathbot_messages_select ON public.pathbot_messages;
CREATE POLICY pathbot_messages_select ON public.pathbot_messages FOR SELECT
  USING (
    (conversation_id IS NULL AND owner_id = auth.uid())
    OR (conversation_id IS NOT NULL AND public.is_conversation_member(conversation_id))
  );
-- No INSERT or UPDATE policy: only the edge function (service role) writes.
DROP POLICY IF EXISTS pathbot_messages_delete ON public.pathbot_messages;
CREATE POLICY pathbot_messages_delete ON public.pathbot_messages FOR DELETE
  USING (conversation_id IS NULL AND owner_id = auth.uid());

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'pathbot_messages'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.pathbot_messages';
  END IF;
END $$;
