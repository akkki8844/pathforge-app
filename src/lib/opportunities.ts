/**
 * Matching curated opportunities to students.
 *
 * Kept free of `@/` imports so `node scripts/check-opportunities.ts` can run
 * it directly. Matching is a filter, not a model: a student's intended major
 * maps to fields, their grade to an age band, and an opportunity matches when
 * the fields overlap and the band can fall inside its age limits.
 */

export type OpportunityField =
  | "cs" | "math" | "physics" | "bio-med" | "chem" | "econ-business" | "humanities"
  | "writing" | "debate-mun" | "arts-design" | "music" | "film" | "environment"
  | "social-impact" | "engineering-robotics" | "law-policy";

export interface Opportunity {
  id: string;
  name: string;
  organizer: string;
  url: string;
  fields: OpportunityField[];
  type: string;
  prestige: "flagship" | "strong" | "niche";
  min_age: number | null;
  max_age: number | null;
  countries: string[];
  cost: string | null;
  format: string | null;
  deadline: string;
  deadline_label: string;
  event_date: string | null;
  summary: string;
  last_verified_at: string;
}

export const FIELD_LABEL: Record<OpportunityField, string> = {
  cs: "Computer science",
  math: "Maths",
  physics: "Physics",
  "bio-med": "Biology & medicine",
  chem: "Chemistry",
  "econ-business": "Economics & business",
  humanities: "Humanities",
  writing: "Writing",
  "debate-mun": "Debate & MUN",
  "arts-design": "Art & design",
  music: "Music",
  film: "Film & media",
  environment: "Environment",
  "social-impact": "Social impact",
  "engineering-robotics": "Engineering",
  "law-policy": "Law & policy",
};

/** First match wins per pattern; a major can map to several fields. */
const MAJOR_FIELDS: Array<[RegExp, OpportunityField[]]> = [
  [/comput|software|data|\bai\b|artificial|informat|cyber/i, ["cs", "math"]],
  [/math|statist|actuar/i, ["math"]],
  [/physic|astro/i, ["physics", "math"]],
  [/bio|medic|pre-?med|health|neuro|pharm|nurs|dental|veterin/i, ["bio-med", "chem"]],
  [/chem/i, ["chem"]],
  [/econ|business|financ|commerce|account|manage|marketing|entrepre/i, ["econ-business"]],
  [/histor|philosoph|literat|english|classics|humanit|languag|religio/i, ["humanities", "writing"]],
  [/journal|writing|communicat/i, ["writing", "humanities"]],
  [/polit|law|legal|international relations|public policy|government/i, ["law-policy", "debate-mun"]],
  [/\bart\b|arts|design|architect|fashion/i, ["arts-design"]],
  [/music/i, ["music"]],
  [/film|media|cinema|animation/i, ["film", "arts-design"]],
  [/environ|sustainab|climate|earth|ecolog|geograph/i, ["environment"]],
  [/engineer|robot|mechan|electr|aerospace|civil/i, ["engineering-robotics", "physics"]],
  [/psychol|sociol|social|anthropol|education/i, ["social-impact", "humanities"]],
];

export function fieldsForMajor(major: string | null | undefined): OpportunityField[] {
  if (!major) return [];
  const out = new Set<OpportunityField>();
  for (const [re, fields] of MAJOR_FIELDS) if (re.test(major)) fields.forEach((f) => out.add(f));
  return [...out];
}

/** "10th Grade", "Grade 10", "10", "Year 11" → the first number, or null. */
export function gradeNumber(grade: string | null | undefined): number | null {
  const m = grade?.match(/\d{1,2}/);
  return m ? Number(m[0]) : null;
}

/**
 * Whether a student in this grade could be inside the age limits. A grade
 * spans roughly ages grade+4 to grade+6 across school systems, so only rule
 * out what cannot fit. Unknown grade: do not rule anything out.
 */
export function ageFits(o: Pick<Opportunity, "min_age" | "max_age">, grade: number | null): boolean {
  if (grade === null) return true;
  const lo = grade + 4, hi = grade + 6;
  if (o.min_age !== null && hi < o.min_age) return false;
  if (o.max_age !== null && lo > o.max_age) return false;
  return true;
}

export interface MatchableStudent {
  intended_major: string | null;
  grade: string | null;
}

export function matchesStudent(o: Pick<Opportunity, "fields" | "min_age" | "max_age">, s: MatchableStudent): boolean {
  const fields = fieldsForMajor(s.intended_major);
  return ageFits(o, gradeNumber(s.grade)) && o.fields.some((f) => fields.includes(f));
}

/** "closes today", "1 day left", "12 days left". */
export function daysLeftLabel(days: number): string {
  if (days <= 0) return "closes today";
  return `${days} day${days === 1 ? "" : "s"} left`;
}

/** Whole days from today (local) to an ISO date; negative once past. */
export function daysUntil(iso: string, today = new Date()): number {
  const [y, m, d] = iso.split("-").map(Number);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((new Date(y, m - 1, d).getTime() - start.getTime()) / 86_400_000);
}

/** Open, and verified within the last 60 days: the only rows a digest may offer. */
export function isOfferable(o: Pick<Opportunity, "deadline" | "last_verified_at">, today = new Date()): boolean {
  return daysUntil(o.deadline, today) >= 0 && daysUntil(o.last_verified_at, today) >= -60;
}

/** The notification text for a digest: one line per opportunity, soonest first. */
export function digestMessage(items: Opportunity[], intro: string, today = new Date()): string {
  const lines = [...items]
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .map((o) => {
      const d = daysUntil(o.deadline, today);
      return `• ${o.name}: ${o.deadline_label.toLowerCase()} ${o.deadline} (${d} day${d === 1 ? "" : "s"}). ${o.url}`;
    });
  return [intro.trim(), ...lines, "Open Activities in Pathforge to see which ones match you."]
    .filter(Boolean)
    .join("\n");
}
