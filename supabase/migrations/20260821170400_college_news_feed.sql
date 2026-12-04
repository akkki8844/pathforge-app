-- College/academic news feed shown on the Dashboard.
--
-- One table, fed by a daily cron-triggered edge function that pulls public RSS
-- feeds from real outlets (Inside Higher Ed, EdSurge, The Chronicle of Higher
-- Education, NYT Education) rather than any AI generation — a "breaking news"
-- panel that hallucinated headlines would be worse than no panel at all.
--
-- `url` is the natural dedup key: RSS items are stable per source, so an
-- ON CONFLICT (url) upsert from the fetcher is what keeps a daily re-fetch from
-- creating duplicate rows for a story that hasn't changed.
CREATE TABLE IF NOT EXISTS public.college_news (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  title text NOT NULL,
  url text NOT NULL UNIQUE,
  summary text,
  image_url text,
  published_at timestamptz,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS college_news_published_at_idx
  ON public.college_news (published_at DESC NULLS LAST);

COMMENT ON TABLE public.college_news IS
  'College/academic news, pulled from real outlets'' public RSS feeds by the fetch-college-news edge function. Never written to by the client — only the service role (the daily cron job) inserts or updates rows, so RLS grants read-only access.';

ALTER TABLE public.college_news ENABLE ROW LEVEL SECURITY;

-- Public news content, no user data involved: any signed-in student may read
-- it, but nothing below grants insert/update/delete to anon or authenticated,
-- so only the service-role fetcher (which bypasses RLS) can write.
DROP POLICY IF EXISTS "college_news_select_authenticated" ON public.college_news;
CREATE POLICY "college_news_select_authenticated"
  ON public.college_news
  FOR SELECT
  TO authenticated
  USING (true);

-- ── Cron registration (applied out-of-band, recorded here) ───────────────
-- Same reasoning as send-routine-deadline-reminders in
-- 20260818120000_routine_timetable_images_and_deadline_emails.sql: pg_cron
-- jobs are not version-controlled here, so the exact statement is recorded
-- rather than run from the migration itself.
--
--   SELECT cron.schedule(
--     'fetch-college-news',
--     '0 11 * * *',                    -- once daily, mid-morning UTC
--     $$
--     SELECT net.http_post(
--       url := 'https://<project>.supabase.co/functions/v1/fetch-college-news',
--       headers := jsonb_build_object(
--         'Content-Type', 'application/json',
--         'Authorization', 'Bearer <service-role-key>'
--       ),
--       body := '{}'::jsonb
--     );
--     $$
--   );
--
-- The edge function must be deployed first; until it is, the job logs a 404
-- each run and self-heals on deploy. Running it once manually (invoke the
-- function directly) after deploy populates the table immediately rather than
-- waiting for the first scheduled tick.
