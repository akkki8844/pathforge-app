// Find professors with verified, web-sourced emails.
//
// Pipeline:
//   1. Firecrawl search, several phrasings in parallel (one phrasing alone
//      mostly found listicles and ranking pages with no addresses on them).
//   2. Read the pages: search-result markdown where Firecrawl returned it,
//      a scrape for the rest.
//   3. If those pages list few addresses (directories usually only link to
//      each person), follow the profile links on them and read those too.
//   4. A model picks the faculty whose email is in the allow-list of
//      addresses actually found on the pages; anything else is dropped.
//   5. Optional enrichment (bio, appointments, papers) while time allows.
//
// Every empty result says why (`reason`), so the client can tell "the web
// search found nothing" from "pages found, but none listed an email".
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { callAIGatewayWithFallback } from "../_shared/aiGateway.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const FIRECRAWL = "https://api.firecrawl.dev/v2";
// Flash first: the extraction is a constrained copy job, and the Pro models
// pushed the whole request towards the gateway's 150 s idle limit.
const MODELS = ["google/gemini-2.5-flash", "google/gemini-2.5-pro"];

/** Wall-clock budget. The gateway cuts the request at 150 s. */
const BUDGET_MS = 120_000;
const SCRAPE_TIMEOUT_MS = 25_000;
const SEARCH_TIMEOUT_MS = 30_000;

interface Filters {
  field: string;
  university?: string;
  country?: string;
  keywords?: string;
  level?: "any" | "professor" | "associate" | "assistant" | "postdoc";
  limit?: number;
}

interface Professor {
  name: string;
  title: string;
  department: string;
  university: string;
  email: string;
  profile_url: string;
  research_interests: string[];
  country: string;
  email_source_url: string;
  /** 2-4 sentence background, grounded in the scraped page. */
  bio?: string;
  /** Positions, appointments, honours - short phrases, most recent first. */
  experience?: string[];
  /** Selected publications, as they appear on the professor's own page. */
  publications?: Publication[];
}

interface Publication {
  title: string;
  venue?: string;
  year?: string;
  url?: string;
}

type Source = { url: string; text: string };

/** Thrown for a Firecrawl failure the student should hear about plainly. */
class SearchError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

async function verifyAuth(req: Request): Promise<string | null> {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anon) return null;
  const sb = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await sb.auth.getUser(auth.replace("Bearer ", ""));
  if (!user || user.is_anonymous === true) return null;
  return user.id;
}

const LEVEL_WORD: Record<string, string> = {
  professor: "professor",
  associate: "associate professor",
  assistant: "assistant professor",
  postdoc: "postdoctoral researcher",
};

/**
 * Three phrasings of the same search. A directory query, a people-page query
 * and an email query each surface different pages; together they find pages
 * with addresses on them far more often than any one of them does.
 */
function buildQueries(f: Filters): string[] {
  const uni = f.university ? `"${f.university}"` : "university";
  const rank = f.level && f.level !== "any" ? LEVEL_WORD[f.level] : "professor";
  const kw = f.keywords ? ` ${f.keywords}` : "";
  const where = f.country && !f.university ? ` ${f.country}` : "";
  const queries = [
    `${uni} ${f.field} faculty directory${kw}${where}`,
    `${uni} department of ${f.field} people ${rank} email${kw}${where}`,
    `${f.field} ${rank}${kw} ${uni} contact email${where}`,
  ];
  return queries.map((q) => q.replace(/\s+/g, " ").trim().slice(0, 300));
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

function firecrawlFailure(status: number): SearchError {
  if (status === 401 || status === 403) {
    return new SearchError("Professor search isn't configured correctly - the web search key was refused.", 500);
  }
  if (status === 402) {
    return new SearchError("Professor search has run out of web-search credits. Please tell support.", 503);
  }
  if (status === 429) {
    return new SearchError("Professor search is busy right now. Try again in a minute.", 429);
  }
  return new SearchError(`The web search failed (${status}). Try again in a moment.`, 502);
}

type SearchHit = { url?: string; title?: string; description?: string; markdown?: string };

async function firecrawlSearch(query: string, apiKey: string, limit: number): Promise<SearchHit[]> {
  const r = await fetchWithTimeout(
    `${FIRECRAWL}/search`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        limit,
        scrapeOptions: { formats: ["markdown"] },
      }),
    },
    SEARCH_TIMEOUT_MS,
  );
  if (!r.ok) throw firecrawlFailure(r.status);
  const data = await r.json().catch(() => null);
  // Firecrawl v2 returns { data: { web: [...] } }; v1 returned { data: [...] }.
  const raw = data?.data;
  let results: SearchHit[] = [];
  if (Array.isArray(raw)) {
    results = raw;
  } else if (raw && typeof raw === "object") {
    for (const key of ["web", "results"]) {
      const v = (raw as Record<string, unknown>)[key];
      if (Array.isArray(v)) results = results.concat(v as SearchHit[]);
    }
  } else if (Array.isArray(data?.web)) {
    results = data.web;
  }
  return results.filter((h) => h && typeof h.url === "string" && /^https?:\/\//i.test(h.url));
}

