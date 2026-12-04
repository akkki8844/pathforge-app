-- The recommender portal has never worked. This migration supplies the schema
-- it was written against.
--
-- supabase/functions/lor-portal/index.ts calls two security-definer RPCs:
--
--   get_recommender_invite(_token)
--   submit_recommender_letter(_token, _file_path, _notes)
--
-- Neither exists. They appear in none of the 151 migrations and in none of the
-- generated types in src/integrations/supabase/types.ts (which is produced from
-- the live database, so they were not created out-of-band via the dashboard
-- either). Every call therefore came back as a PostgREST "function not found"
-- error, which the handler rethrows -- so /lor/portal/:token returned a 500 for
-- both `load` and `submit`, for every visitor, since the day it shipped.
--
-- Three more pieces were missing alongside them:
--   * recommenders.letter_file_path / letter_uploaded_at / letter_notes, which
--     src/hooks/useRecommenders.ts:35-37 declares on the Recommender type. The
--     query uses select("*") so this read as `undefined` instead of erroring --
--     which is why the gap stayed invisible in the UI.
--   * the `lor-letters` storage bucket. Two migrations write RLS policies for
--     it (20260625144550, 20260713053509) but nothing ever created it, so the
--     upload in lor-portal would have failed even with the RPCs in place.
--   * the recommender_invites table itself, which src/hooks/useRecommenderInvites.ts
--     queries and which src/components/lor/PortalLinkSection.tsx renders. The UI
--     for minting, rotating and copying a portal link has shipped all along; it
--     just had nothing behind it.
--
-- Column names below follow that hook's Invite interface exactly -- including
-- `last_used_at` rather than the more obvious `used_at` -- so its select("*")
-- keeps working unchanged.

-- ---------------------------------------------------------------------------
-- 1. Columns the letter lands in
-- ---------------------------------------------------------------------------

ALTER TABLE public.recommenders
  ADD COLUMN IF NOT EXISTS letter_file_path   text,
  ADD COLUMN IF NOT EXISTS letter_uploaded_at timestamptz,
  ADD COLUMN IF NOT EXISTS letter_notes       text;

-- ---------------------------------------------------------------------------
-- 2. Private bucket for the uploaded letters
-- ---------------------------------------------------------------------------

