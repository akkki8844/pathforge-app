-- Journey levels would not submit.
--
-- The live journey_submit_stage validated stage ids against the pattern
-- "<major>-l<level>-<slug>", but the app's stages are numbered "<level>.<n>"
-- (src/lib/journeyLevels.ts STAGES, e.g. "3.1"), and proof_submissions stores
-- the same ids. Every new claim raised 'invalid stage id', even after the
-- proof was approved. Task ids also carry the student's curriculum
-- ("fin-l1-courses-IB"), so upper case failed the task-id check.
--
-- Rebased (2026-12-03) on the live function from drizzle migration
-- 0013_journey_resubmit_and_testprep_guests.sql, which made re-submits of an
-- already-banked stage an early no-op. That behaviour is kept unchanged. The
-- changes here:
--   * stage ids: "<level>.<n>" accepted as well as the older form;
--   * task ids: upper case and the characters curricula use;
--   * the proof lookup names proof_submissions.stage_id explicitly (bare
--     stage_id there is ambiguous with the parameter in PL/pgSQL);
--   * NULL submitted_stage_ids / completed_milestones are treated as empty.

CREATE OR REPLACE FUNCTION public.journey_submit_stage(stage_id text, task_ids text[])
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  uid UUID := auth.uid();
  row_rec RECORD;
  awarded INTEGER := 0;
  already BOOLEAN := false;
  has_proof BOOLEAN := false;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'auth required'; END IF;

  -- "<level>.<n>" (levels 1-15, stages 1-20), plus the older
  -- "<major>-l<level>-<slug>" form so nothing already in use breaks.
  IF stage_id IS NULL
     OR length(stage_id) > 80
     OR (stage_id !~ '^([1-9]|1[0-5])\.([1-9]|1[0-9]|20)$'
         AND stage_id !~ '^[a-z][a-z0-9]*-l([1-9]|1[0-5])-[a-z0-9][a-z0-9-]*$') THEN
    RAISE EXCEPTION 'invalid stage id';
  END IF;

  IF task_ids IS NOT NULL THEN
    IF cardinality(task_ids) > 30 THEN
      RAISE EXCEPTION 'too many task ids';
    END IF;
    IF EXISTS (
      SELECT 1 FROM unnest(task_ids) t
      WHERE t IS NULL OR length(t) > 120 OR t !~ '^[A-Za-z0-9][A-Za-z0-9:_. +&/-]*$'
    ) THEN
      RAISE EXCEPTION 'invalid task id';
    END IF;
  END IF;

  INSERT INTO public.journey_scores (user_id, journey_started, started_at)
  VALUES (uid, true, now())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO row_rec FROM public.journey_scores WHERE user_id = uid FOR UPDATE;
  already := COALESCE(row_rec.submitted_stage_ids ? stage_id, false);

  -- Already-banked stages are an idempotent no-op: nothing new is recorded
  -- without a fresh proof check.
  IF already THEN
    RETURN json_build_object('awarded_gems', 0, 'awarded_diamonds', 0, 'already_submitted', true);
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.proof_submissions ps
    WHERE ps.user_id = uid
      AND ps.stage_id = journey_submit_stage.stage_id
      AND ps.status = 'approved'
  ) INTO has_proof;
  IF NOT has_proof THEN
    RAISE EXCEPTION 'stage evidence not verified';
  END IF;
  awarded := 1;

  UPDATE public.journey_scores
  SET completed_milestones = COALESCE((
        SELECT jsonb_agg(DISTINCT x) FROM jsonb_array_elements_text(
          COALESCE(completed_milestones, '[]'::jsonb) ||
          to_jsonb(COALESCE(task_ids, ARRAY[]::TEXT[]))
        ) x
      ), '[]'::jsonb),
      submitted_stage_ids = COALESCE(submitted_stage_ids, '[]'::jsonb) || to_jsonb(stage_id),
      diamonds = COALESCE(diamonds,0) + awarded,
      last_level_at = now(),
      hearts_decay_anchor = now(),
      updated_at = now()
  WHERE user_id = uid;

  RETURN json_build_object('awarded_gems', awarded, 'awarded_diamonds', awarded, 'already_submitted', false);
END;
$function$;
