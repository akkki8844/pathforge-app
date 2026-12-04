import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { fetchAIGateway } from "../_shared/aiGateway.ts";
import { reportClock } from "../_shared/reportContext.ts";
import { logAiUsage } from "../_shared/usageLog.ts";

/**
 * Find competitions that are actually open, right now.
 *
 * WHY THIS EXISTS
 *
 * `src/lib/activities.ts` is a 7,670-line static array compiled into the
 * client bundle. The activities page has had a Refresh button for a long time
 * and it could never surface a new competition, because there was nothing to
 * refresh from — it only busted the memos so clock-dependent fields recomputed.
 * The button was not broken; the feature behind it did not exist.
 *
 * This is that feature. Search the open web, extract structured competitions,
 * cache them in `discovered_activities`, hand them back.
 *
 * The static array is deliberately kept as the floor. If FIRECRAWL_API_KEY is
 * unset, or the search returns nothing, or the model refuses, the page still
 * renders the curated set. A discovery feature that can empty the page when it
 * fails is worse than no discovery feature.
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;
const FIRECRAWL = "https://api.firecrawl.dev/v2";

/** How long a cached search stays fresh. Matches the page's weekly cadence. */
const CACHE_TTL_DAYS = 7;

/** Upper bound on what one refresh writes, so a bad crawl cannot flood. */
const MAX_ACTIVITIES = 12;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Stable identity for the same competition seen twice. */
/**
 * Accept a deadline only if it is a real calendar date in YYYY-MM-DD.
 *
 * The column is `date`, so anything else is a failed INSERT — and because the
 * rows are upserted as one batch, a single "Rolling" or "Spring 2027" from the
 * model would reject every activity found in that crawl, not just itself.
 *
 * A lexical `>= today` test does not catch this: "Spring 2027" sorts after
 * "2026-09-15" because "S" is greater than "2", so a bogus deadline passes the
 * freshness filter and only fails at the database.
 *
 * A competition with an unparseable deadline is still worth showing, so this
 * drops the bad date rather than the activity — the column is nullable exactly
 * so an entry can say "no confirmed date" instead of carrying an invented one.
 */
