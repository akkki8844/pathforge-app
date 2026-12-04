import { useEffect, useState } from "react";

/**
 * One logo per website, found once and remembered.
 *
 * WHY THIS EXISTS
 *
 * Every logo in the app used to walk the same chain on its own: unavatar,
 * then Google's favicon service, then DuckDuckGo, moving on only when the
 * `<img>` fired `onError`. Two things broke that in production:
 *
 *   1. unavatar allows an anonymous visitor 25 lookups a day. A student who
 *      opened Universities or Scholarships spent that in seconds, and every
 *      logo for the rest of the day started with a failed request.
 *   2. Google and DuckDuckGo answer an unknown site with a 404 that still
 *      carries a placeholder image (a 16px grey globe, a 48px grey square).
 *      Browsers draw an image body whatever the status, so `onError` never
 *      fired and students saw globes where college crests should be.
 *
 * So each source is probed off-screen and judged by the size of what came
 * back. Google's placeholder is 16px; a real 128px request for a site with a
 * proper icon comes back at 32px or more. Anything smaller is treated as a
 * miss, and the lettered tile is the honest fallback: a crisp monogram reads
 * better than a blurry 16px favicon blown up to 40px.
 *
 * The answer, including "no logo", is kept in memory and in localStorage for
 * a week, so a page full of logos costs its probes once rather than on every
 * visit, and unavatar's daily allowance is only ever spent on sites the free
 * services could not answer.
 */

interface Source {
  url: string;
  /** Smallest natural width that counts as a real logo. */
  min: number;
  /** Rate-limited, and readable over CORS, so probed with fetch to tell "none" from "not today". */
  metered?: boolean;
  /**
   * The service answers a miss with a placeholder image (a 404 whose body
   * still decodes), so an `<img>` error from it can only mean the request
   * never got an answer: a dropped or reset connection. That is "not today",
   * not "no logo", and must not be remembered for a week.
   */
  errorUnsure?: boolean;
}

function sourcesFor(domain: string): Source[] {
  const bare = domain.replace(/^www\./, "");
  return [
    { url: `https://www.google.com/s2/favicons?domain=${bare}&sz=128`, min: 32, errorUnsure: true },
    // Google indexes some sites only under www. (pku.edu.cn is 16px bare and
    // 128px with www.), so the second ask is worth its one cheap request.
    { url: `https://www.google.com/s2/favicons?domain=www.${bare}&sz=128`, min: 32, errorUnsure: true },
    // Same index asked by page URL rather than by host, which finds the
    // touch icon for sites the host lookup misses (kfupm.edu.sa, ada.edu.az).
    {
      url: `https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${encodeURIComponent(`https://www.${bare}/`)}&size=128`,
      min: 32,
    },
    // Last, because an anonymous visitor gets 25 of these a day.
    { url: `https://unavatar.io/${bare}?fallback=false`, min: 24, metered: true },
  ];
}

const STORE_KEY = "pf_site_logo_v1";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 800;
const MAX_INLINE = 60;

type Entry = [src: string | null, at: number];

const memory = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();
let store: Record<string, Entry> | null = null;

function loadStore(): Record<string, Entry> {
  if (store) return store;
  store = {};
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Entry>;
      const now = Date.now();
      for (const [k, v] of Object.entries(parsed)) {
        if (Array.isArray(v) && now - v[1] < TTL_MS) store[k] = v;
      }
    }
  } catch {
    /* private mode or corrupt value: start empty */
  }
  return store;
}

let saveTimer: number | undefined;
function persist(domain: string, src: string | null, ttlLeft = TTL_MS) {
  const s = loadStore();
  // Stored as "when it was found", backdated so a short-lived answer expires
  // on the same check as everything else.
  s[domain] = [src, Date.now() - (TTL_MS - ttlLeft)];
  if (saveTimer) return;
  // Batched: a list of forty logos resolves in a burst, and forty synchronous
  // localStorage writes of a growing blob would each serialise all of it.
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    try {
      // Newest first; inline images are the heavy entries, so only the most
      // recent few dozen keep theirs and the rest are looked up again later.
      let inline = 0;
      const entries = Object.entries(loadStore())
        .sort((a, b) => b[1][1] - a[1][1])
        .slice(0, MAX_ENTRIES)
        .filter(([, [src]]) => !src?.startsWith("data:") || ++inline <= MAX_INLINE);
      localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      /* quota or private mode: memory still has it */
    }
  }, 400);
}

/** Inconclusive: the source did not say no, it just did not answer in time or said "not today". */
type Probe = boolean | "unsure";

/** Small logos from the metered service are kept as data, so showing them never spends a lookup. */
const INLINE_MAX_BYTES = 24 * 1024;

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

