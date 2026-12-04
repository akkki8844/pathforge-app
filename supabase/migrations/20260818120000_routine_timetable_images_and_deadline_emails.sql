-- Routine, part two: an image timetable, and deadline reminder emails.
--
-- Two additions to the Routine schema laid down by 20260817120000, plus two
-- columns on user_preferences. Each is here for a reason the existing schema
-- could not already serve:
--
--   * `routine_timetable_images` — a student who already has a printed or
--     school-issued timetable should not have to retype it into the grid
--     editor. The uploaded file itself is the artefact of record, so this
--     table stores a pointer into private storage and nothing else. It is
--     deliberately NOT a source for `buildAgenda`: an image is a picture, and
--     inventing class times from it would be fabrication. `routine_classes`
--     remains the only structured timetable.
--   * `routine_deadline_notifications` — the send-log that makes "never mail
--     the same deadline twice" true rather than hoped for. The existing
--     precedent (send-activity-reminders) dedupes only by passing an
--     `idempotencyKey` string downstream, which no database constraint
--     enforces; a re-run of the cron therefore relies entirely on the mail
--     provider honouring it. Here the UNIQUE constraint *is* the check: the
--     sender inserts the row first and only mails if the insert won.
--   * `user_preferences.timezone` — every date figure in Routine is computed
--     in the browser's local zone. A server-side cron asking "is this due
--     tomorrow" has no browser, so it needs the zone stored. UTC default keeps
--     existing rows valid and errs towards mailing at a defensible hour rather
--     than not at all.
--   * `user_preferences.deadline_lead_days` — the lead times are a user
--     preference, not a constant compiled into the sender.

-- ── Timetable images ─────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.routine_timetable_images (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- UNIQUE: one official timetable image per student. "Replace" is therefore
  -- an upsert on this column rather than a separate delete-then-insert path
  -- that could leave a user with two rows and an ambiguous timetable.
  user_id      uuid NOT NULL DEFAULT auth.uid()
                 REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE,
  storage_path text NOT NULL,
  mime_type    text NOT NULL,
  file_size    integer NOT NULL,
  original_name text,
  uploaded_at  timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_timetable_images_mime CHECK (
    mime_type IN ('image/png','image/jpeg','image/jpg')
  ),
  CONSTRAINT routine_timetable_images_size CHECK (file_size > 0 AND file_size <= 10485760)
);

DROP TRIGGER IF EXISTS routine_timetable_images_touch ON public.routine_timetable_images;
CREATE TRIGGER routine_timetable_images_touch
  BEFORE UPDATE ON public.routine_timetable_images
  FOR EACH ROW EXECUTE FUNCTION public.routine_touch_updated_at();

-- ── Deadline notification send-log ───────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.routine_deadline_notifications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Polymorphic by source table rather than five nullable FKs, matching the
  -- `routine_focus_sessions.target_type` precedent. This is a historical log:
  -- if the task is later deleted the fact that we mailed about it still
  -- happened, and an orphaned row here is harmless because the sender's
  -- candidate query joins the live source table on every run.
  source_table text NOT NULL CHECK (
    source_table IN ('routine_tasks','routine_reminders','routine_events')
  ),
  source_id    uuid NOT NULL,
  -- Days of lead time: 3 = "three days out", 0 = "due today".
  lead_days    smallint NOT NULL CHECK (lead_days BETWEEN 0 AND 30),
  -- The deadline the notification was sent *about*. If the user moves the
  -- deadline this changes, so the (source, lead, due) triple no longer
  -- matches and a fresh reminder is correctly allowed for the new date.
  due_at       timestamptz NOT NULL,
  sent_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT routine_deadline_notifications_once
    UNIQUE (source_table, source_id, lead_days, due_at)
);

CREATE INDEX IF NOT EXISTS routine_deadline_notifications_user_idx
  ON public.routine_deadline_notifications (user_id, sent_at DESC);

