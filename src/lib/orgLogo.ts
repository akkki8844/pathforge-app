import { useEffect, useMemo, useState } from "react";
import { normalizeCompany, resolveCompanyDomain } from "@/lib/companyDomains";
import { str, type LoggedEntry, type RecordKind } from "@/lib/outcomesRecord";

/**
 * Which organisation an Outcomes entry belongs to, and the website its logo
 * lives on, found without the student having to do anything.
 *
 * HOW A NAME BECOMES A LOGO
 *
 *   1. A domain the student picked from the suggestions while typing the
 *      organisation (stored on the entry as `orgDomain`), the way LinkedIn
 *      links a position to a company page.
 *   2. The curated table in `companyDomains` (Google, the Red Cross, ...).
 *   3. Clearbit's free company autocomplete, which answers a name with the
 *      companies it knows and their domains. Only a result whose name is the
 *      same name is taken ("Indus International School Pune" is Indus
 *      International School, indusschool.com); a near miss is not, because the
 *      wrong company's logo beside a student's role is worse than none.
 *   4. Club, team and society names ("Coding Club", "Robotics Team") belong to
 *      the student's own school, so they take the school's logo. Generic names
 *      are never sent to the lookup: "Coding Club" would come back as some
 *      company called Coding Club.
 *   5. The entry's own link (a GitHub repository, a Medium post).
 *
 * Answers, "no logo" included, are kept for a month in localStorage, so a
 * profile costs its lookups once. Only organisation names go to Clearbit; the
 * logo image itself comes through `siteLogo`, as everywhere else in the app.
 */

export interface OrgSuggestion {
  name: string;
  domain: string;
}

const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

/** A bare host name, lower case, or null when the value is not one. */
export function cleanDomain(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const host = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  return DOMAIN_RE.test(host) ? host : null;
}

function hostOf(url: string): string | null {
  try {
    return cleanDomain(new URL(url).hostname);
  } catch {
    return null;
  }
}

// --- What counts as a generic name ------------------------------------------------

/**
 * Words that on their own name no particular organisation. A name made only of
 * these ("Coding Club", "Model United Nations", "Regional Science Olympiad") is
 * never looked up.
 */
const GENERIC = new Set(
  (
    "a an the of and for at in on to by with my our your local personal weekend " +
    "school schools high junior senior middle primary secondary college university academy inter " +
    "student students club clubs society team teams council committee chapter house houses league group " +
    "association union band choir orchestra ensemble crew squad varsity class grade year " +
    "newspaper magazine journal yearbook blog podcast channel website site page portfolio " +
    "model united nations mun debate debating quiz drama theatre theater art arts music film photography dance " +
    "sport sports football soccer cricket basketball tennis badminton hockey swimming athletics chess yoga " +
    "science maths math mathematics physics chemistry biology computer computing coding programming robotics " +
    "ai tech technology innovation engineering design business finance economics entrepreneurship marketing " +
    "history geography english literature writing reading book books language languages " +
    "community service volunteer volunteers volunteering charity fair fundraiser drive cleanup " +
    "environment environmental eco green climate social media youth global international national regional " +
    "state city district zonal olympiad informatics competition contest championship tournament cup hackathon " +
    "challenge award awards prize scholarship honour honor head prefect captain president secretary " +
    "research lab project projects program programme initiative startup company firm centre center " +
    "learning teaching tutoring tuition summer winter camp workshop course online independent self"
  ).split(" "),
);

function tokensOf(name: string): string[] {
  return normalizeCompany(name)
    .split(/[\s\-/()]+/)
    .filter(Boolean);
}

/** True when every word of the name is a generic one (or there are none). */
export function isGenericOrg(name: string): boolean {
  const tokens = tokensOf(name);
  return tokens.every((t) => GENERIC.has(t) || /^\d+$/.test(t));
}

/** Names that are part of a school: its clubs, teams, houses, councils and papers. */
const SCHOOLISH =
  /\b(school|club|team|society|council|committee|house|band|choir|orchestra|ensemble|newspaper|magazine|yearbook|mun|model united nations|prefect|student|varsity|inter-?school|intra-?school)\b/i;

// --- The lookup -----------------------------------------------------------------------

const STORE_KEY = "pf_org_domain_v1";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 400;

