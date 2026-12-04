import type { OutcomesProfile } from "@/hooks/useOutcomesData";
import {
  durationFrom,
  ordinalOf,
  str,
  type LoggedEntry,
  type RecordKind,
} from "@/lib/outcomesRecord";

/**
 * Outcomes, read as a record.
 *
 * `outcomesRecord` turns the stored lists into one dated list of entries. This
 * file arranges that list for the page: the sections entries are filed under,
 * the facts line under the student's name, and the spans the timeline draws.
 * Nothing here writes, and nothing here judges the record or says what to add.
 */

// --- Sections ---------------------------------------------------------------

export type SectionId =
  | "experience"
  | "projects"
  | "honors"
  | "volunteering"
  | "research"
  | "certifications"
  | "portfolio";

export interface ProfileSection {
  id: SectionId;
  title: string;
  /** The kinds filed here, in the order the add menu offers them. */
  kinds: RecordKind[];
  /** What the section holds, in one line. */
  blurb: string;
}

export const PROFILE_SECTIONS: ProfileSection[] = [
  {
    id: "experience",
    title: "Experience",
    kinds: ["work", "leadership", "activity"],
    blurb: "Jobs, internships, clubs, teams and the roles held in them.",
  },
  {
    id: "projects",
    title: "Projects",
    kinds: ["project"],
    blurb: "Things built, written or run on your own initiative.",
  },
  {
    id: "honors",
    title: "Honors & awards",
    kinds: ["award", "competition"],
    blurb: "Prizes, scholarships and competition results.",
  },
  {
    id: "volunteering",
    title: "Volunteering",
    kinds: ["service"],
    blurb: "Time given to a cause, with the hours.",
  },
  {
    id: "research",
    title: "Research & publications",
    kinds: ["research", "publication"],
    blurb: "Papers, posters and work published under your name.",
  },
  {
    id: "certifications",
    title: "Licenses & certifications",
    kinds: ["certification"],
    blurb: "Credentials an outside body examined you for.",
  },
  {
    id: "portfolio",
    title: "Portfolio",
    kinds: ["portfolio"],
    blurb: "Writing, design, music, film or software with an audience.",
  },
];

const SECTION_OF = new Map<RecordKind, SectionId>(
  PROFILE_SECTIONS.flatMap((s) => s.kinds.map((k) => [k, s.id] as const))
);

export function sectionOf(kind: RecordKind): ProfileSection {
  const id = SECTION_OF.get(kind) ?? "experience";
  return PROFILE_SECTIONS.find((s) => s.id === id) ?? PROFILE_SECTIONS[0];
}

/**
 * The entries one section shows: dated ones newest first, then the undated.
 *
 * The record files undated entries first (see `listEntries`); a section reads
 * like a CV instead, so they move below the dated run. The sort is stable, so
 * each group keeps the record's order.
 */
export function entriesIn(section: ProfileSection, entries: LoggedEntry[]): LoggedEntry[] {
  return entries
    .filter((e) => section.kinds.includes(e.spec.id))
    .sort((a, b) => Number(a.ordinal === null) - Number(b.ordinal === null));
}

// --- Dates, spoken briefly --------------------------------------------------

/** "1 year 3 months" as "1 yr 3 mos", the way a CV prints a tenure. */
function shorten(text: string): string {
  return text
    .replace(/\s*ongoing$/, "")
    .trim()
    .replace(/(\d+) years?/, (_, n) => `${n} yr${n === "1" ? "" : "s"}`)
    .replace(/(\d+) months?/, (_, n) => `${n} mo${n === "1" ? "" : "s"}`);
}

/** The tenure of one entry, from its own dates. Empty when it has none. */
export function shortDuration(entry: LoggedEntry): string {
  const { row } = entry;
  return shorten(durationFrom(str(row, "startDate"), str(row, "endDate"), row.ongoing === true) || "");
}

/** "YYYY-MM" from a month ordinal (see `ordinalOf`). */
function monthOf(ordinal: number): string {
  return `${Math.floor(ordinal / 12)}-${String((ordinal % 12) + 1).padStart(2, "0")}`;
}

// --- Groups -------------------------------------------------------------------

/**
 * What a section lists: single entries, and runs of roles held at the same
 * organisation, which read as one place with its roles beneath it (the way a
 * CV, or LinkedIn, shows two positions at one company).
 */
export type ProfileItem =
  | { type: "entry"; key: string; entry: LoggedEntry }
  | { type: "group"; key: string; organization: string; entries: LoggedEntry[]; span: string };

