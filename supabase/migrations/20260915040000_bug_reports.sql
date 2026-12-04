-- ============================================================================
-- Bug reporting: one table for everything that goes wrong.
--
-- Pathforge had no place for a broken thing to land. `admin_feedback` collects
-- opinions ("this is confusing"); nothing collected FAILURES -- a thrown render,
-- a rejected promise, an edge function that 500s, a button whose handler blows
-- up. Those were reduced to a console line in one person's browser and then
-- lost. This table is the single sink for all of them, whether a human pressed
-- "Report a bug" or the app noticed on its own.
--
-- Deduplication is the whole reason `fingerprint` exists. An error inside a
-- render loop fires hundreds of times a minute; without a dedupe key the table
-- would be unreadable within a day and the signal (how many DISTINCT things are
-- broken, and which one hits the most users) would be buried. So an automatic
-- capture upserts on its fingerprint and increments `occurrences`, while a
-- human report carries a random fingerprint and therefore always lands as its
-- own row -- two people describing the same bug in their own words are two
-- reports, not one with a counter.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bug_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Dedupe key. For automatic captures: a hash of source + normalised message
  -- + route, computed client-side. For human reports: a random value, so they
  -- never collapse into each other.
  fingerprint text NOT NULL,

  -- Where the report came from. 'user_report' is the only one a human wrote;
  -- every other value was captured without anyone pressing anything.
  source text NOT NULL CHECK (source IN (
    'user_report',          -- the Report a bug button
    'react_error',          -- ErrorBoundary caught a render/lifecycle throw
    'window_error',         -- window 'error' event
    'unhandled_rejection',  -- window 'unhandledrejection'
    'edge_function',        -- supabase.functions.invoke failed or returned an error
    'network',              -- a request to our own API failed or 5xx'd
    'console_error',        -- console.error called by our own code
    'server'                -- reported by an edge function under service role
  )),

  severity text NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low','medium','high','critical')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open','triaged','in_progress','resolved','wont_fix','duplicate')),

  title text NOT NULL,
  -- What the user typed. Null for automatic captures: an invented description
  -- would be indistinguishable from a real one in the admin list.
  description text,

  error_message text,
  error_stack text,
  component_stack text,

  route text,          -- pathname at the moment of failure
  function_name text,  -- edge function name, when source = 'edge_function'
  http_status integer,

  user_agent text,
  viewport text,
  app_version text,

  -- The last N things that happened before the failure: route changes, clicks,
  -- failed requests. This is what makes a stack trace reproducible.
  breadcrumbs jsonb NOT NULL DEFAULT '[]'::jsonb,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,

  reporter_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reporter_email text,

  occurrences integer NOT NULL DEFAULT 1,
  -- Distinct users hit by this fingerprint. "How many people does this break"
  -- is a different and more useful question than "how many times did it fire",
  -- because one user in a render loop can produce thousands of occurrences.
  affected_users uuid[] NOT NULL DEFAULT '{}',

  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),

  admin_notes text,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS bug_reports_fingerprint_key
  ON public.bug_reports (fingerprint);