-- Idempotent: the policies in 20260625144550 and 20260713053509 already assume
-- this bucket, and re-running must not clobber a bucket that exists.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('lor-letters', 'lor-letters', false, 15728640)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Invite tokens
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.recommender_invites (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recommender_id uuid NOT NULL REFERENCES public.recommenders(id) ON DELETE CASCADE,
  user_id        uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token          text NOT NULL UNIQUE,
  -- Defaulted so a client insert that omits it still produces a bounded link.
  expires_at     timestamptz NOT NULL DEFAULT (now() + interval '60 days'),
  revoked_at     timestamptz,
  last_used_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.recommender_invites ENABLE ROW LEVEL SECURITY;

-- The student reads their own invites -- token included, since
-- PortalLinkSection.tsx builds the shareable URL from it client-side.
CREATE POLICY "Users read own recommender invites"
  ON public.recommender_invites FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Revoking is a plain UPDATE from the browser (useRecommenderInvites.revoke).
-- Scoped to rows the caller owns; the WITH CHECK stops a student from moving an
-- invite onto somebody else's recommender.
CREATE POLICY "Users revoke own recommender invites"
  ON public.recommender_invites FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- No INSERT policy: minting goes through create_recommender_invite() so the
-- token is generated server-side and the expiry window cannot be set by the
-- caller. A client-chosen `expires_at` of year 3000 would otherwise defeat the
-- point of an expiring link.
GRANT SELECT, UPDATE ON public.recommender_invites TO authenticated;
GRANT ALL ON public.recommender_invites TO service_role;

CREATE INDEX IF NOT EXISTS recommender_invites_recommender_idx
  ON public.recommender_invites (recommender_id, created_at DESC);

-- Tokens are stored as issued rather than hashed. They are capability URLs that
-- already sit in plaintext in the recommender's inbox, the student who owns the
-- row is the one meant to copy and send it, and every token is both expiring and
-- revocable. Hashing would also break PortalLinkSection.tsx, which reconstructs
-- the share URL from the stored value on every render.

-- ---------------------------------------------------------------------------
-- 4. Mint / revoke -- called by the student
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_recommender_invite(
  _recommender_id uuid,
  _valid_days     integer DEFAULT 60
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user  uuid := auth.uid();
  v_rec   public.recommenders;
  v_token text;
  v_days  integer := LEAST(GREATEST(COALESCE(_valid_days, 60), 1), 365);
BEGIN
  IF v_user IS NULL THEN
    RETURN jsonb_build_object('error', 'unauthenticated');
  END IF;

  -- Ownership check. SECURITY DEFINER bypasses RLS, so this predicate IS the
  -- authorisation -- without it any signed-in user could mint a portal link for
  -- somebody else's recommender.
  SELECT * INTO v_rec
  FROM public.recommenders
  WHERE id = _recommender_id AND user_id = v_user;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;

  -- 256 bits from two gen_random_uuid() calls. Deliberately avoids
  -- pgcrypto's gen_random_bytes: gen_random_uuid is core since PG13 and needs
  -- no extension, so this cannot fail on a project where pgcrypto lives in an
  -- unexpected schema.
  v_token := replace(gen_random_uuid()::text, '-', '')
          || replace(gen_random_uuid()::text, '-', '');

  -- One live link per recommender: minting a new one retires the old, so a
  -- forwarded stale URL stops working.
  UPDATE public.recommender_invites
    SET revoked_at = now()
    WHERE recommender_id = _recommender_id
      AND revoked_at IS NULL
      AND last_used_at IS NULL;

  INSERT INTO public.recommender_invites (recommender_id, user_id, token, expires_at)
  VALUES (_recommender_id, v_user, v_token, now() + make_interval(days => v_days));

  RETURN jsonb_build_object(
    'ok',         true,
    'token',      v_token,
    'expires_at', now() + make_interval(days => v_days)
  );
END;
$function$;

-- Revoking needs no RPC: useRecommenderInvites.revoke sets revoked_at directly,
-- gated by the UPDATE policy above.

-- ---------------------------------------------------------------------------
-- 5. Read / submit -- called by lor-portal with the service role
-- ---------------------------------------------------------------------------

-- Returns exactly the shape src/pages/LorPortal.tsx destructures: either
-- { error: 'invalid' | 'expired' | 'revoked' }, whose three codes are the three
-- keys of the `copy` map in its ErrorState component, or the invite payload.
CREATE OR REPLACE FUNCTION public.get_recommender_invite(_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  inv     public.recommender_invites;
  rec     public.recommenders;
  student text;
BEGIN
  IF _token IS NULL OR length(_token) < 16 THEN
    RETURN jsonb_build_object('error', 'invalid');
  END IF;

  SELECT * INTO inv FROM public.recommender_invites WHERE token = _token;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid');
  END IF;

  -- Revoked before expired: an explicitly withdrawn link should say so even
  -- once its window has also lapsed.
  IF inv.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'revoked');
  END IF;
  IF inv.expires_at <= now() THEN
    RETURN jsonb_build_object('error', 'expired');
  END IF;

  SELECT * INTO rec FROM public.recommenders WHERE id = inv.recommender_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid');
  END IF;

  -- profiles is keyed by user_id; `id` is a separate surrogate PK.
  SELECT COALESCE(NULLIF(TRIM(p.full_name), ''), p.username, 'A student')
    INTO student
    FROM public.profiles p
   WHERE p.user_id = inv.user_id;

  RETURN jsonb_build_object(
    'ok',           true,
    'user_id',      inv.user_id,
    'student_name', COALESCE(student, 'A student'),
    'expires_at',   inv.expires_at,
    -- Only the fields the portal renders. The recommender is an unauthenticated
    -- third party, so nothing else about the student's row leaves the database.
    'recommender',  jsonb_build_object(
      'id',                      rec.id,
      'name',                    rec.name,
      'subject',                 rec.subject,
      'school',                  rec.school,
      'due_date',                rec.due_date,
      'submitted_at',            rec.submitted_at,
      'last_packet_artifact_id', rec.last_packet_artifact_id
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_recommender_letter(
  _token     text,
  _file_path text,
  _notes     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  inv public.recommender_invites;
BEGIN
  IF _token IS NULL OR _file_path IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid');
  END IF;

  -- Re-check the token here rather than trusting the caller's earlier `load`.
  -- lor-portal validates before uploading, but this function is the only thing
  -- standing between an arbitrary token and a write to a student's row.
  SELECT * INTO inv FROM public.recommender_invites WHERE token = _token FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid');
  END IF;
  IF inv.revoked_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'revoked');
  END IF;
  IF inv.expires_at <= now() THEN
    RETURN jsonb_build_object('error', 'expired');
  END IF;
  -- Single use. Without this, anyone who ever saw the URL -- a forwarded email,
  -- a shared screen -- could come back later and overwrite the real letter with
  -- their own. A genuine replacement goes through a fresh link from the student,
  -- which also leaves them an audit point.
  IF inv.last_used_at IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'revoked');
  END IF;

  UPDATE public.recommenders
    SET letter_file_path   = _file_path,
        letter_uploaded_at = now(),
        letter_notes       = _notes,
        status             = 'submitted',
        submitted_at       = COALESCE(submitted_at, now()),
        updated_at         = now()
    WHERE id = inv.recommender_id;

  -- Burn the token; the guard above rejects any later use of it.
  UPDATE public.recommender_invites
    SET last_used_at = now()
    WHERE id = inv.id;

  RETURN jsonb_build_object('ok', true, 'recommender_id', inv.recommender_id);
END;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Grants
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.create_recommender_invite(uuid, integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_recommender_invite(uuid, integer) TO authenticated;

-- The portal is an unauthenticated surface, but it reaches these through the
-- edge function's service-role client -- never directly. Leaving them callable
-- by anon would turn get_recommender_invite into a token oracle.
REVOKE ALL ON FUNCTION public.get_recommender_invite(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_recommender_invite(text) TO service_role;

REVOKE ALL ON FUNCTION public.submit_recommender_letter(text, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_recommender_letter(text, text, text) TO service_role;
