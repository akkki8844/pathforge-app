// Daily cron: refreshes the Dashboard's college/academic news feed from real
// outlets' public RSS, so the panel never shows a headline nobody wrote.
//
// Each feed is fetched and parsed independently — one dead or slow feed must
// not take the other three down with it — and every item is upserted on
// `url`, which is the natural, stable dedup key for an RSS entry. Rows older
// than RETENTION_DAYS are pruned each run so the table doesn't grow forever;
// the Dashboard only ever shows the most recent handful anyway.
//
// Called only by pg_cron with a service-role bearer token — see the migration
// comment in 20260821170400_college_news_feed.sql for the exact
// `cron.schedule` statement, which is registered out-of-band rather than from
// a migration (same reasoning as send-routine-deadline-reminders).
import { createClient } from "npm:@supabase/supabase-js@2";
import Parser from "npm:rss-parser@3";
import { requireServiceRole } from "../_shared/verify-service-role.ts";
import { cleanNewsSummary } from "../_shared/newsSummary.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/**
 * Real outlets that publish public RSS on college admissions / higher ed.
 *
 * EdSurge moved its feed to `/articles_rss` at some point (the old
 * `/news.rss` now 404s). The Chronicle of Higher Education has dropped public
 * RSS entirely — every path either 404s or redirects to the plain HTML
 * section page, confirmed 2026-09-07 — so it is replaced with Higher Ed
 * Dive, a real trade outlet covering the same beat with a working feed.
 */
const FEEDS: { source: string; url: string }[] = [
  { source: "Inside Higher Ed", url: "https://www.insidehighered.com/rss.xml" },
  { source: "EdSurge", url: "https://www.edsurge.com/articles_rss" },
  { source: "Higher Ed Dive", url: "https://www.highereddive.com/feeds/news/" },
  { source: "NYT Education", url: "https://rss.nytimes.com/services/xml/rss/nyt/Education.xml" },
];

/** How long a story stays in the table once it stops being "recent". */
const RETENTION_DAYS = 45;

/** A single feed fetch is not allowed to hang the whole run. */
const FETCH_TIMEOUT_MS = 15_000;

const parser = new Parser({
  timeout: FETCH_TIMEOUT_MS,
  customFields: {
    item: [["media:content", "mediaContent"], ["media:thumbnail", "mediaThumbnail"]],
  },
});

/** Best-effort image extraction — RSS items carry artwork in several shapes. */
function extractImage(item: any): string | null {
  if (item.enclosure?.url && String(item.enclosure.type ?? "").startsWith("image")) {
    return item.enclosure.url;
  }
  const mediaContent = item.mediaContent?.$ ?? item.mediaContent;
  if (mediaContent?.url) return mediaContent.url;
  const mediaThumb = item.mediaThumbnail?.$ ?? item.mediaThumbnail;
  if (mediaThumb?.url) return mediaThumb.url;
  const html: string = item["content:encoded"] ?? item.content ?? "";
  const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1] ?? null;
}

function stripHtml(input?: string): string {
  if (!input) return "";
  return input
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#0*39;|&rsquo;/g, "\u2019")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  if (!(await requireServiceRole(req))) {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: "Server misconfigured" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const supabase = createClient(supabaseUrl, serviceKey);

  const results: { source: string; ok: boolean; count?: number; error?: string }[] = [];
  const rows: {
    source: string;
    title: string;
    url: string;
    summary: string | null;
    image_url: string | null;
    published_at: string | null;
  }[] = [];

  for (const feed of FEEDS) {
    try {
      const parsed = await parser.parseURL(feed.url);
      let count = 0;
      for (const item of parsed.items ?? []) {
        if (!item.link || !item.title) continue;
        rows.push({
          source: feed.source,
          title: item.title.trim(),
          url: item.link,
          // The HTML, not rss-parser's contentSnippet: the snippet drops tags
          // without a space, which ran headline, author, date and byline into
          // one word ("...at PennSara BradyMon, 11/30/2026").
          summary: cleanNewsSummary(item.title, stripHtml(item.content ?? item.summary ?? item.contentSnippet)),
          image_url: extractImage(item),
          published_at: item.isoDate ?? (item.pubDate ? new Date(item.pubDate).toISOString() : null),
        });
        count++;
      }
      results.push({ source: feed.source, ok: true, count });
    } catch (err) {
      results.push({ source: feed.source, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  let upserted = 0;
  if (rows.length > 0) {
    const { error, count } = await supabase
      .from("college_news")
      .upsert(rows, { onConflict: "url", count: "exact" });
    if (error) {
      return new Response(JSON.stringify({ error: error.message, results }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    upserted = count ?? rows.length;
  }

  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await supabase.from("college_news").delete().lt("published_at", cutoff);

  return new Response(JSON.stringify({ upserted, feeds: results }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