/** Scrape one page. Failures are counted, not thrown: one dead page is normal. */
async function firecrawlScrape(
  url: string,
  apiKey: string,
  failures: number[],
): Promise<string> {
  try {
    const r = await fetchWithTimeout(
      `${FIRECRAWL}/scrape`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: false }),
      },
      SCRAPE_TIMEOUT_MS,
    );
    if (!r.ok) {
      failures.push(r.status);
      return "";
    }
    const data = await r.json().catch(() => null);
    return String(data?.data?.markdown ?? data?.markdown ?? "");
  } catch {
    failures.push(0);
    return "";
  }
}

/**
 * Undo the common ways university pages hide an address from scrapers:
 * "name [at] uni [dot] edu", "name(at)uni.edu", "name AT uni DOT edu",
 * "&#64;", "%40". The result is still the address printed on the page.
 */
function revealEmails(text: string): string {
  return text
    .replace(/&#0*64;|&commat;|%40/gi, "@")
    .replace(/\s*[[({<]\s*(?:at|@)\s*[\])}>]\s*/gi, "@")
    .replace(/\s*[[({<]\s*(?:dot|\.)\s*[\])}>]\s*/gi, ".")
    .replace(/([A-Za-z0-9._%+-])\s+AT\s+([A-Za-z0-9-]+(?:\s+DOT\s+[A-Za-z0-9-]+)+)/g, (_m, a, b) =>
      `${a}@${String(b).replace(/\s+DOT\s+/g, ".")}`,
    );
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

/** Mailboxes that belong to an office, not a person. */
const ROLE_BOX = /^(info|admissions?|office|dept|department|webmaster|web|help|support|contact|enquiries|inquiries|hr|jobs|news|media|press|communications|registrar|noreply|no-reply|admin|reception|events|alumni|giving|library|it)[._-]?\d*@/;

function extractEmails(text: string): Set<string> {
  const found = new Set<string>();
  for (const m of text.match(EMAIL_RE) ?? []) {
    const e = m.toLowerCase().replace(/\.+$/, "");
    if (/\.(png|jpe?g|gif|svg|webp)$/.test(e)) continue;
    if (e.includes("example.com") || e.includes("yourdomain") || e.includes("domain.com")) continue;
    if (e.includes("@sentry") || e.includes("@wixpress") || e.includes("@2x")) continue;
    if (ROLE_BOX.test(e)) continue;
    found.add(e);
  }
  return found;
}

/** University-looking hosts first: those are the pages that list faculty. */
function academicScore(url: string): number {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return 0;
  }
  if (/\.edu$|\.edu\.[a-z]{2}$|\.ac\.[a-z]{2}$|\.ac\.at$/.test(host)) return 3;
  if (/uni|college|institut|school|ethz|epfl|polytechn|\.edu/.test(host)) return 2;
  if (/linkedin|facebook|twitter|x\.com|instagram|youtube|wikipedia|ratemyprofessors|glassdoor|indeed|reddit|quora/.test(host)) return -2;
  return 0;
}

/**
 * Profile links on a directory page. Directories often show a name and a
 * link and keep the address on the person's own page, so these are the pages
 * worth reading when the directory itself had no addresses.
 */
function profileLinks(source: Source): string[] {
  let base: URL;
  try {
    base = new URL(source.url);
  } catch {
    return [];
  }
  const out: string[] = [];
  const re = /\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source.text))) {
    let href: URL;
    try {
      href = new URL(m[1], base);
    } catch {
      continue;
    }
    if (href.hostname !== base.hostname) continue;
    const path = href.pathname.toLowerCase();
    if (!/(people|person|faculty|profile|staff|directory|team|members?|bio)\//.test(path + "/")) continue;
    if (/\.(pdf|jpe?g|png|gif|svg|docx?)$/.test(path)) continue;
    if (path.replace(/\/+$/, "") === base.pathname.toLowerCase().replace(/\/+$/, "")) continue;
    // A profile page is one level deeper than a listing: it ends in a slug.
    const last = path.replace(/\/+$/, "").split("/").pop() ?? "";
    if (last.length < 3 || /^(people|faculty|staff|directory|team|members?|profiles?|index(\.html?)?)$/.test(last)) continue;
    href.hash = "";
    out.push(href.toString());
  }
  return [...new Set(out)];
}

