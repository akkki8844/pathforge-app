import type { School } from "@/lib/discovery/catalogue";
import { findCollegeByName } from "@/lib/colleges";
import { canonicalCountry } from "@/lib/countries";
import { dateKey, parseDateKey } from "@/lib/routine/dates";

/**
 * Aid Path: every financial aid form a student's colleges ask for, with the
 * date each one is due, kept in their planner.
 *
 * The facts come from two official sources, built into
 * public/data/explore/aid-path.json by scripts/build-aid-path.mjs: College
 * Board's list of CSS Profile participants (who asks for it, from whom) and
 * Federal Student Aid's state deadlines. Nothing here guesses a college's own
 * aid deadline. Those differ by college and by year, so the student enters
 * each one, and the date lives on a planner task.
 *
 * The planner is the only store. Each form is one `routine_tasks` row whose
 * description ends with a reference line ("Aid Path · aid/2027-28/fafsa"), so
 * ticking it here, on the calendar or in the Chrome extension is the same
 * write, and the path is the same on every device. This module is pure: it
 * reads data and tasks and says what the path is; useAidPath does the writes.
 */

/* -------------------------------------------------------------------- data */

interface AidPathFile {
  cycle: string;
  fetched: string;
  federalDeadline: string;
  sources: { css: string; fafsa: string };
  css: { c: string; n: string; s: string; d: 0 | 1; i: 0 | 1; p: 0 | 1; x: 0 | 1 }[];
  states: Record<string, { t: string | null; b: string; d: string[]; a?: 1; o?: 1; l?: { href: string; text: string }[] }[]>;
}

/** What College Board says one college asks for. */
export interface CssRule {
  /** CSS Profile required from U.S. students. */
  domestic: boolean;
  /** CSS Profile required from international students. */
  international: boolean;
  /** A separate Profile from a noncustodial parent. */
  noncustodial: boolean;
  /** Tax documents collected through College Board's IDOC. */
  idoc: boolean;
}

export interface StateProgram {
  /** The program's name, or null when the state lists a single date. */
  title: string | null;
  /** Federal Student Aid's own wording. */
  text: string;
  /** Every date the text names, as YYYY-MM-DD, in order. */
  dates: string[];
  /** Aid is awarded first come, first served: file as soon as possible. */
  asap: boolean;
  /** The state has no deadline of its own; the colleges set it. */
  office: boolean;
  links: { href: string; text: string }[];
}

export interface AidPathData {
  /** "2027-28". */
  cycle: string;
  /** The fall the cycle starts in: 2027. */
  startYear: number;
  fetched: string;
  federalDeadline: string;
  sources: { css: string; fafsa: string };
  css: Map<string, CssRule>;
  states: Record<string, StateProgram[]>;
}

export const schoolKey = (name: string, state: string) => `${name}|${state}`;

let pending: Promise<AidPathData> | null = null;

export function loadAidPath(): Promise<AidPathData> {
  if (!pending) {
    pending = fetch("/data/explore/aid-path.json")
      .then((res) => {
        if (!res.ok) throw new Error(`aid-path.json: ${res.status}`);
        return res.json() as Promise<AidPathFile>;
      })
      .then((f) => ({
        cycle: f.cycle,
        startYear: Number(f.cycle.slice(0, 4)),
        fetched: f.fetched,
        federalDeadline: f.federalDeadline,
        sources: f.sources,
        css: new Map(
          f.css.map((r) => [
            schoolKey(r.n, r.s),
            { domestic: r.d === 1, international: r.i === 1, noncustodial: r.p === 1, idoc: r.x === 1 },
          ]),
        ),
        states: Object.fromEntries(
          Object.entries(f.states).map(([st, items]) => [
            st,
            items.map((i) => ({
              title: i.t,
              text: i.b,
              dates: i.d,
              asap: i.a === 1,
              office: i.o === 1,
              links: i.l ?? [],
            })),
          ]),
        ),
      }))
      .catch((err) => {
        // A failed load is not cached, so Try again really tries again.
        pending = null;
        throw err;
      });
  }
  return pending;
}

