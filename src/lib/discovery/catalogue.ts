import type { Activity } from "@/lib/activities";

/**
 * The rows behind every discovery page, typed for what each page draws.
 *
 * `items.ts` flattens every surface into one row shape so the dashboard can
 * count and sample them. The pages need more than that: a career has a wage
 * and a growth rate, a school has a net price at five incomes, a competition
 * has a level and a grade range. Each loader here returns the full record and
 * is cached, so opening the same page twice reads the network once.
 *
 * Sources:
 * - Activities: the catalogue in `lib/activitiesCatalogue.ts`.
 * - Programs: the majors table in `lib/majors.ts`.
 * - Essays: the supplement prompts in `lib/universities.ts`.
 * - Careers: BLS Employment Projections, built into public/data/explore by
 *   scripts/build-explore-data.py.
 * - Financial aid: College Scorecard, built by the same script.
 */

function once<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    if (!pending) {
      pending = load().catch((err) => {
        // A failed load must not be cached, or the retry button would retry nothing.
        pending = null;
        throw err;
      });
    }
    return pending;
  };
}

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (await res.json()) as T;
}

/* -------------------------------------------------------------- activities */

export type ActivitySurface = "competitions" | "research" | "summer" | "internships";

export interface ActivityRow {
  id: string;
  a: Activity;
  /** Grades the activity says it suits, as numbers. Empty when it does not say. */
  grades: number[];
  /** "Online or worldwide", or the country it runs in. */
  where: string;
}

/** "Best for Grades 9-12", "10-11", "Grade 11 (18+)" -> [9, 10, 11, 12]. */
export function parseGrades(text: string): number[] {
  const m = (text || "").match(/(\d{1,2})\s*(?:-|to|\u2013)\s*(\d{1,2})/);
  if (m) {
    const lo = Number(m[1]);
    const hi = Number(m[2]);
    if (lo <= hi && hi <= 13) return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  }
  const one = (text || "").match(/(\d{1,2})/);
  return one ? [Number(one[1])] : [];
}

export function whereOf(a: Activity): string {
  if (a.countries.length === 0) return "Online or worldwide";
  if (a.countries.length === 1) return a.countries[0];
  return "Several countries";
}

export function activityMatches(surface: ActivitySurface, a: Activity): boolean {
  const hay = `${a.name} ${a.category} ${a.description}`;
  if (surface === "competitions") return a.type === "Competition";
  if (surface === "research") return a.type === "Research";
  if (surface === "summer") return /summer/i.test(hay);
  return /intern(ship)?\b/i.test(hay);
}

export const loadActivities = once(async (): Promise<ActivityRow[]> => {
  const { loadActivityCatalogue } = await import("@/lib/activities");
  const { activities } = await loadActivityCatalogue();
  // A handful of entries share an id with another (ISEF is listed once as
  // research and once as a competition). The second gets a suffix, so a row
  // can always be opened by its id and keyed by it.
  const used = new Map<string, number>();
  return activities.map((a) => {
    const n = (used.get(a.id) ?? 0) + 1;
    used.set(a.id, n);
    return { id: n === 1 ? a.id : `${a.id}-${n}`, a, grades: parseGrades(a.gradeSuitability), where: whereOf(a) };
  });
});

/* ----------------------------------------------------------------- careers */

interface CareerFile {
  source: string;
  url: string;
  year: number;
  horizon: number;
  all: { w: number; c: number };
  groups: string[];
  degrees: string[];
  rows: {
    t: string;
    s: string;
    g: number;
    e?: number;
    f?: number;
    c?: number;
    o?: number;
    w?: number;
    wp?: boolean;
    d: number;
    x?: string;
    j?: string;
    u?: string;
    m: string[];
  }[];
}

export interface Career {
  id: string;
  title: string;
  soc: string;
  /** The BLS major group, without the trailing word "occupations". */
  field: string;
  /** Employment in the base and horizon years, in people. */
  jobs?: number;
  jobsLater?: number;
  /** Percent change over the projection decade. */
  growth?: number;
  /** Openings a year, in people. */
  openings?: number;
  /** Median annual wage in dollars. */
  wage?: number;
  /** True when the BLS published the wage as a floor ("or more"). */
  wageFloor: boolean;
  education: string;
  experience?: string;
  training?: string;
  ooh?: string;
  majors: string[];
}

export interface Careers {
  source: string;
  url: string;
  year: number;
  horizon: number;
  /** Every occupation in the economy: the median wage and the decade's growth. */
  all: { wage: number; growth: number };
  rows: Career[];
}

const shortField = (g: string) =>
  g
    .replace(/ occupations$/i, "")
    .replace(/^Educational instruction and library$/, "Education and libraries")
    .replace(/^Arts, design, entertainment, sports, and media$/, "Arts, design and media")
    .replace(/^Healthcare practitioners and technical$/, "Healthcare practitioners")
    .replace(/^Life, physical, and social science$/, "Life, physical and social science")
    .replace(/^Business and financial operations$/, "Business and finance")
    .replace(/^Computer and mathematical$/, "Computing and mathematics");

/** Stable, readable id for a career: "software-developers-15-1252". */
const careerId = (title: string, soc: string) =>
  `${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)}-${soc}`;