function parseJsonContent(content: unknown): Record<string, unknown> | null {
  const raw = String(content ?? "").trim();
  if (!raw) return null;
  const unfenced = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf("{");
    const end = unfenced.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(unfenced.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function aiExtract(
  sources: Source[],
  sourceMap: Map<string, string>,
  filters: Filters,
  apiKey: string,
): Promise<Professor[]> {
  const allowedEmails = Array.from(sourceMap.keys()).slice(0, 250);

  // Pages with addresses first, so the trim below never drops the evidence.
  const ranked = [...sources].sort(
    (a, b) => Number(extractEmails(b.text).size > 0) - Number(extractEmails(a.text).size > 0),
  );
  const corpus = ranked
    .map((s) => `=== SOURCE: ${s.url} ===\n${s.text.slice(0, 9000)}`)
    .join("\n\n")
    .slice(0, 90_000);

  const system = `You are a strict academic-data extractor.
Return ONLY people who clearly appear in the SOURCES as faculty or researchers and whose email is in the ALLOWED_EMAILS list.
Never invent, guess, or modify an email. If a person has no listed email in ALLOWED_EMAILS, omit them.
Prefer people matching the requested field and rank, but include close matches from the same department rather than returning nothing.
Respond as strict JSON: { "professors": Professor[] }.
Each Professor has: name, title, department, university, email, profile_url, research_interests (array of short strings), country, email_source_url.
profile_url and email_source_url must be URLs that appear in the SOURCES.
Title examples: "Professor", "Associate Professor", "Assistant Professor", "Postdoctoral Researcher".`;

  const user = `FILTERS:\n${JSON.stringify(filters)}\n\nALLOWED_EMAILS:\n${allowedEmails.join("\n")}\n\nSOURCES:\n${corpus}`;

  const result = await callAIGatewayWithFallback(apiKey, MODELS, {
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: { type: "json_object" },
  });
  if (!result.ok) {
    console.error("AI extract failed", result.status, result.errText);
    if (result.status === 429) throw new SearchError("Rate limited. Please try again in a moment.", 429);
    if (result.status === 402) throw new SearchError("AI credits exhausted. Please try again later.", 402);
    throw new SearchError("Reading the faculty pages failed. Please try again.", 502);
  }
  const parsed = parseJsonContent(result.data?.choices?.[0]?.message?.content);
  const raw = Array.isArray(parsed?.professors) ? (parsed!.professors as Array<Record<string, unknown>>) : [];

  // Final guard: drop anyone whose email isn't in the allow-list.
  const verified: Professor[] = [];
  const seen = new Set<string>();
  for (const p of raw) {
    if (!p?.email) continue;
    const em = String(p.email).toLowerCase().trim();
    if (!sourceMap.has(em) || seen.has(em)) continue;
    seen.add(em);
    const name = String(p.name ?? "").trim();
    if (!name) continue;
    verified.push({
      name,
      title: String(p.title ?? "").trim(),
      department: String(p.department ?? filters.field ?? "").trim(),
      university: String(p.university ?? filters.university ?? "").trim(),
      email: em,
      profile_url: String(p.profile_url ?? sourceMap.get(em) ?? "").trim(),
      research_interests: Array.isArray(p.research_interests)
        ? p.research_interests.slice(0, 6).map((s) => String(s).trim()).filter(Boolean)
        : [],
      country: String(p.country ?? filters.country ?? "").trim(),
      email_source_url: sourceMap.get(em) ?? "",
    });
  }
  return verified;
}

/**
 * Second pass: read each professor's own page for what a directory never
 * carries - a real bio, their appointments, the papers they list. Anything
 * not on the page is left empty rather than guessed.
 */
async function enrichProfessors(
  professors: Professor[],
  alreadyScraped: Source[],
  firecrawlKey: string,
  aiKey: string,
): Promise<Professor[]> {
  if (professors.length === 0) return professors;

  const byUrl = new Map(alreadyScraped.map((s) => [s.url, s.text]));
  const targets = professors.slice(0, 8);
  const failures: number[] = [];

  const pages = await Promise.all(
    targets.map(async (p) => {
      const url = p.profile_url || p.email_source_url;
      if (!url) return { email: p.email, text: "" };
      const cached = byUrl.get(url);
      if (cached && cached.length > 400) return { email: p.email, text: cached };
      return { email: p.email, text: await firecrawlScrape(url, firecrawlKey, failures) };
    }),
  );

  const usable = pages.filter((p) => p.text.length > 200);
  if (usable.length === 0) return professors;

  const corpus = usable
    .map((p) => `=== PROFESSOR_EMAIL: ${p.email} ===\n${p.text.slice(0, 8000)}`)
    .join("\n\n")
    .slice(0, 60_000);

  const system = `You summarise academic faculty pages for a student who is about to email the professor.
For each PROFESSOR_EMAIL block, extract ONLY what the text actually states.
Never invent, infer, or embellish a bio, a position, a paper title, a venue, or a year.
If the page does not state something, leave that field out or return an empty array. An empty result is correct and expected.

Respond as strict JSON: { "enrichment": Entry[] }
Entry = {
  "email": string,            // copied verbatim from the PROFESSOR_EMAIL header
  "bio": string,              // 2-4 plain sentences: what they research, where, and what they are known for
  "experience": string[],     // up to 6 short phrases: appointments, prior institutions, lab/centre roles, notable honours
  "publications": Pub[]       // up to 6, most significant or most recent first
}
Pub = { "title": string, "venue"?: string, "year"?: string, "url"?: string }

The bio must be factual and specific - name the actual subfield, not "an accomplished researcher".
Publication titles must be copied from the page, not paraphrased. Only include a url if it appears in the text.`;

  const result = await callAIGatewayWithFallback(aiKey, MODELS, {
    messages: [
      { role: "system", content: system },
      { role: "user", content: corpus },
    ],
    response_format: { type: "json_object" },
  });
  // Enrichment is a bonus, not the product.
  if (!result.ok) {
    console.error("professor enrichment failed", result.status, result.errText);
    return professors;
  }

  const parsed = parseJsonContent(result.data?.choices?.[0]?.message?.content);
  const entries = Array.isArray(parsed?.enrichment) ? (parsed!.enrichment as Array<Record<string, unknown>>) : [];

  const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
  const map = new Map<string, { bio: string; experience: string[]; publications: Publication[] }>();
  for (const e of entries) {
    const email = str(e?.email, 200).toLowerCase();
    if (!email) continue;
    const rawPubs = Array.isArray(e?.publications) ? (e.publications as Array<Record<string, unknown>>) : [];
    map.set(email, {
      bio: str(e?.bio, 900),
      experience: (Array.isArray(e?.experience) ? e.experience : [])
        .slice(0, 6)
        .map((x: unknown) => str(x, 180))
        .filter(Boolean),
      publications: rawPubs
        .slice(0, 6)
        .map((pub) => ({
          title: str(pub?.title, 300),
          venue: str(pub?.venue, 160) || undefined,
          year: str(pub?.year, 12) || undefined,
          // Rendered as a link, so only http(s) gets through.
          url: /^https?:\/\//i.test(str(pub?.url, 600)) ? str(pub?.url, 600) : undefined,
        }))
        .filter((pub) => pub.title),
    });
  }

  return professors.map((p) => {
    const extra = map.get(p.email);
    return extra ? { ...p, ...extra } : p;
  });
}

function emailIndex(sources: Source[]): Map<string, string> {
  const map = new Map<string, string>(); // email -> page url
  for (const s of sources) {
    for (const e of extractEmails(s.text)) {
      if (!map.has(e)) map.set(e, s.url);
    }
  }
  return map;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const started = Date.now();
  const elapsed = () => Date.now() - started;

  try {
    const userId = await verifyAuth(req);
    if (!userId) return json({ error: "Unauthorized" }, 401);

    // Configuration and request validation come before consuming a credit.
    const firecrawlKey = Deno.env.get("FIRECRAWL_API_KEY");
    const lovableKey = Deno.env.get("LOVABLE_API_KEY");
    if (!firecrawlKey || !lovableKey) {
      return json(
        {
          error: !firecrawlKey
            ? "Professor search isn't configured yet - FIRECRAWL_API_KEY is missing on the server."
            : "Professor search isn't configured yet - LOVABLE_API_KEY is missing on the server.",
        },
        500,
      );
    }

    const body = (await req.json().catch(() => null)) as Filters | null;
    if (!body?.field || String(body.field).trim().length < 2) {
      return json({ error: "Field/department is required" }, 400);
    }
    const limit = Math.min(Math.max(Number(body.limit) || 12, 4), 20);

    // One credit per request - this endpoint makes several paid calls.
    const authHeader = req.headers.get("Authorization")!;
    const creditClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: hasCredit, error: creditError } = await creditClient.rpc("consume_credit", { _feature_type: "find_professors" });
    if (creditError || !hasCredit) {
      return json({ error: "OUT_OF_CREDITS", message: "You've run out of credits." }, 402);
    }

    // 1. Search, every phrasing at once.
    const queries = buildQueries(body);
    const settled = await Promise.allSettled(queries.map((q) => firecrawlSearch(q, firecrawlKey, 7)));
    const hits: SearchHit[] = [];
    const seenUrl = new Set<string>();
    let searchError: unknown = null;
    for (const s of settled) {
      if (s.status === "rejected") {
        searchError = searchError ?? s.reason;
        continue;
      }
      for (const h of s.value) {
        const key = h.url!.replace(/#.*$/, "").replace(/\/+$/, "");
        if (seenUrl.has(key)) continue;
        seenUrl.add(key);
        hits.push(h);
      }
    }
    if (hits.length === 0 && searchError) throw searchError;
    hits.sort((a, b) => academicScore(b.url!) - academicScore(a.url!));
    const useful = hits.filter((h) => academicScore(h.url!) >= 0);

    if (useful.length === 0) {
      return json({ success: true, professors: [], reason: "no_results", query: queries[0] });
    }

    // 2. Read the pages.
    const failures: number[] = [];
    const sources: Source[] = [];
    for (const h of useful) {
      if (h.markdown && h.markdown.length > 300) sources.push({ url: h.url!, text: revealEmails(h.markdown) });
    }
    const toScrape = useful.filter((h) => !sources.some((s) => s.url === h.url)).slice(0, 6);
    const scraped = await Promise.all(
      toScrape.map(async (h) => ({ url: h.url!, text: revealEmails(await firecrawlScrape(h.url!, firecrawlKey, failures)) })),
    );
    for (const s of scraped) if (s.text.length > 100) sources.push(s);

    if (sources.length === 0) {
      // Every scrape refused for the same account reason is a configuration
      // problem, not "no professors".
      const fatal = failures.find((f) => f === 401 || f === 402 || f === 403 || f === 429);
      if (fatal) throw firecrawlFailure(fatal);
      return json({ success: true, professors: [], reason: "no_pages", query: queries[0] });
    }

    // 3. Directories that only link to people: read the people.
    let index = emailIndex(sources);
    if (index.size < 6 && elapsed() < 45_000) {
      const known = new Set(sources.map((s) => s.url));
      const links = sources
        .filter((s) => academicScore(s.url) >= 2)
        .flatMap((s) => profileLinks(s))
        .filter((u) => !known.has(u))
        .slice(0, 10);
      if (links.length) {
        const pages = await Promise.all(
          links.map(async (u) => ({ url: u, text: revealEmails(await firecrawlScrape(u, firecrawlKey, failures)) })),
        );
        for (const p of pages) if (p.text.length > 100) sources.push(p);
        index = emailIndex(sources);
      }
    }

    if (index.size === 0) {
      return json({ success: true, professors: [], reason: "no_emails", query: queries[0] });
    }

    // 4. Pick the faculty.
    const professors = (await aiExtract(sources, index, body, lovableKey)).slice(0, limit);
    if (professors.length === 0) {
      return json({ success: true, professors: [], reason: "no_match", query: queries[0] });
    }

    // 5. Enrich while there is time left; verified contacts are the product.
    const enriched = elapsed() < BUDGET_MS - 45_000
      ? await enrichProfessors(professors, sources, firecrawlKey, lovableKey)
      : professors;

    return json({ success: true, professors: enriched, query: queries[0] });
  } catch (e) {
    console.error("find-professors error:", e);
    if (e instanceof SearchError) return json({ error: e.message }, e.status);
    return json({ error: e instanceof Error ? e.message : "Internal error" }, 500);
  }
});
