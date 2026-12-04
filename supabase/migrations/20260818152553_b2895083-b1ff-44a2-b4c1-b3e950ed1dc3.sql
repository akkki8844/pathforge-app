CREATE TABLE public.api_rate_limits (
  key          text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL DEFAULT 1
);

GRANT ALL ON public.api_rate_limits TO service_role;
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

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