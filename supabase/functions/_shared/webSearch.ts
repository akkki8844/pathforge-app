/**
 * Live web search and page reading for edge functions.
 *
 * Two providers, in order:
 *
 *  1. Firecrawl, when FIRECRAWL_API_KEY is set. Best results and clean page
 *     markdown.
 *  2. DuckDuckGo's HTML endpoint for search, and a plain fetch with the HTML
 *     stripped for reading a page. No key, no account, no credit.
 *
 * The second exists because the advisor used to depend on Firecrawl alone,
 * via the firecrawl-search function: a missing key, a Firecrawl outage, an
 * exhausted Firecrawl balance, or the student being out of credits for that
 * function's own meter all ended the same way, with the advisor telling the
 * student it could not search the web. Now any one of those falls through
 * to a search that still works.
 */

export type SearchResult = { title: string; url: string; snippet: string };

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128 Safari/537.36";

function decodeEntities(s: string): string {
  return s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

/** https only, and never a private, loopback or link-local address. */
export function isSafePublicUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return false;
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 10 || a === 127 || a === 0 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }
  if (host.includes(":") || host.startsWith("[")) return false;
  return true;
}

async function firecrawlSearch(query: string, limit: number): Promise<SearchResult[] | null> {
  const key = Deno.env.get("FIRECRAWL_API_KEY");
  if (!key) return null;
  try {
    const r = await fetch("https://api.firecrawl.dev/v2/search", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, limit }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) {
      console.warn("firecrawl search failed", r.status);
      return null;
    }
    const data = await r.json();
    const list: any[] = Array.isArray(data?.data?.web)
      ? data.data.web
      : Array.isArray(data?.data)
        ? data.data
        : [];
    const out = list
      .map((x) => ({
        title: String(x?.title || x?.url || "Untitled").slice(0, 200),
        url: String(x?.url || ""),
        snippet: String(x?.description || x?.snippet || "").slice(0, 400),
      }))
      .filter((x) => x.url.startsWith("http"));
    return out.length ? out : null;
  } catch (e) {
    console.warn("firecrawl search error", String(e));
    return null;
  }
}

async function duckDuckGoSearch(query: string, limit: number): Promise<SearchResult[]> {
  try {
    const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) return [];
    const html = await r.text();
    const out: SearchResult[] = [];
    const blocks = html.split(/class="result results_links/).slice(1);
    for (const block of blocks) {
      const a = block.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
      if (!a) continue;
      let href = a[1].replace(/&amp;/g, "&");
      const wrapped = href.match(/[?&]uddg=([^&]+)/);
      if (wrapped) href = decodeURIComponent(wrapped[1]);
      if (href.startsWith("//")) href = `https:${href}`;
      // Sponsored results route through duckduckgo.com/y.js; skip them.
      if (!/^https?:\/\//.test(href) || /duckduckgo\.com\/y\.js/.test(href)) continue;
      const sn = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/);
      out.push({
        title: decodeEntities(a[2]).slice(0, 200) || href,
        url: href,
        snippet: sn ? decodeEntities(sn[1]).slice(0, 400) : "",
      });
      if (out.length >= limit) break;
    }
    return out;
  } catch (e) {
    console.warn("duckduckgo search error", String(e));
    return [];
  }
}

/** Search the live web. Never throws; an empty array means nothing was found. */
export async function searchWeb(query: string, limit = 5): Promise<SearchResult[]> {
  const q = query.trim().slice(0, 300);
  if (!q) return [];
  return (await firecrawlSearch(q, limit)) ?? (await duckDuckGoSearch(q, limit));
}

async function firecrawlScrape(url: string): Promise<{ title: string; markdown: string } | null> {
  const key = Deno.env.get("FIRECRAWL_API_KEY");
  if (!key) return null;
  try {
    const r = await fetch("https://api.firecrawl.dev/v2/scrape", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!r.ok) return null;
    const data = await r.json();
    const doc = data?.data ?? data;
    const markdown = String(doc?.markdown || "");
    if (!markdown) return null;
    return { title: String(doc?.metadata?.title || url), markdown };
  } catch {
    return null;
  }
}

async function plainFetch(url: string): Promise<{ title: string; markdown: string } | null> {
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,text/plain;q=0.9" },
      redirect: "follow",
      signal: AbortSignal.timeout(15_000),
    });
    // A redirect may land somewhere private; check where it ended up.
    if (!r.ok || !isSafePublicUrl(r.url || url)) return null;
    const type = r.headers.get("content-type") || "";
    if (!/text\/html|text\/plain|application\/xhtml/.test(type)) return null;
    const html = (await r.text()).slice(0, 2_000_000);
    const title = decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || url);
    const body = html
      .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|li|h[1-6]|tr|br)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n");
    // One line per block element; entities and inline tags are cleaned per line
    // so the whitespace collapse cannot swallow the line breaks.
    const markdown = body
      .split("\n")
      .map((l) => decodeEntities(l))
      .filter(Boolean)
      .join("\n")
      .slice(0, 20000);
    return markdown ? { title, markdown } : null;
  } catch {
    return null;
  }
}

/** Read one public https page as text. Null when it cannot be read. */
export async function readPage(url: string): Promise<{ title: string; markdown: string } | null> {
  if (!isSafePublicUrl(url)) return null;
  return (await firecrawlScrape(url)) ?? (await plainFetch(url));
}
