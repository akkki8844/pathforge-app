-- Chat messages in the notification bell.
--
-- Until now a message only showed as a badge on the chat list: nothing was
-- written to public.notifications, so a person who was away from the app (or
-- on another page) learned about a message only by coming back and looking.
--
-- One notification per person per conversation, kept up to date in place:
--   * a new message in a conversation that already has an unread chat
--     notification for the person rewrites that row (newest text, new time)
--     instead of adding another, so a busy group is one line in the bell, not
--     fifty;
--   * the row is tagged sender_role = 'chat:<conversation id>', which is how
--     the bell knows where to take the person (no new column on notifications);
--   * a muted conversation stays quiet unless the message names the person;
--   * reading the conversation (advancing last_read_at) marks its notification
--     read.
--
-- Both functions are SECURITY DEFINER because ordinary users have no INSERT
-- policy on notifications, and neither can ever stop a message from being
-- sent: any error in here is reported as a warning and swallowed.

CREATE OR REPLACE FUNCTION public.comms_notify_new_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _role     text := 'chat:' || NEW.conversation_id::text;
  _kind     text;
  _ctitle   text;
  _sender   text;
  _snippet  text;
  _member   record;
  _title    text;
  _message  text;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT c.kind, c.title INTO _kind, _ctitle
  FROM public.conversations c WHERE c.id = NEW.conversation_id;

  SELECT NULLIF(btrim(p.full_name), '') INTO _sender
  FROM public.profiles p WHERE p.user_id = NEW.sender_id;
  _sender := COALESCE(_sender, 'Someone');

  _snippet := left(regexp_replace(btrim(COALESCE(NEW.body, '')), '\s+', ' ', 'g'), 140);
  IF _snippet = '' THEN
    _snippet := 'Sent an attachment';
  END IF;

  IF _kind = 'dm' THEN
    _title := _sender;
    _message := _snippet;
  ELSE
    _title := COALESCE(NULLIF(btrim(_ctitle), ''), 'Group chat');
    _message := _sender || ': ' || _snippet;
  END IF;

  FOR _member IN
    SELECT cm.user_id, cm.muted
    FROM public.conversation_members cm
    WHERE cm.conversation_id = NEW.conversation_id
      AND cm.user_id <> NEW.sender_id
  LOOP
    IF _member.muted AND NOT (_member.user_id = ANY (COALESCE(NEW.mentions, '{}'::uuid[]))) THEN
      CONTINUE;
    END IF;

    UPDATE public.notifications n
       SET title = _title,
           message = _message,
           sender_id = NEW.sender_id,
           created_at = now()
     WHERE n.user_id = _member.user_id
       AND n.sender_role = _role
       AND n.is_read = false;

    IF NOT FOUND THEN
      INSERT INTO public.notifications (user_id, sender_id, sender_role, title, message)
      VALUES (_member.user_id, NEW.sender_id, _role, _title, _message);
    END IF;
  END LOOP;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'comms_notify_new_message: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.comms_notify_new_message() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS comms_notify_new_message ON public.messages;
CREATE TRIGGER comms_notify_new_message
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.comms_notify_new_message();

CREATE OR REPLACE FUNCTION public.comms_clear_chat_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.last_read_at IS NOT NULL
     AND (OLD.last_read_at IS NULL OR NEW.last_read_at > OLD.last_read_at) THEN
    UPDATE public.notifications n
       SET is_read = true,
           read_at = now()
     WHERE n.user_id = NEW.user_id
       AND n.sender_role = 'chat:' || NEW.conversation_id::text
       AND n.is_read = false;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'comms_clear_chat_notification: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.comms_clear_chat_notification() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS comms_clear_chat_notification ON public.conversation_members;
CREATE TRIGGER comms_clear_chat_notification
  AFTER UPDATE OF last_read_at ON public.conversation_members
  FOR EACH ROW EXECUTE FUNCTION public.comms_clear_chat_notification();
