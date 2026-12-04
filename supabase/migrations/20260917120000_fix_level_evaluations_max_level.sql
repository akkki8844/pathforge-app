-- The Journey now has 15 levels (src/lib/journeyLevels.ts MAX_LEVEL = 15),
-- but level_evaluations still capped `level` at 10 from when the journey
-- only had 10 levels. Every AI evaluation for levels 11-15 failed to save
-- ("Could not save evaluation") because it violated this stale constraint.
ALTER TABLE public.level_evaluations DROP CONSTRAINT level_eval_level_check;
ALTER TABLE public.level_evaluations ADD CONSTRAINT level_eval_level_check CHECK (level >= 1 AND level <= 15);