export const loadCareers = once(async (): Promise<Careers> => {
  const file = await json<CareerFile>("/data/explore/careers.json");
  return {
    source: file.source,
    url: file.url,
    year: file.year,
    horizon: file.horizon,
    all: { wage: file.all.w, growth: file.all.c },
    rows: file.rows.map((r) => ({
      id: careerId(r.t, r.s),
      title: r.t,
      soc: r.s,
      field: shortField(file.groups[r.g] ?? ""),
      jobs: r.e !== undefined ? Math.round(r.e * 1000) : undefined,
      jobsLater: r.f !== undefined ? Math.round(r.f * 1000) : undefined,
      growth: r.c,
      openings: r.o !== undefined ? Math.round(r.o * 1000) : undefined,
      wage: r.w,
      wageFloor: !!r.wp,
      education: file.degrees[r.d] ?? "",
      experience: r.x,
      training: r.j,
      ooh: r.u,
      majors: r.m,
    })),
  };
});

/* --------------------------------------------------------------------- aid */

interface AidFile {
  source: string;
  url: string;
  brackets: string[];
  rows: {
    n: string;
    c: string;
    s: string;
    h: string;
    p?: string;
    y: 1 | 2;
    a?: number;
    g?: number;
    np: number;
    q: (number | null)[];
    t: number;
    ti?: number;
    to?: number;
    pl?: number;
    fl?: number;
    db?: number;
    er?: number;
    cr?: number;
  }[];
}

export interface School {
  id: string;
  name: string;
  city: string;
  state: string;
  /** Registrable domain, "mit.edu", for matching against the atlas. */
  domain: string;
  calculator?: string;
  control: "public" | "private";
  admitRate?: number;
  undergrads?: number;
  /** Average net price across every income. */
  net: number;
  /** Average net price for each of the five income brackets, lowest first. */
  byIncome: (number | null)[];
  /** Cost of attendance: tuition, fees, housing, food, books. In-state for publics. */
  cost: number;
  tuitionIn?: number;
  tuitionOut?: number;
  pell?: number;
  loans?: number;
  debt?: number;
  earnings?: number;
  completion?: number;
}

export interface Aid {
  source: string;
  url: string;
  brackets: string[];
  rows: School[];
}

function registrable(host: string): string {
  const parts = host.replace(/^www\d?\./, "").split(".").filter(Boolean);
  return parts.slice(-2).join(".");
}

const schoolId = (name: string, state: string) =>
  `${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)}-${state.toLowerCase()}`;

export const loadAid = once(async (): Promise<Aid> => {
  const file = await json<AidFile>("/data/explore/aid.json");
  const used = new Set<string>();
  return {
    source: file.source,
    url: file.url,
    brackets: file.brackets,
    rows: file.rows.map((r) => {
      let id = schoolId(r.n, r.s);
      if (used.has(id)) {
        let n = 2;
        while (used.has(`${id}-${n}`)) n++;
        id = `${id}-${n}`;
      }
      used.add(id);
      return {
        id,
        name: r.n,
        city: r.c,
        state: r.s,
        domain: registrable(r.h || ""),
        calculator: r.p,
        control: r.y === 1 ? "public" : "private",
        admitRate: r.a,
        undergrads: r.g,
        net: r.np,
        byIncome: r.q,
        cost: r.t,
        tuitionIn: r.ti,
        tuitionOut: r.to,
        pell: r.pl,
        loans: r.fl,
        debt: r.db,
        earnings: r.er,
        completion: r.cr,
      };
    }),
  };
});

/* ------------------------------------------------------------------ essays */

export interface Prompt {
  id: string;
  uni: string;
  uniId: string;
  uniName: string;
  label: string;
  prompt: string;
  words: number;
  /** What Pathforge knows about how this school's prompts were checked. */
  note: string;
}

export const loadPrompts = once(async (): Promise<Prompt[]> => {
  const { UNIVERSITIES } = await import("@/lib/universities");
  const out: Prompt[] = [];
  for (const u of UNIVERSITIES) {
    for (const s of u.supplements) {
      out.push({
        id: `${u.id}-${s.id}`,
        uni: u.shortName || u.name,
        uniId: u.id,
        uniName: u.name,
        label: s.label,
        prompt: s.prompt,
        words: s.wordLimit,
        note: u.notes,
      });
    }
  }
  return out;
});

/** Prompts are chosen by how long they are as often as by what they ask. */
export const LENGTH_BANDS = ["Under 100 words", "100 to 250 words", "250 to 500 words", "Over 500 words", "No limit given"];

export function lengthBand(words: number): string {
  if (!words) return LENGTH_BANDS[4];
  if (words < 100) return LENGTH_BANDS[0];
  if (words <= 250) return LENGTH_BANDS[1];
  if (words <= 500) return LENGTH_BANDS[2];
  return LENGTH_BANDS[3];
}

/* ------------------------------------------------------------------ format */

export const usd = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;

/** $135,980 -> "$136k"; used where a figure has to fit a chart label. */
export const usdShort = (n: number) =>
  n >= 1000 ? `$${Math.round(n / 1000).toLocaleString("en-US")}k` : `$${Math.round(n)}`;

export const pct = (r: number, digits = 0) => `${(r * 100).toFixed(digits)}%`;

export const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${Math.abs(n).toFixed(1).replace(/\.0$/, "")}%`;

/** 1,717,800 -> "1.7 million"; 95,300 -> "95,300". */
export function people(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")} million`;
  return Math.round(n).toLocaleString("en-US");
}
