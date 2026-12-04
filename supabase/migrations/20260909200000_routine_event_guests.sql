-- Event guests: invite another Pathforge user, by email, to one specific
-- event. Deliberately scoped to exactly that — not a shared/joint calendar,
-- not a messaging system, no membership beyond a single invite record the
-- invitee can accept or decline. This is the one place in Routine a row
-- becomes visible to someone other than the user_id that owns it, so every
-- policy here is written to expose nothing beyond that single event.
CREATE TABLE IF NOT EXISTS public.routine_event_guests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id      uuid NOT NULL REFERENCES public.routine_events(id) ON DELETE CASCADE,
  inviter_id    uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  invitee_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  invitee_email text NOT NULL,
  status        text NOT NULL DEFAULT 'pending',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_event_guests_status CHECK (status IN ('pending', 'accepted', 'declined')),
  -- One invite per person per event — re-inviting the same email just leaves
  -- their existing row (and whatever they already answered) alone.
  CONSTRAINT routine_event_guests_unique UNIQUE (event_id, invitee_id)
);

CREATE INDEX IF NOT EXISTS routine_event_guests_event_idx ON public.routine_event_guests (event_id);
CREATE INDEX IF NOT EXISTS routine_event_guests_invitee_idx ON public.routine_event_guests (invitee_id);

DROP TRIGGER IF EXISTS routine_event_guests_touch ON public.routine_event_guests;
CREATE TRIGGER routine_event_guests_touch
  BEFORE UPDATE ON public.routine_event_guests
  FOR EACH ROW EXECUTE FUNCTION public.routine_touch_updated_at();

-- Resolves an email to a user id for invite purposes only, and returns
-- nothing else about that account. `profiles` itself only lets a user read
-- their own row, so without this a client could never turn "invite
-- jane@school.edu" into a real id — and a plain view over profiles would leak
-- every registered email to anyone who queried it, which this avoids by
-- returning only the one id a matching email resolves to (or nothing).
CREATE OR REPLACE FUNCTION public.resolve_user_id_by_email(_email text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT user_id FROM public.profiles WHERE lower(email) = lower(_email) LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_user_id_by_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_user_id_by_email(text) TO authenticated;

-- Whether _uid currently has a live (non-declined) invite to _event_id.
-- SECURITY DEFINER so the routine_events guest-read policy below can check
-- this without routine_event_guests needing a policy permissive enough to
-- let the checking query read rows it has no other business reading —
-- the same shape as teacher_can_view_student elsewhere in this schema.
CREATE OR REPLACE FUNCTION public.is_event_guest(_event_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.routine_event_guests
    WHERE event_id = _event_id AND invitee_id = _uid AND status <> 'declined'
  );
$$;

REVOKE ALL ON FUNCTION public.is_event_guest(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_event_guest(uuid, uuid) TO authenticated;

ALTER TABLE public.routine_event_guests ENABLE ROW LEVEL SECURITY;

-- The inviter manages the guest list on an event they own.
DROP POLICY IF EXISTS routine_event_guests_owner_all ON public.routine_event_guests;
CREATE POLICY routine_event_guests_owner_all ON public.routine_event_guests
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.routine_events e WHERE e.id = event_id AND e.user_id = auth.uid())
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.routine_events e WHERE e.id = event_id AND e.user_id = auth.uid())
  );

-- The invitee can see their own invite row...
DROP POLICY IF EXISTS routine_event_guests_invitee_select ON public.routine_event_guests;
CREATE POLICY routine_event_guests_invitee_select ON public.routine_event_guests
  FOR SELECT USING (auth.uid() = invitee_id);

DROP POLICY IF EXISTS routine_event_guests_invitee_update ON public.routine_event_guests;
CREATE POLICY routine_event_guests_invitee_update ON public.routine_event_guests
  FOR UPDATE USING (auth.uid() = invitee_id) WITH CHECK (auth.uid() = invitee_id);

-- ...but RLS alone only restricts which ROWS an invitee's update can touch,
-- not which COLUMNS — without this trigger a guest could rewrite their own
-- row's event_id to any event on the platform and grant themselves a read on
-- it via the policy below. A guest may only ever flip `status`.
CREATE OR REPLACE FUNCTION public.event_guests_restrict_invitee_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() = OLD.invitee_id AND auth.uid() <> NEW.inviter_id THEN
    IF NEW.event_id IS DISTINCT FROM OLD.event_id
      OR NEW.inviter_id IS DISTINCT FROM OLD.inviter_id
      OR NEW.invitee_id IS DISTINCT FROM OLD.invitee_id
      OR NEW.invitee_email IS DISTINCT FROM OLD.invitee_email
    THEN
      RAISE EXCEPTION 'A guest may only change their own response, nothing else about the invite.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS routine_event_guests_invitee_update_guard ON public.routine_event_guests;
CREATE TRIGGER routine_event_guests_invitee_update_guard
  BEFORE UPDATE ON public.routine_event_guests
  FOR EACH ROW EXECUTE FUNCTION public.event_guests_restrict_invitee_update();

-- A guest can read the one event they were invited to — nothing else the
-- owner has. This is the only cross-user SELECT policy anywhere in Routine.
DROP POLICY IF EXISTS routine_events_guest_select ON public.routine_events;
CREATE POLICY routine_events_guest_select ON public.routine_events
  FOR SELECT USING (public.is_event_guest(id, auth.uid()));

ALTER TABLE public.routine_event_guests REPLICA IDENTITY FULL;
DO $$
BEGIN
  EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.routine_event_guests';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;