/** The whole stretch a group covers: first start to last end, or to now. */
function spanOf(list: LoggedEntry[]): string {
  const starts = list
    .map((e) => ordinalOf(str(e.row, "startDate")) ?? ordinalOf(str(e.row, "endDate")))
    .filter((n): n is number => n !== null);
  if (!starts.length) return "";
  const ongoing = list.some((e) => e.row.ongoing === true);
  const ends = list
    .map((e) => ordinalOf(str(e.row, "endDate")) ?? ordinalOf(str(e.row, "startDate")))
    .filter((n): n is number => n !== null);
  const from = Math.min(...starts);
  const to = ends.length ? Math.max(...ends) : from;
  return shorten(durationFrom(monthOf(from), monthOf(to), ongoing) || "");
}

/**
 * A section's entries as items, in the section's order. Two or more entries
 * naming the same organisation become one group, placed where its most recent
 * entry would have been.
 */
export function itemsOf(entries: LoggedEntry[]): ProfileItem[] {
  const orgKey = (e: LoggedEntry) => str(e.row, "organization").trim().toLowerCase();
  const byOrg = new Map<string, LoggedEntry[]>();
  for (const e of entries) {
    const key = orgKey(e);
    if (key) byOrg.set(key, [...(byOrg.get(key) ?? []), e]);
  }

  const placed = new Set<string>();
  const items: ProfileItem[] = [];
  for (const e of entries) {
    const key = orgKey(e);
    const list = key ? byOrg.get(key) ?? [] : [];
    if (list.length < 2) {
      items.push({ type: "entry", key: e.id, entry: e });
      continue;
    }
    if (placed.has(key)) continue;
    placed.add(key);
    items.push({
      type: "group",
      key: `org-${list[0].id}`,
      organization: str(list[0].row, "organization").trim(),
      entries: list,
      span: spanOf(list),
    });
  }
  return items;
}

// --- Headline ------------------------------------------------------------------

const CURRENT_KINDS: RecordKind[] = ["work", "leadership", "activity", "service"];

/**
 * What the student is doing now: entries still running, a role at an
 * organisation first, newest first, one per organisation.
 */
export function currentOf(entries: LoggedEntry[], max = 2): LoggedEntry[] {
  const seen = new Set<string>();
  const out: LoggedEntry[] = [];
  const running = entries.filter((e) => e.row.ongoing === true && CURRENT_KINDS.includes(e.spec.id));
  const ranked = [
    ...running.filter((e) => e.spec.id === "work"),
    ...running.filter((e) => e.spec.id === "leadership"),
    ...running.filter((e) => e.spec.id !== "work" && e.spec.id !== "leadership"),
  ];
  for (const e of ranked) {
    const key = str(e.row, "organization").trim().toLowerCase() || e.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
    if (out.length === max) break;
  }
  return out;
}

/** "President at Coding Club", from the first current role, or null. */
export function headlineOf(entries: LoggedEntry[]): string | null {
  const [now] = currentOf(entries, 1);
  if (!now) return null;
  const title = str(now.row, now.spec.titleKey).trim();
  const org = str(now.row, "organization").trim();
  if (!title) return null;
  return org ? `${title} at ${org}` : title;
}

// --- The facts line ---------------------------------------------------------

export const TIER_LABEL: Record<string, string> = {
  ivy: "Ivy / Top 10",
  "top-20": "Top 20",
  "top-50": "Top 50",
  state: "State flagships",
};

/** The tests the details dialog offers, "none" first. */
export const TESTS = [
  { value: "none", label: "None" },
  { value: "sat", label: "SAT" },
  { value: "act", label: "ACT" },
  { value: "psat", label: "PSAT" },
];

const TEST_LABEL: Record<string, string> = { sat: "SAT", act: "ACT", psat: "PSAT" };

/** Grade, target and test score, each as a short phrase, skipping what is unset. */
export function factsOf(profile: OutcomesProfile): string[] {
  const parts: string[] = [];
  if (profile.gradeLevel) parts.push(`Grade ${profile.gradeLevel}`);
  const tier = TIER_LABEL[profile.targetTier];
  if (tier) parts.push(`Aiming for ${tier}`);
  const test = TEST_LABEL[profile.testType];
  if (test && profile.testScore.trim()) parts.push(`${test} ${profile.testScore.trim()}`);
  return parts;
}

// --- Timeline ---------------------------------------------------------------

export interface Span {
  entry: LoggedEntry;
  /** Months since year 0, comparable with `ordinalOf`. Inclusive at both ends. */
  from: number;
  to: number;
  ongoing: boolean;
  /** Started before the first year the timeline shows. */
  clipped: boolean;
}

