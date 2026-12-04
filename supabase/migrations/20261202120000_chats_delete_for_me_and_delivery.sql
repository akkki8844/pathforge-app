-- Chats: "delete for me" and delivered receipts.
--
-- 1. message_hides: one row per (user, message) the person has removed from
--    their own view. Private to them; the message stays for everyone else.
--    ("Delete for everyone" is still the author's soft delete on messages.)
-- 2. conversation_members.delivered_at: when this member's app last received
--    the conversation's newest message. The sender's ticks read it:
--    one tick sent, two grey ticks delivered, two blue ticks read.
-- 3. comms_ack_delivered(): stamps delivered_at on the caller's own rows that
--    are behind their conversation's last message, in one statement.

-- 1. Hidden messages -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.message_hides (
  user_id uuid NOT NULL DEFAULT auth.uid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, message_id)
);
CREATE INDEX IF NOT EXISTS message_hides_user_conversation_idx
  ON public.message_hides (user_id, conversation_id);

ALTER TABLE public.message_hides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS message_hides_select ON public.message_hides;
CREATE POLICY message_hides_select ON public.message_hides FOR SELECT
  USING (user_id = auth.uid());
DROP POLICY IF EXISTS message_hides_insert ON public.message_hides;
CREATE POLICY message_hides_insert ON public.message_hides FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_conversation_member(conversation_id)
    AND EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND m.conversation_id = message_hides.conversation_id
    )
  );
DROP POLICY IF EXISTS message_hides_delete ON public.message_hides;
CREATE POLICY message_hides_delete ON public.message_hides FOR DELETE
  USING (user_id = auth.uid());

-- 2. Delivered receipts ----------------------------------------------------
-- The existing UPDATE policy (own row only) already covers this column.
ALTER TABLE public.conversation_members
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz;

-- 3. Acknowledge delivery --------------------------------------------------
-- SECURITY INVOKER: RLS still limits this to the caller's own membership rows.
CREATE OR REPLACE FUNCTION public.comms_ack_delivered()
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  UPDATE public.conversation_members cm
  SET delivered_at = now()
  FROM public.conversations c
  WHERE cm.user_id = auth.uid()
    AND c.id = cm.conversation_id
    AND c.last_message_at IS NOT NULL
    AND (cm.delivered_at IS NULL OR cm.delivered_at < c.last_message_at);
$$;
REVOKE EXECUTE ON FUNCTION public.comms_ack_delivered() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.comms_ack_delivered() TO authenticated;