type Entry = [domain: string | null, at: number];
const memory = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null | undefined>>();
let store: Record<string, Entry> | null = null;

function loadStore(): Record<string, Entry> {
  if (store) return store;
  store = {};
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const now = Date.now();
      for (const [k, v] of Object.entries(JSON.parse(raw) as Record<string, Entry>)) {
        if (Array.isArray(v) && now - v[1] < TTL_MS) store[k] = v;
      }
    }
  } catch {
    /* private mode or a corrupt value: start empty */
  }
  return store;
}

let saveTimer: number | undefined;
function remember(key: string, domain: string | null) {
  memory.set(key, domain);
  loadStore()[key] = [domain, Date.now()];
  if (saveTimer) return;
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined;
    try {
      const entries = Object.entries(loadStore())
        .sort((a, b) => b[1][1] - a[1][1])
        .slice(0, MAX_ENTRIES);
      localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      /* quota or private mode: memory still has it */
    }
  }, 400);
}

/** At most a few lookups at once, so a long profile does not fire them all together. */
const MAX_CONCURRENT = 4;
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

/**
 * Companies and organisations whose name starts like `query`, with their
 * domains. Empty on any failure: suggestions are a convenience.
 */
export async function suggestOrgs(query: string, signal?: AbortSignal): Promise<OrgSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  try {
    const res = await fetch(
      `https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(q)}`,
      { signal, credentials: "omit", referrerPolicy: "no-referrer" },
    );
    if (!res.ok) return [];
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return [];
    const out: OrgSuggestion[] = [];
    for (const item of data) {
      const name = typeof item?.name === "string" ? item.name.trim() : "";
      const domain = cleanDomain(item?.domain);
      if (name && domain && !out.some((o) => o.domain === domain)) out.push({ name, domain });
    }
    return out;
  } catch {
    return [];
  }
}

/** Where an organisation field names a part and the whole: "Coding Club, Indus International School". */
const SPLIT_RE = /\s*(?:,|\s-\s|\s@\s|\bat\b)\s*/i;

/** The name with anything after a comma, dash or "at", or in brackets, dropped. */
const coreOf = (name: string) => name.replace(/\(.*?\)/g, " ").split(SPLIT_RE)[0];

/**
 * Whether a suggestion names the same organisation: the same words, or the
 * same words followed by at most two that are not generic (a city, a campus).
 */
function sameOrg(asked: string, found: string): boolean {
  const a = tokensOf(coreOf(asked));
  const f = tokensOf(coreOf(found));
  if (!a.length || !f.length) return false;
  // "Coding Club" is never the answer, whatever was asked.
  if (isGenericOrg(coreOf(found))) return false;
  if (a.join(" ") === f.join(" ")) return true;
  if (a.length <= f.length || a.length - f.length > 2) return false;
  if (a.slice(0, f.length).join(" ") !== f.join(" ")) return false;
  return a.slice(f.length).every((t) => !GENERIC.has(t));
}

/** Known answer without a request: a domain, null for "none", undefined for "not asked yet". */
function known(name: string): string | null | undefined {
  if (isGenericOrg(coreOf(name))) return null;
  const curated = resolveCompanyDomain(name) ?? resolveCompanyDomain(coreOf(name));
  if (curated) return curated;
  const key = normalizeCompany(name);
  if (memory.has(key)) return memory.get(key);
  const hit = typeof window === "undefined" ? undefined : loadStore()[key];
  if (hit) {
    memory.set(key, hit[0]);
    return hit[0];
  }
  return undefined;
}

