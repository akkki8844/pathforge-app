-- ============================================================================
-- message_attachments was left out of the original realtime publication.
-- ============================================================================
--
-- Confirmed directly against the live database: `messages`, `conversations`,
-- `conversation_members`, `message_reactions`, `message_polls` and its two
-- child tables are all registered in `supabase_realtime`, but
-- `message_attachments` never was — a plain oversight in the original
-- `20260819041215_...` migration's registration array. The client already has
-- a `postgres_changes` INSERT handler for it (`useMessages.ts`), written
-- against the assumption every satellite table was published the same way the
-- others are; it has simply never fired, because Postgres never emits the
-- change in the first place.
--
-- Net effect: someone else's attachment landing in a conversation you already
-- have open showed up only after a manual refetch, while the message's own
-- text (and its reactions, and a poll on it) updated live. Same bug family as
-- the missing conversation-list subscription, different table.
DO $$
BEGIN
  ALTER TABLE public.message_attachments REPLICA IDENTITY FULL;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.message_attachments;
  EXCEPTION
    WHEN duplicate_object THEN NULL;   -- already published
    WHEN undefined_object THEN NULL;   -- publication absent in this environment
  END;
END;
$$;
