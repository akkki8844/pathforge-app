import type { RosterStudent } from "@/hooks/useTeacherRoster";
import { resolveCollegeDomain } from "@/components/CollegeLogo";
import { studentName } from "@/lib/teacher/format";

/**
 * The cohort's target universities, counted.
 *
 * Lives here rather than next to the card that draws it so the roster and the
 * aggregate read one implementation of "what is this student aiming at" — two
 * would eventually disagree, and the disagreement would be invisible.
 */

export interface TargetTally {
  name: string;
  count: number;
  students: Array<{ id: string; name: string }>;
}

/**
 * Counts every university named across the roster's target lists, most-named
 * first. Keyed by the university's web domain where one resolves, so "MIT" and
 * "Massachusetts Institute of Technology" are one school; otherwise by the
 * lowercased name. The longest spelling seen is shown, since free-text entries
 * abbreviate and the full name is the clearer label.
 */
export function tallyTargets(students: RosterStudent[]): TargetTally[] {
  const byKey = new Map<string, TargetTally>();
  for (const s of students) {
    for (const raw of s.target_universities ?? []) {
      const name = (raw ?? "").trim();
      if (!name) continue;
      const key = resolveCollegeDomain(name) ?? name.toLowerCase();
      const entry = byKey.get(key);
      if (entry) {
        // One student listing both spellings still counts once.
        if (entry.students.some((x) => x.id === s.user_id)) continue;
        entry.count += 1;
        if (name.length > entry.name.length) entry.name = name;
        entry.students.push({ id: s.user_id, name: studentName(s) });
      } else {
        byKey.set(key, {
          name,
          count: 1,
          students: [{ id: s.user_id, name: studentName(s) }],
        });
      }
    }
  }
  return [...byKey.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
}