/** True only for a well-formed http/https URL. Everything else is rejected. */
function isHttpUrl(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const u = new URL(value.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeDeadline(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  // Rejects 2027-02-31 and friends, which match the shape but are not dates.
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10) === value ? value : null;
}

function fingerprintOf(name: string, url: string): string {
  const normName = name.toLowerCase().replace(/[^a-z0-9]+/g, "");
  let host = "";
  try {
    host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    host = "";
  }
  return `${normName}@${host}`;
}

async function firecrawlSearch(query: string, apiKey: string, limit: number) {
  const r = await fetch(`${FIRECRAWL}/search`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, limit, scrapeOptions: { formats: ["markdown"] } }),
  });
  if (!r.ok) throw new Error(`Firecrawl search failed: ${r.status}`);
  const data = await r.json();
  // v2 returns { data: { web: [...] } }; older shapes return a flat array.
  const raw = data?.data;
  let results: Array<{ url?: string; title?: string; description?: string; markdown?: string }> = [];
  if (Array.isArray(raw)) results = raw;
  else if (raw && typeof raw === "object") {
    for (const key of ["web", "news", "results"]) {
      const v = (raw as Record<string, unknown>)[key];
      if (Array.isArray(v)) results = results.concat(v as typeof results);
    }
  }
  return results.filter((x) => x && x.url);
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.replace("Bearer ", "")) return json({ error: "Missing auth" }, 401);

    const userClient = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) return json({ error: "Invalid auth" }, 401);
    const userId = userData.user.id;

    const body = await req.json().catch(() => ({}));
    const field = String(body?.field ?? "").trim();
    const country = String(body?.country ?? "").trim();
    const force = body?.force === true;

    if (field.length < 2) {
      return json({ error: "A field of study is required." }, 400);
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

    /*
     * Serve the cache first, unless forced.
     *
     * Discovery is the expensive path — a Firecrawl search plus a model call —
     * and two students studying Physics in the same week want the same answer.
     * Checking the cache before spending anything is what makes this
     * affordable to offer at all.
     */
    if (!force) {
      const since = new Date(Date.now() - CACHE_TTL_DAYS * 86400_000).toISOString();
      const { data: cached } = await admin
        .from("discovered_activities")
        .select("*")
        .eq("search_field", field)
        .eq("search_country", country || "")
        .gte("updated_at", since)
        .order("updated_at", { ascending: false })
        .limit(MAX_ACTIVITIES);

      if (cached && cached.length > 0) {
        return json({ activities: cached, cached: true });
      }
    }

    // Rate limit the expensive path only. A cache hit costs nothing and should
    // not burn a student's allowance.
    const { data: limitOk } = await admin.rpc("check_rate_limit", {
      _key: `refresh-activities:${userId}`,
      _window_seconds: 3600,
      _max_requests: 10,
    });
    if (limitOk === false) {
      return json({ error: "Too many refreshes in the last hour. Try again later." }, 429);
    }

    const firecrawlKey = Deno.env.get("FIRECRAWL_API_KEY");
    if (!firecrawlKey) {
      // Not an error the student caused, and not one they can act on. The page
      // falls back to the curated set, so say so plainly rather than failing.
      return json({ activities: [], cached: false, reason: "discovery_unavailable" });
    }

    const clock = reportClock();
    const where = country ? ` in ${country}` : " international";
    const query =
      `${field} competitions olympiads and contests for high school students${where} ` +
      `open for registration ${clock.currentYear} ${clock.currentYear + 1} deadline`;

    let results: Awaited<ReturnType<typeof firecrawlSearch>> = [];
    try {
      results = await firecrawlSearch(query, firecrawlKey, 10);
    } catch (e) {
      console.error("firecrawl search failed", String(e));
      return json({ activities: [], cached: false, reason: "search_failed" });
    }

    if (results.length === 0) {
      return json({ activities: [], cached: false, reason: "no_results" });
    }

    const corpus = results
      .map((r) => `SOURCE: ${r.url}\nTITLE: ${r.title ?? ""}\n${(r.markdown ?? r.description ?? "").slice(0, 3000)}`)
      .join("\n\n---\n\n")
      .slice(0, 40000);

    const systemPrompt = `Today is ${clock.todayLong}. The current year is ${clock.currentYear}.

You extract real, verifiable student competitions from scraped web pages. You do
not invent them.

HARD RULES:
1. Only output a competition that is explicitly described in the source text.
   Never output one you happen to know about but cannot see in the text.
2. Every learnMoreUrl must be a URL that appears in the sources. Never construct
   or guess one.
3. A deadline must appear in the source text and must be AFTER ${clock.today}.
   If the only deadline you can find has passed, or you cannot find one, set
   deadline to null. Never invent a date, and never carry forward last year's.
4. No emoji, anywhere, including inside string values.
5. Skip anything that is not open to school-age students (13-18).
6. Skip listicles, blog roundups and directories — extract the competitions they
   describe, not the page itself.
7. If the sources contain nothing that satisfies these rules, return an empty
   array. An empty result is correct and useful; a fabricated one is not.

Return ONLY valid JSON: { "activities": [ ... ] }, where each entry is:
{
  "name": string,
  "category": string,
  "type": "Competition" | "Project" | "Research" | "Leadership" | "Service",
  "cost": "Free" | "Paid" | "Scholarships Available",
  "difficulty": "Beginner" | "Intermediate" | "Advanced",
  "gradeSuitability": string,
  "description": string,
  "detailedDescription": string,
  "whyRelevant": string,
  "relevantMajors": string[],
  "countries": string[],
  "learnMoreUrl": string,
  "applyUrl": string | null,
  "deadline": string | null,
  "sourceUrl": string
}
At most ${MAX_ACTIVITIES} entries.`;

    const aiRes = await fetchAIGateway({
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Field: ${field}\nCountry: ${country || "any"}\n\nSOURCES:\n${corpus}` },
        ],
      }),
    });

    if (!aiRes.ok) {
      console.error("AI gateway error", aiRes.status);
      return json({ activities: [], cached: false, reason: "ai_unavailable" });
    }

    const aiJson = await aiRes.json();
    void logAiUsage({
      userId,
      featureType: "refresh_activities",
      model: "google/gemini-2.5-flash",
      usage: aiJson?.usage,
      metadata: { field, country: country || null, sources: results.length },
    });

    const content: string = aiJson?.choices?.[0]?.message?.content ?? "";
    let parsed: { activities?: unknown[] };
    try {
      // Models occasionally wrap JSON in a fence despite instruction.
      const cleaned = content.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
      parsed = JSON.parse(cleaned);
    } catch {
      console.error("could not parse AI response");
      return json({ activities: [], cached: false, reason: "malformed_ai" });
    }

    const raw = Array.isArray(parsed.activities) ? parsed.activities : [];
    const todayIso = clock.today;

    const rows = raw
      .map((a) => a as Record<string, unknown>)
      .filter((a) => typeof a.name === "string" && typeof a.learnMoreUrl === "string")
      // A crawled page can carry a prompt-injection payload, so the model's URL
      // is untrusted. Only http(s) is stored; a `javascript:` or `data:` URI
      // would execute in the student's session the moment a card is clicked.
      .filter((a) => isHttpUrl(a.learnMoreUrl))
      .filter((a) => {
        // Belt and braces on rule 3. The model is instructed not to return a
        // past deadline; this is what guarantees a student is never shown one.
        const d = normalizeDeadline(a.deadline);
        // No usable date is not a reason to hide a real competition.
        if (d === null) return true;
        return d >= todayIso;
      })
      .slice(0, MAX_ACTIVITIES)
      .map((a) => ({
        fingerprint: fingerprintOf(String(a.name), String(a.learnMoreUrl)),
        name: String(a.name).slice(0, 200),
        category: String(a.category ?? "Competition").slice(0, 80),
        type: ["Competition", "Project", "Research", "Leadership", "Service"].includes(String(a.type))
          ? String(a.type)
          : "Competition",
        cost: ["Free", "Paid", "Scholarships Available"].includes(String(a.cost))
          ? String(a.cost)
          : "Free",
        difficulty: ["Beginner", "Intermediate", "Advanced"].includes(String(a.difficulty))
          ? String(a.difficulty)
          : "Intermediate",
        grade_suitability: a.gradeSuitability ? String(a.gradeSuitability).slice(0, 120) : null,
        description: String(a.description ?? "").slice(0, 600),
        detailed_description: a.detailedDescription ? String(a.detailedDescription).slice(0, 2000) : null,
        why_relevant: a.whyRelevant ? String(a.whyRelevant).slice(0, 600) : null,
        relevant_majors: Array.isArray(a.relevantMajors) ? a.relevantMajors.map(String).slice(0, 12) : [],
        countries: Array.isArray(a.countries) ? a.countries.map(String).slice(0, 12) : [],
        learn_more_url: String(a.learnMoreUrl).slice(0, 600),
        apply_url: isHttpUrl(a.applyUrl) ? String(a.applyUrl).slice(0, 600) : null,
        deadline: normalizeDeadline(a.deadline),
        source_url: a.sourceUrl ? String(a.sourceUrl).slice(0, 600) : null,
        search_field: field,
        search_country: country || "",
        updated_at: new Date().toISOString(),
      }));

    if (rows.length === 0) {
      return json({ activities: [], cached: false, reason: "nothing_verifiable" });
    }

    const { data: saved, error: saveErr } = await admin
      .from("discovered_activities")
      .upsert(rows, { onConflict: "fingerprint" })
      .select();

    if (saveErr) {
      console.error("discovered_activities upsert failed", saveErr);
      // The crawl succeeded even if the cache write did not, so hand back what
      // was found rather than throwing away work the student paid for.
      return json({ activities: rows, cached: false, persisted: false });
    }

    return json({ activities: saved ?? rows, cached: false, persisted: true });
  } catch (e) {
    console.error("refresh-activities error", e);
    return json({ error: "Internal server error" }, 500);
  }
});