CREATE INDEX IF NOT EXISTS bug_reports_status_last_seen_idx
  ON public.bug_reports (status, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS bug_reports_source_idx ON public.bug_reports (source);
CREATE INDEX IF NOT EXISTS bug_reports_reporter_idx ON public.bug_reports (reporter_id);
CREATE INDEX IF NOT EXISTS bug_reports_route_idx ON public.bug_reports (route);

DROP TRIGGER IF EXISTS bug_reports_set_updated_at ON public.bug_reports;
CREATE TRIGGER bug_reports_set_updated_at
  BEFORE UPDATE ON public.bug_reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---------------------------------------------------------------------------
-- RLS
--
-- There is deliberately NO insert policy. Every write goes through
-- `report_bug()`, which is SECURITY DEFINER and rate-limited: a table anyone
-- can INSERT into directly is a table anyone can fill with a million rows, and
-- the whole point of this one is that an admin can still read it.
-- ---------------------------------------------------------------------------
ALTER TABLE public.bug_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage bug reports" ON public.bug_reports;
CREATE POLICY "Admins manage bug reports" ON public.bug_reports
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Reporters read their own bug reports" ON public.bug_reports;
CREATE POLICY "Reporters read their own bug reports" ON public.bug_reports
  FOR SELECT USING (reporter_id = auth.uid());

-- ---------------------------------------------------------------------------
-- report_bug(): the only way in.
--
-- Takes one jsonb payload so the client can add a field without a signature
-- change and a migration. Returns the row id, or NULL when the call was dropped
-- by the rate limiter -- the caller ignores the result either way, because a
-- bug report failing to send must never itself surface an error to the user.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.report_bug(_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  _uid uuid := auth.uid();
  _fp text := NULLIF(trim(_payload->>'fingerprint'), '');
  _source text := COALESCE(_payload->>'source', 'user_report');
  _title text := NULLIF(trim(_payload->>'title'), '');
  _recent integer;
  _id uuid;
BEGIN
  IF _fp IS NULL OR _title IS NULL THEN
    RETURN NULL;
  END IF;

  -- An unknown source value would fail the CHECK and raise into the caller's
  -- console, which is exactly the noise this system exists to remove.
  IF _source NOT IN ('user_report','react_error','window_error','unhandled_rejection',
                     'edge_function','network','console_error','server') THEN
    _source := 'console_error';
  END IF;

  -- Rate limit NEW fingerprints only. Re-reporting a known bug is a cheap
  -- UPDATE and must never be throttled, or the occurrence count -- the thing
  -- that tells an admin which bug matters most -- would be wrong.
  IF NOT EXISTS (SELECT 1 FROM public.bug_reports b WHERE b.fingerprint = _fp) THEN
    SELECT count(*) INTO _recent
    FROM public.bug_reports b
    WHERE b.created_at > now() - interval '10 minutes'
      AND (
        (_uid IS NOT NULL AND b.reporter_id = _uid)
        OR (_uid IS NULL AND b.reporter_id IS NULL)
      );
    IF _recent >= 40 THEN
      RETURN NULL;
    END IF;
  END IF;

  INSERT INTO public.bug_reports AS b (
    fingerprint, source, severity, title, description,
    error_message, error_stack, component_stack,
    route, function_name, http_status,
    user_agent, viewport, app_version,
    breadcrumbs, context,
    reporter_id, reporter_email,
    affected_users
  )
  VALUES (
    _fp, _source,
    COALESCE(NULLIF(_payload->>'severity',''), 'medium'),
    left(_title, 300),
    NULLIF(_payload->>'description',''),
    left(NULLIF(_payload->>'error_message',''), 4000),
    left(NULLIF(_payload->>'error_stack',''), 12000),
    left(NULLIF(_payload->>'component_stack',''), 12000),
    NULLIF(_payload->>'route',''),
    NULLIF(_payload->>'function_name',''),
    NULLIF(_payload->>'http_status','')::integer,
    left(NULLIF(_payload->>'user_agent',''), 500),
    NULLIF(_payload->>'viewport',''),
    NULLIF(_payload->>'app_version',''),
    COALESCE(_payload->'breadcrumbs', '[]'::jsonb),
    COALESCE(_payload->'context', '{}'::jsonb),
    _uid,
    NULLIF(_payload->>'reporter_email',''),
    CASE WHEN _uid IS NULL THEN '{}'::uuid[] ELSE ARRAY[_uid] END
  )
  ON CONFLICT (fingerprint) DO UPDATE SET
    occurrences   = b.occurrences + 1,
    last_seen_at  = now(),
    -- A resolved bug that fires again is not resolved. Reopening it here is the
    -- difference between a tracker that reflects reality and one that reflects
    -- what someone hoped was true last Tuesday.
    status        = CASE WHEN b.status IN ('resolved','wont_fix') THEN 'open' ELSE b.status END,
    resolved_at   = CASE WHEN b.status IN ('resolved','wont_fix') THEN NULL ELSE b.resolved_at END,
    resolved_by   = CASE WHEN b.status IN ('resolved','wont_fix') THEN NULL ELSE b.resolved_by END,
    affected_users = CASE
                       WHEN _uid IS NULL OR _uid = ANY(b.affected_users) THEN b.affected_users
                       ELSE b.affected_users || _uid
                     END,
    -- Keep the newest stack: it is the one an admin can still reproduce.
    error_stack   = COALESCE(left(NULLIF(EXCLUDED.error_stack,''), 12000), b.error_stack),
    route         = COALESCE(EXCLUDED.route, b.route),
    breadcrumbs   = CASE WHEN jsonb_array_length(COALESCE(EXCLUDED.breadcrumbs,'[]'::jsonb)) > 0
                         THEN EXCLUDED.breadcrumbs ELSE b.breadcrumbs END
  RETURNING b.id INTO _id;

  RETURN _id;
END;
$fn$;

REVOKE ALL ON FUNCTION public.report_bug(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_bug(jsonb) TO anon, authenticated, service_role;

COMMENT ON TABLE public.bug_reports IS
  'Every failure in Pathforge, human-reported or auto-captured. Written only through report_bug(); read by Admin -> Bugs.';

-- Realtime, so Admin -> Bugs shows a failure the moment it lands rather than
-- when someone remembers to refresh. REPLICA IDENTITY FULL is what makes the
-- UPDATE payload carry the whole row, which is how an occurrence bump on an
-- existing bug reaches an open admin session.
ALTER TABLE public.bug_reports REPLICA IDENTITY FULL;
DO $rt$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'bug_reports'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.bug_reports;
  END IF;
END
$rt$;
