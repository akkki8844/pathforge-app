CREATE OR REPLACE FUNCTION public.journey_compute_scores(_uid uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  o public.outcomes_data%ROWTYPE;
  g text; s int; n int; tt text;
  gpa numeric := 0; rigor numeric := 0; tc numeric := 0;
  acad numeric := 0; act numeric := 0; lead numeric := 0; comp numeric := 0; tp numeric := 0;
  q numeric; d text; r jsonb; i int; v text; w numeric; m int; months int := 0;
  contribs numeric[] := '{}';
BEGIN
  SELECT gpa_range INTO g FROM public.onboarding_data WHERE user_id = _uid LIMIT 1;
  SELECT * INTO o FROM public.outcomes_data WHERE user_id = _uid;

  IF g IS NOT NULL AND g <> '' THEN
    IF g LIKE '%3.9%' OR g LIKE '%4.0%' OR g = '95-100%' THEN gpa := 45;
    ELSIF g LIKE '%3.8%' OR g IN ('90-94%','90-100%') THEN gpa := 40;
    ELSIF g LIKE '%3.5%' OR g = '85-89%' THEN gpa := 33;
    ELSIF g LIKE '%3.0%' OR g = '80-84%' THEN gpa := 25;
    ELSIF g LIKE '%2.5%' OR g = '70-79%' THEN gpa := 15;
    ELSE gpa := 8; END IF;
  END IF;

  IF o.user_id IS NOT NULL THEN
    tt := coalesce(o.test_type, 'none');
    s := CASE WHEN o.test_score ~ '^\s*\d+' THEN substring(o.test_score from '\d+')::int END;

    IF jsonb_typeof(o.courses) = 'array' AND jsonb_array_length(o.courses) > 0 THEN
      SELECT count(*) INTO n FROM jsonb_array_elements(o.courses) c
        WHERE c->>'level' IN ('AP','IB','Honors','A-Level','Dual Enrollment');
      rigor := CASE WHEN n > 0 THEN least(25, 25 * ln(1+n)/ln(7)) ELSE 0 END
               + least(10, jsonb_array_length(o.courses) * 1.2);
    END IF;
    IF tt <> 'none' AND s IS NOT NULL THEN
      IF tt = 'SAT' THEN tc := greatest(0, least(20, (s-1000)/600.0*20));
      ELSIF tt = 'ACT' THEN tc := greatest(0, least(20, (s-20)/16.0*20));
      ELSIF tt = 'PSAT' THEN tc := greatest(0, least(20, (s-800)/720.0*20)); END IF;
    END IF;

    IF jsonb_typeof(o.projects) = 'array' AND jsonb_array_length(o.projects) > 0 THEN
      n := jsonb_array_length(o.projects); q := 0;
      FOR r IN SELECT * FROM jsonb_array_elements(o.projects) LOOP
        d := coalesce(nullif(r->>'description',''), r->>'outcome', '');
        IF length(d) > 80 THEN q := q + 6; ELSIF length(d) > 30 THEN q := q + 3; END IF;
        IF coalesce(r->>'link','') <> '' OR coalesce(r->>'url','') <> '' THEN q := q + 3; END IF;
        IF d ~ '\d' THEN q := q + 4; END IF;
      END LOOP;
      act := least(100, least(55, 55*ln(1+n)/ln(7)) + least(45, q));
    END IF;

    IF jsonb_typeof(o.leadership_roles) = 'array' AND jsonb_array_length(o.leadership_roles) > 0 THEN
      w := 0;
      FOR r IN SELECT * FROM jsonb_array_elements(o.leadership_roles) LOOP
        v := coalesce(r->>'scope','Local');
        w := w + CASE WHEN v='International' THEN 1.2 WHEN v='National' THEN 1.0
                      WHEN v IN ('Regional','State') THEN 0.75 ELSE 0.5 END;
        m := CASE WHEN (r->>'duration_months') ~ '^\s*\d+' THEN substring(r->>'duration_months' from '\d+')::int ELSE 0 END;
        IF m > 0 THEN months := months + m; END IF;
      END LOOP;
      lead := least(100, CASE WHEN w > 0 THEN least(70, 70*ln(1+w)/ln(5)) ELSE 0 END + least(30, months*1.2));
    END IF;

    IF jsonb_typeof(o.competitions) = 'array' AND jsonb_array_length(o.competitions) > 0 THEN
      SELECT array_agg(x ORDER BY x DESC) INTO contribs FROM (
        SELECT (CASE coalesce(nullif(c->>'tier',''), nullif(c->>'scope',''), 'Local')
                  WHEN 'International' THEN 30 WHEN 'National' THEN 22
                  WHEN 'State' THEN 14 WHEN 'Regional' THEN 14 ELSE 8 END)
             * (CASE
                  WHEN lower(coalesce(c->>'result','')) ~ '(winner|gold|1st)' THEN 1.0
                  WHEN lower(coalesce(c->>'result','')) ~ '(finalist|silver|2nd|3rd|bronze)' THEN 0.65
                  WHEN lower(coalesce(c->>'result','')) ~ '(honorable|semifinalist)' THEN 0.45
                  ELSE 0.3 END) AS x
        FROM jsonb_array_elements(o.competitions) c) t;
      q := 0;
      FOR i IN 1..coalesce(array_length(contribs,1),0) LOOP
        q := q + contribs[i] * power(0.75, i-1);
      END LOOP;
      comp := least(100, q);
    END IF;

    IF tt <> 'none' AND s IS NOT NULL THEN
      IF tt = 'SAT' THEN
        tp := CASE WHEN s>=1500 THEN 95+least(5,(s-1500)/20.0)
                   WHEN s>=1300 THEN 70+(s-1300)/200.0*25
                   WHEN s>=1100 THEN 40+(s-1100)/200.0*30
                   ELSE greatest(10,(s-800)/300.0*30) END;
      ELSIF tt = 'ACT' THEN
        tp := CASE WHEN s>=33 THEN 90+least(10,(s-33)/0.3)
                   WHEN s>=28 THEN 65+(s-28)/5.0*25
                   WHEN s>=22 THEN 35+(s-22)/6.0*30
                   ELSE greatest(10,(s-16)/6.0*25) END;
      ELSIF tt = 'PSAT' THEN
        tp := CASE WHEN s>=1400 THEN 90
                   WHEN s>=1200 THEN 65+(s-1200)/200.0*25
                   WHEN s>=1000 THEN 35+(s-1000)/200.0*30
                   ELSE greatest(10,(s-800)/200.0*25) END;
      ELSE tp := 30; END IF;
      tp := least(100, greatest(0, tp));
    END IF;
  END IF;

  acad := least(100, gpa + rigor + tc);
  RETURN jsonb_build_object(
    'academics_score', round(acad), 'activities_score', round(act),
    'leadership_score', round(lead), 'competitions_score', round(comp),
    'test_prep_score', round(tp),
    'overall_score', round(acad*0.30 + comp*0.20 + act*0.18 + lead*0.17 + tp*0.15));
END $$;

REVOKE ALL ON FUNCTION public.journey_compute_scores(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.journey_level_for_score(_score int)
RETURNS int LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(max(l), 1) FROM (VALUES
    (1,0),(2,9),(3,18),(4,28),(5,38),(6,48),(7,57),(8,65),(9,72),(10,78),
    (11,83),(12,87),(13,90),(14,93),(15,96)) t(l, u) WHERE _score >= u
$$;

CREATE OR REPLACE FUNCTION public.guard_journey_scores()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE sc jsonb;
BEGIN
  IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;
  sc := public.journey_compute_scores(NEW.user_id);
  NEW.academics_score    := (sc->>'academics_score')::int;
  NEW.activities_score   := (sc->>'activities_score')::int;
  NEW.leadership_score   := (sc->>'leadership_score')::int;
  NEW.competitions_score := (sc->>'competitions_score')::int;
  NEW.test_prep_score    := (sc->>'test_prep_score')::int;
  NEW.overall_score      := (sc->>'overall_score')::int;
  IF TG_OP = 'INSERT' THEN
    NEW.submitted_stage_ids := '[]'::jsonb;
    NEW.roadmap := coalesce(NEW.roadmap, '{}'::jsonb) - 'placement_level';
  ELSE
    NEW.submitted_stage_ids := OLD.submitted_stage_ids;
    NEW.roadmap := (coalesce(NEW.roadmap, '{}'::jsonb) - 'placement_level')
      || CASE WHEN OLD.roadmap ? 'placement_level'
              THEN jsonb_build_object('placement_level', OLD.roadmap->'placement_level')
              ELSE '{}'::jsonb END;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.guard_journey_scores() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_journey_scores ON public.journey_scores;
CREATE TRIGGER trg_guard_journey_scores
  BEFORE INSERT OR UPDATE ON public.journey_scores
  FOR EACH ROW EXECUTE FUNCTION public.guard_journey_scores();

CREATE OR REPLACE FUNCTION public.journey_set_placement(_level int)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE uid uuid := auth.uid(); sc jsonb; lvl int; cap int; skipped jsonb; rec public.journey_scores%ROWTYPE;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _level IS NULL OR _level < 1 OR _level > 15 THEN RAISE EXCEPTION 'invalid level'; END IF;
  sc := public.journey_compute_scores(uid);
  cap := least(15, public.journey_level_for_score((sc->>'overall_score')::int) + 2);
  lvl := least(_level, cap);
  SELECT coalesce(jsonb_agg(format('%s.%s', l, s)), '[]'::jsonb) INTO skipped
    FROM generate_series(1, lvl - 1) l, generate_series(1, 20) s;

  INSERT INTO public.journey_scores AS j (user_id, journey_started, started_at,
    academics_score, activities_score, leadership_score, competitions_score, test_prep_score, overall_score,
    roadmap, submitted_stage_ids, completed_milestones)
  VALUES (uid, true, now(),
    (sc->>'academics_score')::int, (sc->>'activities_score')::int, (sc->>'leadership_score')::int,
    (sc->>'competitions_score')::int, (sc->>'test_prep_score')::int, (sc->>'overall_score')::int,
    jsonb_build_object('placement_level', lvl), skipped, '[]'::jsonb)
  ON CONFLICT (user_id) DO UPDATE SET
    roadmap = coalesce(j.roadmap, '{}'::jsonb) || jsonb_build_object('placement_level', lvl),
    submitted_stage_ids = (SELECT coalesce(jsonb_agg(DISTINCT e), '[]'::jsonb)
                           FROM jsonb_array_elements(j.submitted_stage_ids || skipped) e)
  RETURNING * INTO rec;

  RETURN jsonb_build_object('placement_level', lvl, 'roadmap', rec.roadmap,
                            'submitted_stage_ids', rec.submitted_stage_ids);
END $$;

REVOKE ALL ON FUNCTION public.journey_set_placement(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.journey_set_placement(int) TO authenticated;