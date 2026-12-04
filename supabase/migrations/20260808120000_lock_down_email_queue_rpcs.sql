-- Lock down the pgmq email-queue wrappers and internal credit helpers.
--
-- CRITICAL (account takeover):
--   public.read_email_batch(queue_name, batch_size, vt) is SECURITY DEFINER and
--   was granted EXECUTE to `authenticated` with no authorisation check of its
--   own. It returns pgmq's raw `message` jsonb. The `auth_emails` queue carries
--   the fully rendered HTML of every password-recovery, magic-link, signup and
--   email-change message (see supabase/functions/auth-email-hook/index.ts:274),
--   each containing a single-use token URL.
--
--   Any user who signed up for a free account could therefore POST
--     /rest/v1/rpc/read_email_batch
--     {"queue_name":"auth_emails","batch_size":100,"vt":0}
--   trigger "forgot password" for an arbitrary address (including an admin),
--   poll this RPC, read the reset link straight out of the queue, and take over
--   that account. `vt` is caller-controlled, so a large value additionally
--   hides the message from the real dispatcher while the attacker uses it.
--
--   enqueue_email() had the same grant: an authenticated caller could push an
--   arbitrary {to, from, subject, html} payload into the queue, which
--   process-email-queue then delivers over Pathforge's verified sending domain
--   — an authenticated open relay for phishing. delete_email() and
--   move_to_dlq() allowed silently destroying pending mail.
--
-- These four wrappers are only ever called by edge functions holding the
-- service-role key (auth-email-hook, send-transactional-email,
-- process-email-queue). No client code calls them, so removing the client-role
-- grants is behaviour-preserving.
--
-- Defence in depth: revoking the grant is the fix, but each function also gets
-- an explicit service-role assertion so a future re-GRANT cannot silently
-- reopen the hole.

-- 1. Remove client-reachable EXECUTE grants -----------------------------------

REVOKE ALL ON FUNCTION public.read_email_batch(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enqueue_email(text, jsonb)               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_email(text, bigint)               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.move_to_dlq(text, text, bigint, jsonb)   FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.read_email_batch(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_email(text, jsonb)               TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_email(text, bigint)               TO service_role;
GRANT EXECUTE ON FUNCTION public.move_to_dlq(text, text, bigint, jsonb)   TO service_role;

-- 2. In-function service-role assertion --------------------------------------
-- auth.role() reflects the role claim of the verified JWT PostgREST authenticated
-- the request with, so it cannot be spoofed by a client. Bodies are otherwise
-- byte-identical to the deployed versions.

CREATE OR REPLACE FUNCTION public.read_email_batch(queue_name text, batch_size integer, vt integer)
RETURNS TABLE (msg_id bigint, read_ct integer, message jsonb)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pgmq
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  RETURN QUERY SELECT r.msg_id, r.read_ct, r.message FROM pgmq.read(queue_name, vt, batch_size) r;
EXCEPTION WHEN undefined_table THEN
  PERFORM pgmq.create(queue_name);
  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION public.enqueue_email(queue_name text, payload jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pgmq
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  RETURN pgmq.send(queue_name, payload);
EXCEPTION WHEN undefined_table THEN
  PERFORM pgmq.create(queue_name);
  RETURN pgmq.send(queue_name, payload);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_email(queue_name text, message_id bigint)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pgmq
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  RETURN pgmq.delete(queue_name, message_id);
EXCEPTION WHEN undefined_table THEN
  RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.move_to_dlq(source_queue text, dlq_name text, message_id bigint, payload jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pgmq
AS $$
DECLARE new_id BIGINT;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  SELECT pgmq.send(dlq_name, payload) INTO new_id;
  PERFORM pgmq.delete(source_queue, message_id);
  RETURN new_id;
EXCEPTION WHEN undefined_table THEN
  BEGIN
    PERFORM pgmq.create(dlq_name);
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  SELECT pgmq.send(dlq_name, payload) INTO new_id;
  BEGIN
    PERFORM pgmq.delete(source_queue, message_id);
  EXCEPTION WHEN undefined_table THEN
    NULL;
  END;
  RETURN new_id;
END;
$$;

-- CREATE OR REPLACE resets the ACL to the default (EXECUTE to PUBLIC), so the
-- revokes must be re-applied after the bodies are replaced.
REVOKE ALL ON FUNCTION public.read_email_batch(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enqueue_email(text, jsonb)               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_email(text, bigint)               FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.move_to_dlq(text, text, bigint, jsonb)   FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.read_email_batch(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_email(text, jsonb)               TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_email(text, bigint)               TO service_role;
GRANT EXECUTE ON FUNCTION public.move_to_dlq(text, text, bigint, jsonb)   TO service_role;

-- 3. Internal-only credit/plan helpers ---------------------------------------
-- roll_credit_windows(_user_id) is SECURITY DEFINER, takes an arbitrary user id
-- and performs no authorisation check, yet was executable by anon and PUBLIC.
-- It returns the whole public.user_credits row, so an unauthenticated caller
-- could enumerate any user's plan, expiry and remaining credit balance,
-- bypassing that table's RLS.
--
-- Its only callers -- consume_credits(), consume_advisor_credit() and
-- get_credits() -- are themselves SECURITY DEFINER, so they execute as the
-- function owner and are unaffected by these revokes.
REVOKE ALL ON FUNCTION public.roll_credit_windows(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.roll_credit_windows(uuid) TO service_role;

-- revert_user_if_expired(target_user_id) mutates another user's plan row with
-- no caller check. It is a no-op for a user with a live subscription, so the
-- impact is limited, but it is a cron/service concern and has no reason to be
-- reachable from a browser session.
REVOKE ALL ON FUNCTION public.revert_user_if_expired(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.revert_user_if_expired(uuid) TO service_role;

-- 4. Strip stray anon grants on admin-gated RPCs ------------------------------
-- admin_set_user_plan() does call is_admin() first, so this was not exploitable;
-- an EXECUTE grant to anon on a function that grants paid plans is still the
-- wrong default and only one edit away from being live.
REVOKE ALL ON FUNCTION public.admin_set_user_plan(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_plan(uuid, text, integer) TO authenticated, service_role;