export interface Timeline {
  spans: Span[];
  startYear: number;
  endYear: number;
  /** Entries with no date at all, which the timeline cannot place. */
  undated: number;
  now: number;
}

/**
 * Every dated entry as a span of months, oldest start first.
 *
 * An entry runs from its start to its end, or to this month while it is still
 * going; one with only an end date is a single month. The axis covers at most
 * `maxYears` calendar years ending with this one (or next year, when something
 * is dated into it), and spans that began earlier are drawn from its left edge.
 */
export function timelineOf(entries: LoggedEntry[], maxYears = 6): Timeline | null {
  const today = new Date();
  const now = today.getFullYear() * 12 + today.getMonth();
  const raw: Omit<Span, "clipped">[] = [];
  let undated = 0;

  for (const entry of entries) {
    const start = ordinalOf(str(entry.row, "startDate"));
    const end = ordinalOf(str(entry.row, "endDate"));
    const from = start ?? end;
    if (from === null) {
      undated++;
      continue;
    }
    const ongoing = entry.row.ongoing === true;
    const to = ongoing ? Math.max(now, from) : Math.max(end ?? from, from);
    raw.push({ entry, from, to, ongoing });
  }
  if (!raw.length) return null;

  const thisYear = today.getFullYear();
  const latest = Math.max(...raw.map((s) => Math.floor(s.to / 12)));
  const endYear = Math.min(Math.max(thisYear, latest), thisYear + 1);
  const earliest = Math.min(...raw.map((s) => Math.floor(s.from / 12)));
  const startYear = Math.max(earliest, endYear - maxYears + 1);
  const first = startYear * 12;
  const last = endYear * 12 + 11;

  const spans = raw
    .filter((s) => s.to >= first && s.from <= last)
    .map((s) => ({
      ...s,
      from: Math.max(s.from, first),
      to: Math.min(s.to, last),
      clipped: s.from < first,
    }))
    .sort((a, b) => a.from - b.from || a.to - b.to);

  return { spans, startYear, endYear, undated, now };
}

/** Plural names for the "Show all" control under each section. */
export const SECTION_NOUN: Record<string, string> = {
  experience: "experiences",
  projects: "projects",
  honors: "honors & awards",
  volunteering: "volunteer roles",
  research: "research entries",
  certifications: "licenses & certifications",
  portfolio: "portfolio pieces",
};

// --- Dashboard figures ---------------------------------------------------------

/**
 * How the record maps onto the Common App, which lists up to 10 activities and
 * 5 honors. Awards and competition results are honors; credentials are left
 * out (they go in neither list); everything else is an activity.
 */
export const COMMON_APP = { activities: 10, honors: 5 } as const;

const HONOR_KINDS: RecordKind[] = ["award", "competition"];
const NEITHER_KINDS: RecordKind[] = ["certification"];

export function commonAppOf(entries: LoggedEntry[]): { activities: number; honors: number } {
  let activities = 0;
  let honors = 0;
  for (const e of entries) {
    if (HONOR_KINDS.includes(e.spec.id)) honors++;
    else if (!NEITHER_KINDS.includes(e.spec.id)) activities++;
  }
  return { activities, honors };
}

/** The highest level any honor reached, as its label, or null. */
const LEVEL_ORDER = ["school", "regional", "state", "national", "international"];
const LEVEL_NAME: Record<string, string> = {
  school: "School",
  regional: "Regional",
  state: "State",
  national: "National",
  international: "International",
};

export function topHonorLevel(entries: LoggedEntry[]): string | null {
  let best = -1;
  for (const e of entries) {
    if (!HONOR_KINDS.includes(e.spec.id)) continue;
    best = Math.max(best, LEVEL_ORDER.indexOf(str(e.row, "level")));
  }
  return best >= 0 ? LEVEL_NAME[LEVEL_ORDER[best]] : null;
}

// --- Most recent -----------------------------------------------------------------

/** When an entry last happened: this month while it runs, else its end or start. Undated is -1. */
function recency(entry: LoggedEntry, now: number): number {
  if (entry.row.ongoing === true) return now;
  return ordinalOf(str(entry.row, "endDate")) ?? ordinalOf(str(entry.row, "startDate")) ?? -1;
}

export function latestOf(entries: LoggedEntry[], max = 6): LoggedEntry[] {
  const today = new Date();
  const now = today.getFullYear() * 12 + today.getMonth();
  // A stable sort keeps the record's own order among entries of the same month.
  return [...entries].sort((a, b) => recency(b, now) - recency(a, now)).slice(0, max);
}