/** Probes over CORS so a 429 can be told apart from "no logo". Resolves to the src to show. */
async function probeMetered({ url, min }: Source): Promise<{ result: Probe; src?: string; short?: boolean }> {
  try {
    const res = await fetch(url, { mode: "cors", referrerPolicy: "no-referrer" });
    if (res.status === 429) return { result: "unsure" };
    if (!res.ok) return { result: false };
    const blob = await res.blob();
    try {
      const bmp = await createImageBitmap(blob);
      const ok = bmp.width >= min;
      bmp.close();
      if (!ok) return { result: false };
    } catch {
      // A format createImageBitmap can't decode (some .ico files) still
      // renders in an <img>; the service answered 200, so trust it.
    }
    const inline = blob.size <= INLINE_MAX_BYTES ? await blobToDataUrl(blob) : null;
    // Too big to keep inline: show it by URL, but only remember that for a
    // day, since each later display is another metered request.
    return inline ? { result: true, src: inline } : { result: true, src: url, short: true };
  } catch {
    return { result: "unsure" };
  }
}

/**
 * Long enough for a slow connection. On a congested network a small image can
 * take 7-8 s, and a timeout only leaves the monogram up for this visit, so
 * cutting it short throws away a logo that was on its way.
 */
const PROBE_TIMEOUT_MS = 15000;

function probe({ url, min, errorUnsure }: Source): Promise<Probe> {
  return new Promise((resolve) => {
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    const timer = window.setTimeout(() => done("unsure"), PROBE_TIMEOUT_MS);
    function done(ok: Probe) {
      window.clearTimeout(timer);
      img.onload = img.onerror = null;
      resolve(ok);
    }
    img.onload = () => done(img.naturalWidth >= min);
    img.onerror = () => done(errorUnsure ? "unsure" : false);
    img.src = url;
  });
}

/**
 * At most a few domains are looked up at once. A list of sixty logos used to
 * start every probe together, and the queued ones could hit their timeout
 * before their request had even left the browser.
 */
const MAX_CONCURRENT = 6;
let running = 0;
const waiting: (() => void)[] = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/** Synchronous answer if this domain has been resolved before. `undefined` means not yet known. */
export function knownSiteLogo(domain: string | null | undefined): string | null | undefined {
  if (!domain) return null;
  const key = domain.toLowerCase();
  if (memory.has(key)) return memory.get(key);
  if (typeof window === "undefined") return undefined;
  const hit = loadStore()[key];
  if (hit) {
    memory.set(key, hit[0]);
    return hit[0];
  }
  return undefined;
}

export function resolveSiteLogo(domain: string): Promise<string | null> {
  const key = domain.toLowerCase();
  const known = knownSiteLogo(key);
  if (known !== undefined) return Promise.resolve(known);
  const pending = inflight.get(key);
  if (pending) return pending;
  const run = withSlot(async () => {
    let found: string | null = null;
    let unsure = false;
    let short = false;
    for (const source of sourcesFor(key)) {
      if (source.metered) {
        const m = await probeMetered(source);
        if (m.result === "unsure") unsure = true;
        else if (m.result && m.src) {
          found = m.src;
          short = !!m.short;
          break;
        }
        continue;
      }
      const ok = await probe(source);
      if (ok === "unsure") unsure = true;
      else if (ok) {
        found = source.url;
        break;
      }
    }
    memory.set(key, found);
    // A miss that might only be a slow network or the daily allowance is kept
    // for this page view and tried again on a later visit, not for a week.
    if (found) persist(key, found, short ? 24 * 60 * 60 * 1000 : TTL_MS);
    else if (!unsure) persist(key, null);
    inflight.delete(key);
    return found;
  });
  inflight.set(key, run);
  return run;
}

export type SiteLogoState =
  | { status: "loading"; src: null }
  | { status: "ready"; src: string }
  | { status: "none"; src: null };

function stateFor(domain: string | null | undefined): SiteLogoState {
  const known = knownSiteLogo(domain);
  if (known === undefined) return { status: "loading", src: null };
  return known ? { status: "ready", src: known } : { status: "none", src: null };
}

/** The logo for a domain, resolved once per browser and shared by every component. */
export function useSiteLogo(domain: string | null | undefined): SiteLogoState {
  // The state remembers which domain it answers for. A recycled row that is
  // handed a new domain must not paint the previous one's logo, even for the
  // single frame before the effect below catches up.
  const [held, setHeld] = useState(() => ({ domain, state: stateFor(domain) }));

  useEffect(() => {
    const now = stateFor(domain);
    setHeld({ domain, state: now });
    if (!domain || now.status !== "loading") return;
    let live = true;
    void resolveSiteLogo(domain).then((src) => {
      if (live) setHeld({ domain, state: src ? { status: "ready", src } : { status: "none", src: null } });
    });
    return () => {
      live = false;
    };
  }, [domain]);

  return held.domain === domain ? held.state : stateFor(domain);
}