/** The domain an organisation's logo lives on, or null. Undefined when the lookup could not be made. */
export function lookupOrgDomain(name: string): Promise<string | null | undefined> {
  const k = known(name);
  if (k !== undefined) return Promise.resolve(k);
  const key = normalizeCompany(name);
  const pending = inflight.get(key);
  if (pending) return pending;
  const run = withSlot(async () => {
    let answer: string | null | undefined = null;
    // The service matches from the start of a name and drops a query that has
    // a city tacked on, so a miss is asked again with the last word or two off
    // ("Indus International School Pune", then "Indus International School").
    // `sameOrg` still decides whether what comes back is the same organisation.
    const words = coreOf(name).trim().split(/\s+/);
    for (let cut = 0; cut <= 2 && words.length - cut >= 2; cut++) {
      try {
        const res = await fetch(
          `https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(words.slice(0, words.length - cut).join(" "))}`,
          { credentials: "omit", referrerPolicy: "no-referrer" },
        );
        if (!res.ok) {
          answer = undefined;
          break;
        }
        const data: unknown = await res.json();
        const list = Array.isArray(data) ? data : [];
        const hit = list.find((item) => typeof item?.name === "string" && sameOrg(name, item.name));
        if (hit) {
          answer = cleanDomain(hit.domain);
          break;
        }
      } catch {
        answer = undefined;
        break;
      }
    }
    // A failed request is "not today", not "no logo": only real answers are kept.
    if (answer !== undefined) remember(key, answer);
    inflight.delete(key);
    return answer;
  });
  inflight.set(key, run);
  return run;
}

// --- Per entry ------------------------------------------------------------------------

/** The organisation an entry names, by kind: the issuer of a certificate, the venue of a paper. */
export function orgNameOf(entry: LoggedEntry): string {
  const { row, spec } = entry;
  switch (spec.id) {
    case "certification":
      return str(row, "result").trim();
    case "research":
    case "publication":
      return str(row, "venue").trim();
    case "portfolio":
      return str(row, "platform").trim();
    case "competition":
    case "award":
      return str(row, spec.titleKey).trim();
    case "project":
      return "";
    default:
      return str(row, "organization").trim();
  }
}

/** The names worth asking about for one organisation field, most specific first. */
function candidatesOf(name: string): string[] {
  const parts = name
    .split(/\s*(?:,|\s-\s|\s@\s|\bat\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  const out = [name.trim(), ...parts.slice(1).reverse(), parts[0] ?? ""].filter(Boolean);
  return [...new Set(out)];
}

export interface OrgLogoQuery {
  name: string;
  /** A domain picked from the suggestions (the entry's `orgDomain`). */
  explicit?: unknown;
  /** The entry's own link. */
  link?: string;
  /** The student's school, for club and team names. */
  school?: string | null;
}

/** Whether the name reads as part of a school, so it takes the school's logo when it has none of its own. */
export function isSchoolish(name: string): boolean {
  return SCHOOLISH.test(name);
}

/**
 * The domain to show a logo for, resolved in the order set out at the top of
 * this file. `pending` is true while a lookup is in flight.
 */
export function useOrgDomain({ name, explicit, link, school }: OrgLogoQuery): {
  domain: string | null;
  pending: boolean;
} {
  const picked = cleanDomain(explicit);
  const linkHost = link ? hostOf(link) : null;
  const names = useMemo(() => {
    const list = name ? candidatesOf(name) : [];
    const schoolName = school?.trim();
    if (schoolName && name && isSchoolish(name) && !list.includes(schoolName)) list.push(schoolName);
    return list;
  }, [name, school]);

  const firstKnown = (): { domain: string | null; open: boolean } => {
    for (const n of names) {
      const k = known(n);
      if (k === undefined) return { domain: null, open: true };
      if (k) return { domain: k, open: false };
    }
    return { domain: null, open: false };
  };

  const [state, setState] = useState(() => {
    if (picked) return { domain: picked as string | null, pending: false };
    const k = firstKnown();
    return { domain: k.domain, pending: k.open };
  });

  const namesKey = names.join("|");
  useEffect(() => {
    if (picked) {
      setState({ domain: picked, pending: false });
      return;
    }
    let live = true;
    const k = firstKnown();
    setState({ domain: k.domain, pending: k.open });
    if (!k.open) return;
    (async () => {
      for (const n of names) {
        const d = await lookupOrgDomain(n);
        if (!live) return;
        if (d) {
          setState({ domain: d, pending: false });
          return;
        }
      }
      if (live) setState({ domain: null, pending: false });
    })();
    return () => {
      live = false;
    };
    // `names` is keyed by its joined value; `firstKnown` reads it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, namesKey]);

  return { domain: state.domain ?? (state.pending ? null : linkHost), pending: state.pending };
}

/** The kinds whose square is a place (a building) rather than a thing the student made or won. */
export const PLACE_KINDS: RecordKind[] = ["work", "leadership", "activity", "service"];
