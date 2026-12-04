import { formatMoney, type CommonAppEntry } from "@/lib/universityDetails";

/** Application rounds and fees from a college's Common App grid row, for the university page. */

export type RoundKey = "ed" | "ed2" | "ea" | "ea2" | "rea" | "rd";

const ROUNDS: { key: RoundKey; name: string; about: string }[] = [
  { key: "ed", name: "Early Decision", about: "Binding: if admitted, you enrol and withdraw your other applications." },
  { key: "ed2", name: "Early Decision II", about: "A second binding round, later than the first." },
  { key: "ea", name: "Early Action", about: "An early answer that does not bind you to enrol." },
  { key: "ea2", name: "Early Action II", about: "A second non-binding early round." },
  { key: "rea", name: "Restrictive Early Action", about: "Non-binding, but limits where else you may apply early." },
  { key: "rd", name: "Regular Decision", about: "The standard round, with decisions in the spring." },
];

/** The short names counsellors use for each round. */
export const ROUND_SHORT: Record<RoundKey, string> = { ed: "ED", ed2: "ED II", ea: "EA", ea2: "EA II", rea: "REA", rd: "RD" };

/** Whole days from today (the student's own calendar day) to an ISO date. */
export function daysUntil(iso: string): number {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((Date.parse(`${iso}T00:00:00Z`) - today) / 86400000);
}

export interface Round {
  key: RoundKey;
  name: string;
  about: string;
  /** ISO date, or null for rolling admission. */
  date: string | null;
}

/** The rounds a college runs, in the order a student meets them. */
export function roundsOf(ca: CommonAppEntry): Round[] {
  return ROUNDS.flatMap((r) => {
    const v = ca[r.key];
    if (!v) return [];
    if (v === "Rolling") return [{ ...r, name: r.key === "rd" ? "Rolling admission" : r.name, about: r.key === "rd" ? "Applications are read as they arrive, until the class is full." : r.about, date: null }];
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? [{ ...r, date: v }] : [];
  });
}

/** The next deadline still ahead, if any. */
export function nextDeadline(ca: CommonAppEntry): Round | null {
  const open = roundsOf(ca).filter((r) => r.date && daysUntil(r.date) >= 0);
  open.sort((a, b) => a.date!.localeCompare(b.date!));
  return open[0] ?? null;
}

export function feeLabel(fee: number | undefined): string | null {
  if (fee === undefined) return null;
  return fee === 0 ? "No fee" : formatMoney(fee);
}