export function cssRuleFor(data: AidPathData, school: Pick<School, "name" | "state">): CssRule | null {
  return data.css.get(schoolKey(school.name, school.state)) ?? null;
}

/** Postal code -> name, for the states, D.C. and the territories in the federal data. */
export const STATE_NAMES: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  PR: "Puerto Rico", GU: "Guam", VI: "U.S. Virgin Islands", AS: "American Samoa", MP: "Northern Mariana Islands",
  FM: "Micronesia", MH: "Marshall Islands", PW: "Palau",
};

export const stateName = (code: string) => STATE_NAMES[code] ?? code;

/* ------------------------------------------------------------ the student */

export type Residency = "us" | "intl";

/**
 * U.S. citizens and eligible noncitizens file the FAFSA, wherever they live;
 * everyone else applies as an international student. The profile only knows
 * the country the student lives in, so that is the starting guess, and the
 * page lets them change it.
 */
export function defaultResidency(country: string | null | undefined): Residency {
  return country && canonicalCountry(country) === "United States" ? "us" : "intl";
}

/** The fall the student starts college, from the profile's application year. */
export function enteringYear(applicationYear: string | null | undefined): number | null {
  const m = String(applicationYear ?? "").match(/\b(20\d\d)\b/);
  return m ? Number(m[1]) : null;
}

/**
 * The aid year a student applies for. A student starting in a later fall
 * applies in a later cycle, whose dates are not out yet; anyone else, including
 * a student already in college, who files again every year, uses the cycle the
 * data is for.
 */
export function cycleFor(data: AidPathData, entering: number | null): { cycle: string; start: number; future: boolean } {
  if (entering !== null && entering > data.startYear) {
    return { cycle: `${entering}-${String((entering + 1) % 100).padStart(2, "0")}`, start: entering, future: true };
  }
  return { cycle: data.cycle, start: data.startYear, future: false };
}

/** "2027-28" -> "2027–28", for reading. */
export const cycleLabel = (cycle: string) => cycle.replace("-", "–");

