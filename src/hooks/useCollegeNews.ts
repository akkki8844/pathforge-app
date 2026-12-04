import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface CollegeNewsItem {
  id: string;
  source: string;
  title: string;
  url: string;
  summary: string | null;
  image_url: string | null;
  published_at: string | null;
}

/**
 * The Dashboard's news feed. `college_news` is filled once a day by the
 * fetch-college-news cron function, not by anything the client writes, so a
 * long staleTime is correct rather than a performance shortcut — refetching
 * every page load would only ever return the same rows until tomorrow's run.
 *
 * `college_news` predates the generated Supabase types (hand-added tables are
 * erased on the next `supabase gen types` re-run, same issue Routine solved
 * with its own typed client) — cast the table name rather than wiring a whole
 * second typed client for one read-only panel.
 */
/**
 * General-education outlets (NYT Education) also publish stories with no
 * admissions angle — a video-game release "sick day" piece once led the feed.
 * Trade outlets are always on-beat; general ones must mention the beat.
 */
const GENERAL_OUTLETS = new Set(["NYT Education"]);
const ON_BEAT =
  /\b(college|colleges|universit(y|ies)|admissions?|campus|scholarships?|financial aid|tuition|fafsa|sat|act|enrol(l|ment)|higher ed|undergrad|graduat(e|ion)|ivy)\b/i;

export function isOnBeat(item: Pick<CollegeNewsItem, "source" | "title" | "summary">): boolean {
  return !GENERAL_OUTLETS.has(item.source) || ON_BEAT.test(`${item.title} ${item.summary ?? ""}`);
}

export function useCollegeNews(limit = 8) {
  return useQuery({
    queryKey: ["college-news", limit],
    queryFn: async (): Promise<CollegeNewsItem[]> => {
      const { data, error } = await supabase
        .from("college_news" as never)
        .select("id, source, title, url, summary, image_url, published_at")
        .order("published_at", { ascending: false, nullsFirst: false })
        // Over-fetch so dropping off-beat rows still fills the panel.
        .limit(limit * 2);
      if (error) throw error;
      return ((data ?? []) as unknown as CollegeNewsItem[]).filter(isOnBeat).slice(0, limit);
    },
    staleTime: 1000 * 60 * 60 * 6,
    retry: 1,
  });
}