-- ── Row level security ───────────────────────────────────────────────────
-- Same four self-scoped policies as the original ten tables, except that the
-- send-log is read-only to its owner: only the service-role sender writes it,
-- and a client that could insert there could silently suppress its own
-- reminders (or, worse, someone else's if the owner column were forgeable).
DO $$
BEGIN
  EXECUTE 'ALTER TABLE public.routine_timetable_images ENABLE ROW LEVEL SECURITY';

  DROP POLICY IF EXISTS routine_timetable_images_select_own ON public.routine_timetable_images;
  CREATE POLICY routine_timetable_images_select_own ON public.routine_timetable_images
    FOR SELECT USING (auth.uid() = user_id);

  DROP POLICY IF EXISTS routine_timetable_images_insert_own ON public.routine_timetable_images;
  CREATE POLICY routine_timetable_images_insert_own ON public.routine_timetable_images
    FOR INSERT WITH CHECK (auth.uid() = user_id);

  DROP POLICY IF EXISTS routine_timetable_images_update_own ON public.routine_timetable_images;
  CREATE POLICY routine_timetable_images_update_own ON public.routine_timetable_images
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

  DROP POLICY IF EXISTS routine_timetable_images_delete_own ON public.routine_timetable_images;
  CREATE POLICY routine_timetable_images_delete_own ON public.routine_timetable_images
    FOR DELETE USING (auth.uid() = user_id);

  EXECUTE 'ALTER TABLE public.routine_deadline_notifications ENABLE ROW LEVEL SECURITY';

  DROP POLICY IF EXISTS routine_deadline_notifications_select_own ON public.routine_deadline_notifications;
  CREATE POLICY routine_deadline_notifications_select_own ON public.routine_deadline_notifications
    FOR SELECT USING (auth.uid() = user_id);
END;
$$;

-- ── Realtime ─────────────────────────────────────────────────────────────
DO $$
BEGIN
  EXECUTE 'ALTER TABLE public.routine_timetable_images REPLICA IDENTITY FULL';
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.routine_timetable_images;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
END;
$$;

-- ── Private storage for the uploaded image ───────────────────────────────
-- Private bucket, folder-scoped to the owner's uid, exactly as `proof-uploads`
-- and `advisor-uploads` are. The app reads it only through a short-lived
-- signed URL; there is no public URL that resolves.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'routine-timetable-images',
  'routine-timetable-images',
  false,
  5242880,
  ARRAY['image/png','image/jpeg','image/jpg']
)
ON CONFLICT (id) DO UPDATE
  SET public             = EXCLUDED.public,
      file_size_limit    = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "routine_timetable_images_owner_insert" ON storage.objects;
CREATE POLICY "routine_timetable_images_owner_insert"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'routine-timetable-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "routine_timetable_images_owner_select" ON storage.objects;
CREATE POLICY "routine_timetable_images_owner_select"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'routine-timetable-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- UPDATE as well as INSERT: the client uploads with `upsert: true` so a
-- replacement overwrites the same object rather than accumulating orphans,
-- and Storage checks the UPDATE policy on that path.
DROP POLICY IF EXISTS "routine_timetable_images_owner_update" ON storage.objects;
CREATE POLICY "routine_timetable_images_owner_update"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'routine-timetable-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  )
  WITH CHECK (
    bucket_id = 'routine-timetable-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

DROP POLICY IF EXISTS "routine_timetable_images_owner_delete" ON storage.objects;
CREATE POLICY "routine_timetable_images_owner_delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'routine-timetable-images'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- ── Notification preferences the sender reads ────────────────────────────
ALTER TABLE public.user_preferences
  -- IANA zone name, captured client-side from
  -- Intl.DateTimeFormat().resolvedOptions().timeZone.
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'UTC',
  -- Which lead times this student gets. Configurable per the product's
  -- notification philosophy rather than a single rule baked into the cron.
  ADD COLUMN IF NOT EXISTS deadline_lead_days smallint[] NOT NULL DEFAULT '{3,1,0}';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.user_preferences'::regclass
      AND conname  = 'user_preferences_deadline_lead_days_check'
  ) THEN
    ALTER TABLE public.user_preferences
      ADD CONSTRAINT user_preferences_deadline_lead_days_check
      CHECK (
        array_length(deadline_lead_days, 1) IS NULL
        OR (array_length(deadline_lead_days, 1) <= 6
            AND deadline_lead_days <@ ARRAY[0,1,2,3,5,7,14,30]::smallint[])
      );
  END IF;
END;
$$;

COMMENT ON TABLE public.routine_timetable_images IS
  'The student''s uploaded timetable image. A display artefact, not a data source: nothing derives class times from it, because nothing has parsed it. One row per user; replacing the image upserts this row.';
COMMENT ON TABLE public.routine_deadline_notifications IS
  'Send-log for deadline reminder emails. UNIQUE (source_table, source_id, lead_days, due_at) is the dedup: the sender inserts before mailing and skips on conflict, so a cron retry cannot double-send. due_at is part of the key so moving a deadline legitimately re-arms the reminder.';
-- ── Cron registration (applied out-of-band, recorded here) ───────────────
-- pg_cron jobs are not version-controlled in this repo — `process-email-queue`,
-- `send-activity-reminders` and `lor-reminders` were all registered against the
-- live project rather than from a migration, and re-running a cron.schedule from
-- a migration would silently duplicate them on every re-apply. The exact
-- statement this feature needs is recorded here so it is not folklore:
--
--   SELECT cron.schedule(
--     'send-routine-deadline-reminders',
--     '0 * * * *',                    -- hourly: the sender gates on the
--     $$                              -- student's own 07:00–10:00 local window,
--     SELECT net.http_post(           -- which a daily UTC job cannot hit for
--       url := 'https://<project>.supabase.co/functions/v1/send-routine-deadline-reminders',
--       headers := jsonb_build_object(
--         'Content-Type', 'application/json',
--         'Authorization', 'Bearer <service-role-key>'
--       ),
--       body := '{}'::jsonb
--     );
--     $$
--   );
--
-- Copy the header shape from the existing `send-activity-reminders` job rather
-- than retyping the key. The edge function must be deployed first; until it is,
-- the job simply logs a 404 each hour and self-heals on deploy.

COMMENT ON COLUMN public.user_preferences.timezone IS
  'IANA zone name. Server-side jobs need it because every Routine date figure is otherwise computed in the browser''s local zone.';
