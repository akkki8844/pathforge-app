-- support-chat throttled requests with a plain in-memory Map (30 req / 10min
-- per user or guest IP). Edge functions can run as multiple isolates, each
-- with its own memory, so a burst of traffic can land on different isolates
-- and blow straight past the intended cap -- the limiter was never a real
-- ceiling under concurrent load. This adds a durable, atomic, DB-backed
-- fixed-window limiter any edge function can call via service role.
CREATE TABLE public.api_rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL DEFAULT 1
);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;
-- No policies: only SECURITY DEFINER RPC access (below) can touch this table.

-- Atomic check-and-increment. The ON CONFLICT DO UPDATE is a single
-- statement, so Postgres row-locks the key for its duration -- concurrent
-- calls from different isolates serialize instead of racing past each other,
-- which is exactly the property the in-memory Map couldn't offer.
CREATE OR REPLACE FUNCTION public.check_rate_limit(_key text, _window_seconds integer, _max_requests integer)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _now   timestamptz := now();
  _count integer;
BEGIN
  INSERT INTO public.api_rate_limits AS r (key, window_start, count)
  VALUES (_key, _now, 1)
  ON CONFLICT (key) DO UPDATE
  SET count = CASE
        WHEN r.window_start < _now - make_interval(secs => _window_seconds) THEN 1
        ELSE r.count + 1
      END,
      window_start = CASE
        WHEN r.window_start < _now - make_interval(secs => _window_seconds) THEN _now
        ELSE r.window_start
      END
  RETURNING count INTO _count;

  RETURN _count <= _max_requests;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, integer, integer) TO service_role;