/* --------------------------------------------------------- the list match */

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bst\.?\b/g, "saint")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\bthe\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function registrable(url: string): string {
  const host = url
    .replace(/^[a-z]+:\/\//i, "")
    .split(/[/?#]/)[0]
    .toLowerCase();
  return host
    .replace(/^www\d?\./, "")
    .split(".")
    .filter(Boolean)
    .slice(-2)
    .join(".");
}

export interface ListMatch {
  /** Names on the student's list, matched to a U.S. college in the federal data. */
  schools: { target: string; school: School }[];
  /** Names on the list that are colleges outside the U.S. */
  abroad: string[];
  /** Names the federal data has no row for (two-year colleges, new names). */
  unknown: string[];
}

/**
 * The student's list, as rows of the federal data.
 *
 * The list holds names from Pathforge's own college picker, and the federal
 * data spells them its own way ("University of Michigan" is "University of
 * Michigan-Ann Arbor"), so the join is by web domain first: the picker knows
 * each college's website and the federal data knows each college's domain.
 * Where several federal rows share a domain (a university and its branch
 * campuses), the one whose name is the list's name, or its main campus, wins.
 */
export function matchList(targets: string[], rows: School[]): ListMatch {
  const byDomain = new Map<string, School[]>();
  const byName = new Map<string, School[]>();
  for (const s of rows) {
    if (s.domain) byDomain.set(s.domain, [...(byDomain.get(s.domain) ?? []), s]);
    const n = norm(s.name);
    byName.set(n, [...(byName.get(n) ?? []), s]);
  }

  const out: ListMatch = { schools: [], abroad: [], unknown: [] };
  const used = new Set<string>();
  for (const raw of targets) {
    const target = raw.trim();
    if (!target) continue;
    const college = findCollegeByName(target);
    if (college && canonicalCountry(college.country) !== "United States") {
      out.abroad.push(target);
      continue;
    }
    const want = norm(college?.name ?? target);
    let hit: School | undefined;
    const domain = college?.website ? registrable(college.website) : "";
    const sameDomain = domain ? byDomain.get(domain) ?? [] : [];
    if (sameDomain.length === 1) {
      hit = sameDomain[0];
    } else if (sameDomain.length > 1) {
      hit =
        sameDomain.find((s) => norm(s.name) === want) ??
        sameDomain.find((s) => /main campus|campus immersion/i.test(s.name)) ??
        sameDomain.find((s) => norm(s.name).startsWith(want)) ??
        [...sameDomain].sort((a, b) => (b.undergrads ?? 0) - (a.undergrads ?? 0))[0];
    }
    if (!hit) {
      const named = byName.get(want) ?? [];
      if (named.length === 1) hit = named[0];
    }
    if (!hit) {
      out.unknown.push(target);
      continue;
    }
    if (used.has(hit.id)) continue;
    used.add(hit.id);
    out.schools.push({ target, school: hit });
  }
  return out;
}

/* ------------------------------------------------------- planner linkage */

/** The planner task that carries one form. Only the fields the path reads. */
export interface PathTask {
  id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  status: "todo" | "in_progress" | "done";
  created_at?: string;
}

export const refFafsa = (cycle: string) => `aid/${cycle}/fafsa`;
export const refCss = (cycle: string) => `aid/${cycle}/css`;
export const refSchool = (cycle: string, schoolId: string) => `aid/${cycle}/school/${schoolId}`;

const MARK = "Aid Path · ";
// Multiline: the reference is its own line, and a student who adds notes
// after it in the planner must not cut the task off from the path.
const REF_RE = /^Aid Path · (aid\/\d{4}-\d{2}\/[a-z0-9-]+(?:\/[a-z0-9-]+)?)[ \t]*$/m;

/** The description a path task is written with: what it is, then the reference. */
export function describe(lines: string[], ref: string): string {
  return [...lines.filter(Boolean), `${MARK}${ref}`].join("\n\n");
}

/** The reference a task carries, or null for any other task. */
export function refOf(description: string | null | undefined): string | null {
  return description?.match(REF_RE)?.[1] ?? null;
}

/**
 * Every path task, by reference. A reference that somehow has two tasks (two
 * tabs adding the same form at once) resolves to the oldest, so the answer is
 * stable however the rows come back.
 */
export function tasksByRef<T extends PathTask>(tasks: T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const t of tasks) {
    const ref = refOf(t.description);
    if (!ref) continue;
    const had = out.get(ref);
    if (!had || (t.created_at ?? "") < (had.created_at ?? "")) out.set(ref, t);
  }
  return out;
}

/** The schools a cycle's tasks name, by federal row id. */
export function schoolIdsIn(byRef: Map<string, PathTask>, cycle: string): string[] {
  const prefix = `aid/${cycle}/school/`;
  return [...byRef.keys()].filter((r) => r.startsWith(prefix)).map((r) => r.slice(prefix.length));
}

/* ------------------------------------------------------------------ dates */

/** A day as the instant the planner stores: 11:59 pm local, the end of that day. */
export function dueInstant(key: string): string {
  const d = parseDateKey(key);
  d.setHours(23, 59, 0, 0);
  return d.toISOString();
}

/** The local day a task is due, as YYYY-MM-DD. */
export function dueKey(t: Pick<PathTask, "due_at"> | null | undefined): string | null {
  return t?.due_at ? dateKey(new Date(t.due_at)) : null;
}

const LONG = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric" });
const SHORT = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const SHORT_YEAR = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export const longDate = (key: string) => LONG.format(parseDateKey(key));

/** "Jan 15", or "Jan 15, 2028" when it is not this year. */
export function shortDate(key: string, now: Date = new Date()): string {
  const d = parseDateKey(key);
  return (d.getFullYear() === now.getFullYear() ? SHORT : SHORT_YEAR).format(d);
}

/** Whole days from today to a date key; negative when it has passed. */
export function daysUntil(key: string, now: Date = new Date()): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((parseDateKey(key).getTime() - today.getTime()) / 86_400_000);
}

/* ------------------------------------------------------- the state's date */

export interface StateDate {
  date: string;
  /** The program the date belongs to, or null for the state's single date. */
  program: string | null;
}

/**
 * The earliest date the state names for a first-year student: filing by it
 * keeps every state program open. Programs only for students renewing an
 * award ("2026-27 Tuition Aid Grant Recipients") do not count, and nor do
 * dates already past.
 */
export function earliestStateDate(programs: StateProgram[], now: Date = new Date()): StateDate | null {
  let best: StateDate | null = null;
  for (const p of programs) {
    if (p.title && /recipients/i.test(p.title)) continue;
    for (const d of p.dates) {
      if (daysUntil(d, now) < 0) continue;
      if (!best || d < best.date) best = { date: d, program: p.title };
    }
  }
  return best;
}

/** The state awards aid first come, first served. */
export const stateIsAsap = (programs: StateProgram[]) => programs.some((p) => p.asap);

/* ------------------------------------------------------------- the path */

export interface Deadline {
  date: string;
  /** Why this date: "Cal Grant", "Yale University's aid deadline", "the federal deadline". */
  because: string;
  /**
   * Only the federal deadline is known. It is the last day the form is
   * accepted, not the day to aim for: states and colleges set earlier ones.
   */
  last?: boolean;
}

export interface SchoolStep {
  kind: "school";
  ref: string;
  school: School;
  rule: CssRule | null;
  /** On the student's college list, as opposed to added on this page. */
  listed: boolean;
  /** This college needs the CSS Profile from this student. */
  needsCss: boolean;
  task: PathTask | null;
}

export interface FormStep {
  kind: "fafsa" | "css";
  ref: string;
  /** The date to file by, earliest first, or null when none is known yet. */
  due: Deadline | null;
  /** For the CSS Profile: the colleges that ask for it. */
  schools: School[];
  task: PathTask | null;
}

export interface Path {
  cycle: string;
  future: boolean;
  residency: Residency;
  forms: FormStep[];
  schools: SchoolStep[];
  /** Every step the student ticks: the forms, then each college. */
  done: number;
  total: number;
  /** The earliest open step with a date, for the dashboard. */
  next: { label: string; date: string } | null;
}

export interface PathInput {
  data: AidPathData;
  cycle: string;
  future: boolean;
  residency: Residency;
  state: string | null;
  /** The list's colleges, then any added on the page, without repeats. */
  schools: { school: School; listed: boolean }[];
  byRef: Map<string, PathTask>;
  now?: Date;
}

const earliest = (xs: (Deadline | null)[]): Deadline | null =>
  xs.reduce<Deadline | null>((best, d) => (d && (!best || d.date < best.date) ? d : best), null);

export function buildPath(input: PathInput): Path {
  const { data, cycle, future, residency, state, byRef } = input;
  const now = input.now ?? new Date();
  const us = residency === "us";

  const schools: SchoolStep[] = input.schools.map(({ school, listed }) => {
    const rule = cssRuleFor(data, school);
    const ref = refSchool(cycle, school.id);
    return {
      kind: "school",
      ref,
      school,
      rule,
      listed,
      needsCss: !!rule && (us ? rule.domestic : rule.international),
      task: byRef.get(ref) ?? null,
    };
  });

  // A college's own deadline counts once the student has put it on its task.
  const schoolDates = schools.map((s): Deadline | null => {
    const key = dueKey(s.task);
    return key && daysUntil(key, now) >= 0 ? { date: key, because: `${s.school.name}'s aid deadline` } : null;
  });

  const forms: FormStep[] = [];
  if (us) {
    const programs = (state && data.states[state]) || [];
    const st = !future ? earliestStateDate(programs, now) : null;
    const fed = !future && daysUntil(data.federalDeadline, now) >= 0 ? data.federalDeadline : null;
    const stateDate: Deadline | null =
      st && state
        ? { date: st.date, because: st.program ? `${st.program}, ${stateName(state)}` : `the ${stateName(state)} deadline` }
        : null;
    const ref = refFafsa(cycle);
    forms.push({
      kind: "fafsa",
      ref,
      due:
        earliest([...schoolDates, stateDate]) ?? (fed ? { date: fed, because: "the federal deadline", last: true } : null),
      schools: schools.map((s) => s.school),
      task: byRef.get(ref) ?? null,
    });
  }
  const cssSchools = schools.filter((s) => s.needsCss);
  if (cssSchools.length) {
    const ref = refCss(cycle);
    forms.push({
      kind: "css",
      ref,
      due: earliest(schools.map((s, i) => (s.needsCss ? schoolDates[i] : null))),
      schools: cssSchools.map((s) => s.school),
      task: byRef.get(ref) ?? null,
    });
  }

  const steps = [...forms.map((f) => f.task), ...schools.map((s) => s.task)];
  const done = steps.filter((t) => t?.status === "done").length;

  const open: { label: string; date: string }[] = [];
  for (const f of forms) {
    if (f.task?.status === "done") continue;
    const date = dueKey(f.task) ?? f.due?.date ?? null;
    if (date) open.push({ label: f.kind === "fafsa" ? "FAFSA" : "CSS Profile", date });
  }
  for (const s of schools) {
    const date = dueKey(s.task);
    if (date && s.task?.status !== "done") open.push({ label: s.school.name, date });
  }
  open.sort((a, b) => a.date.localeCompare(b.date));

  return { cycle, future, residency, forms, schools, done, total: steps.length, next: open[0] ?? null };
}

/* -------------------------------------------------------- task contents */

export function fafsaTitle(cycle: string) {
  return `Submit the ${cycleLabel(cycle)} FAFSA`;
}

export function cssTitle(cycle: string) {
  return `Submit the ${cycleLabel(cycle)} CSS Profile`;
}

export function schoolTitle(school: Pick<School, "name">) {
  return `Financial aid forms for ${school.name}`;
}

/* --------------------------------------------------- the dashboard line */

export interface PathSummary {
  cycle: string;
  done: number;
  /** Path tasks in the planner for the cycle. */
  planned: number;
  /** Open path tasks whose date has passed. */
  late: number;
  next: { label: string; date: string } | null;
}

/**
 * What the dashboard's Financial aid card says about the student's path, from
 * their planner alone, so the card never loads the federal data to say it.
 * It counts what is in the planner; the page counts every step.
 */
export function summarizeTasks(tasks: PathTask[], now: Date = new Date()): PathSummary | null {
  const byRef = tasksByRef(tasks);
  const cycles = [...new Set([...byRef.keys()].map((r) => r.split("/")[1]))].sort();
  const cycle = cycles[cycles.length - 1];
  if (!cycle) return null;
  let done = 0;
  let planned = 0;
  let late = 0;
  const open: { label: string; date: string }[] = [];
  for (const [ref, t] of byRef) {
    if (ref.split("/")[1] !== cycle) continue;
    planned++;
    if (t.status === "done") {
      done++;
      continue;
    }
    const date = dueKey(t);
    if (!date) continue;
    if (daysUntil(date, now) < 0) {
      late++;
      continue;
    }
    const kind = ref.split("/")[2];
    const label = kind === "fafsa" ? "FAFSA" : kind === "css" ? "CSS Profile" : t.title.replace(/^Financial aid forms for /, "");
    open.push({ label, date });
  }
  open.sort((a, b) => a.date.localeCompare(b.date));
  return { cycle, done, planned, late, next: open[0] ?? null };
}
