-- ============================================================================
-- Chat polls.
-- ============================================================================
--
-- One poll per message: the poll IS the message's payload, the same way an
-- attachment or a reaction hangs off a message rather than living beside it.
-- `message_polls` and `message_poll_options` are set once at send time and
-- never edited after — changing a live poll's question or options out from
-- under people who already voted is its own can of worms and not something
-- any messenger actually does. `message_poll_votes` is the only table that
-- keeps changing, and a vote is retractable (DELETE) so tapping an option
-- again removes it, same as a reaction.
--
-- Visibility rides `is_message_visible()` / `is_conversation_member()`, the
-- same helpers `message_reactions` already uses — a poll a member can't see
-- the message for is a poll they can't see the votes for either.

CREATE TABLE public.message_polls (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- One poll per message. Cascades with the message, same as reactions and
  -- attachments -- deleting a message takes its poll and votes with it.
  message_id     uuid NOT NULL UNIQUE REFERENCES public.messages(id) ON DELETE CASCADE,
  question       text NOT NULL CHECK (length(btrim(question)) BETWEEN 1 AND 300),
  allow_multiple boolean NOT NULL DEFAULT false,
  created_by     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.message_poll_options (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id  uuid NOT NULL REFERENCES public.message_polls(id) ON DELETE CASCADE,
  label    text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 120),
  position smallint NOT NULL DEFAULT 0
);

CREATE TABLE public.message_poll_votes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id    uuid NOT NULL REFERENCES public.message_polls(id) ON DELETE CASCADE,
  option_id  uuid NOT NULL REFERENCES public.message_poll_options(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- One vote per option per person. A single-choice poll's "only one option
  -- at a time" rule is enforced client-side (it retracts the old vote before
  -- casting the new one) rather than here, because the database has no way
  -- to know which options belong to the same *single-choice* poll without
  -- this constraint already blocking the legitimate multi-choice case too.
  UNIQUE (option_id, user_id)
);

CREATE INDEX message_polls_message ON public.message_polls (message_id);
CREATE INDEX message_poll_options_poll ON public.message_poll_options (poll_id, position);
CREATE INDEX message_poll_votes_poll ON public.message_poll_votes (poll_id);
CREATE INDEX message_poll_votes_option ON public.message_poll_votes (option_id);

ALTER TABLE public.message_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_poll_votes ENABLE ROW LEVEL SECURITY;

-- Polls ---------------------------------------------------------
CREATE POLICY message_polls_select ON public.message_polls FOR SELECT
  USING (public.is_message_visible(message_id));
CREATE POLICY message_polls_insert ON public.message_polls FOR INSERT
  WITH CHECK (
    created_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.messages m
      WHERE m.id = message_id AND m.sender_id = auth.uid()
    )
  );
-- No UPDATE policy: a poll's question and options are fixed at send time.
CREATE POLICY message_polls_delete ON public.message_polls FOR DELETE
  USING (created_by = auth.uid());

-- Options ---------------------------------------------------------
CREATE POLICY message_poll_options_select ON public.message_poll_options FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.message_polls p
      WHERE p.id = poll_id AND public.is_message_visible(p.message_id)
    )
  );
CREATE POLICY message_poll_options_insert ON public.message_poll_options FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.message_polls p
      WHERE p.id = poll_id AND p.created_by = auth.uid()
    )
  );

-- Votes ---------------------------------------------------------
CREATE POLICY message_poll_votes_select ON public.message_poll_votes FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.message_polls p
      WHERE p.id = poll_id AND public.is_message_visible(p.message_id)
    )
  );
CREATE POLICY message_poll_votes_insert ON public.message_poll_votes FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.message_polls p
      WHERE p.id = poll_id AND public.is_message_visible(p.message_id)
    )
  );
CREATE POLICY message_poll_votes_delete ON public.message_poll_votes FOR DELETE
  USING (user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.message_polls TO authenticated;
GRANT SELECT, INSERT ON public.message_poll_options TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.message_poll_votes TO authenticated;

-- Realtime — same shape as the rest of Communications: REPLICA IDENTITY FULL
-- so a DELETE payload (a retracted vote) still carries the option/user it
-- belonged to, and added to the publication so a vote lands on every open
-- thread without a refresh.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['message_polls','message_poll_options','message_poll_votes'] LOOP
    EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', t);
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
      WHEN undefined_object THEN NULL;
    END;
  END LOOP;
END;
$$;