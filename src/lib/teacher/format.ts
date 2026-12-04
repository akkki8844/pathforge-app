/**
 * How the counsellor workspace prints a student's name, grade and score.
 *
 * Each of these used to be inlined per card, and they drifted: one card said
 * "not scored yet" where another said "0/100" for the same student, and every
 * card printed "Grade 10th Grade" because onboarding stores the whole label.
 */

type Named = { full_name: string | null; email: string | null };

/**
 * Title-cases a name only when it was typed entirely in lowercase, so
 * "avyaay vivek rathi" reads properly while "McDonald" or "de la Cruz" typed
 * with intent are left alone.
 */
export function tidyName(name: string): string {
  const t = name.trim().replace(/\s+/g, " ");
  if (t !== t.toLowerCase()) return t;
  return t.replace(/(^|[\s'-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** The name to show for a student; the email only when there is no name. */
export function studentName(s: Named): string {
  if (s.full_name?.trim()) return tidyName(s.full_name);
  return s.email || "Student";
}

/** "10th Grade" stays as is; a bare "10" becomes "Grade 10". */
export function gradeLabel(grade: string | null | undefined): string {
  const g = grade?.trim();
  if (!g) return "Grade not set";
  return /grade|year|class|form/i.test(g) ? g : `Grade ${g}`;
}

/** 0 means the journey has not been started, not a score of zero. */
export function scoreLabel(score: number | null | undefined): string {
  return score && score > 0 ? `${score}/100` : "not scored yet";
}
