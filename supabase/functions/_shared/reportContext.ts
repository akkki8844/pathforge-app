/**
 * The two things every generated report was missing: what day it is, and a
 * style contract with teeth.
 *
 * WHY THIS EXISTS
 *
 * `college-requirements` called `new Date()` exactly once, to stamp
 * `updated_at` on the row it saved. `analyze-report-card` never called it at
 * all. Neither prompt ever told the model the date. A language model with no
 * date in its context answers from its training cutoff, so reports confidently
 * described the wrong admissions cycle and told students to prepare for
 * deadlines that had already passed. The requirements prompt even instructs
 * the model to be "CALENDAR-ANCHORED to the student's application year" —
 * anchored to a calendar it was never shown.
 *
 * That is not a prompt-quality problem, it is a missing input. Fixed here once
 * so every report function reads the same clock.
 *
 * On the style contract: the requirements prompt already said "no emojis" and
 * the reports still had them. A single clause buried in a numbered list is a
 * request. What follows is specific about what is banned and what to write
 * instead, because "no emojis" does not tell a model what a section heading
 * should look like once it cannot decorate one. It is still only a request —
 * `stripReportDecoration` on the render path is what actually guarantees it.
 */

export interface ReportClock {
  /** ISO date, e.g. "2026-09-15". */
  today: string;
  /** Long form for prose, e.g. "15 September 2026". */
  todayLong: string;
  currentYear: number;
  /**
   * The entry year of the admissions cycle that is live right now.
   *
   * Northern-hemisphere cycles open in the autumn for entry the following
   * year, so from July onward the live cycle is for entry in `year + 1`.
   * Before July, the live cycle is the one closing for entry this year.
   */
  entryYear: number;
  /** Rough anchors for the live cycle, as dates rather than "in the fall". */
  earlyDeadline: string;
  regularDeadline: string;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function reportClock(now: Date = new Date()): ReportClock {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  // July (index 6) is the hinge: by then the next cycle's applications are open.
  const entryYear = month >= 6 ? year + 1 : year;
  const pad = (n: number) => String(n).padStart(2, "0");

  return {
    today: `${year}-${pad(month + 1)}-${pad(now.getUTCDate())}`,
    todayLong: `${now.getUTCDate()} ${MONTHS[month]} ${year}`,
    currentYear: year,
    entryYear,
    earlyDeadline: `1 November ${entryYear - 1}`,
    regularDeadline: `1-15 January ${entryYear}`,
  };
}

/**
 * The block every report prompt must carry.
 *
 * Stated redundantly on purpose. A single "today is X" line gets averaged
 * against thousands of training examples that say otherwise; naming the year
 * explicitly and forbidding the specific failure mode does not.
 */
export function timeContextBlock(clock: ReportClock = reportClock()): string {
  return `═══ CURRENT DATE — AUTHORITATIVE, OVERRIDES YOUR TRAINING DATA ═══
Today's date is ${clock.todayLong} (${clock.today}). The current year is ${clock.currentYear}.

Your training data ends before today. You do NOT know what year it is from memory,
and any year you are inclined to assume is wrong. Use ONLY the date above.

- The admissions cycle that is live right now is for entry in autumn ${clock.entryYear}.
- Early deadlines for that cycle fall around ${clock.earlyDeadline}.
- Regular deadlines fall around ${clock.regularDeadline}.
- NEVER write "currently ${clock.currentYear - 2}" or "as of ${clock.currentYear - 1}" or any
  year other than ${clock.currentYear} when describing the present.
- Every deadline, timeline and "next step" must be in the FUTURE relative to
  ${clock.today}. Advising a student to prepare for a date that has already
  passed is the single worst failure this report can have.
- If you are genuinely unsure whether a specific published figure has changed
  since your training data, say so plainly and label it as a figure to verify.
  Do not silently present a stale number as current.`;
}

/**
 * How a report is allowed to look.
 *
 * The bans are specific because a general instruction ("be professional")
 * leaves the model to guess, and its guess is the house style of the internet:
 * a checkmark before every strength, a warning triangle before every risk, a
 * rocket next to anything aspirational.
 */
export const REPORT_STYLE_CONTRACT = `═══ PRESENTATION CONTRACT — NON-NEGOTIABLE ═══
This report is read by students and parents who are paying for expert judgement.
It must read like a document from a professional advisory practice.

ABSOLUTELY FORBIDDEN — a single instance is a failed report:
- Emoji of any kind, anywhere, including inside JSON string values. No check
  marks, no crosses, no warning triangles, no rockets, no sparkles, no target
  discs, no fire, no light bulbs, no graduation caps, no coloured circles or
  squares, no arrows used as decoration.
- Decorative symbol prefixes on list items or headings: no "->", no ">>", no
  "*", no "•" typed into the text, no "[!]", no "(!)", no ASCII art, no boxes
  drawn from dashes or equals signs.
- Marketing voice: "unlock", "elevate", "supercharge", "game-changer",
  "journey", "dream school", "you've got this", "the sky is the limit".
- Filler openers: "It is important to note that", "In today's competitive
  landscape", "As you may know", "In conclusion", "Overall,".
- Hollow encouragement that carries no information: "Keep up the great work!",
  "You're on the right track!". Praise is only permitted when it names the
  specific evidence that earned it.

REQUIRED INSTEAD:
- Plain declarative sentences. The emphasis comes from what is said, not from
  a symbol placed in front of it.
- Every judgement cites its evidence: the grade, the score, the subject, the
  date, the activity. A claim a student cannot trace back to their own dossier
  is not a claim, it is a guess.
- Numbers wherever a number exists. "Your maths mark fell from 88 to 79 across
  two terms" beats "your maths has slipped somewhat".
- Name the thing. Not "a relevant competition" but the competition. Not "a
  strong extracurricular" but which one and why it reads as strong.
- Where you are uncertain, write the uncertainty into the sentence rather than
  hedging the whole paragraph into meaninglessness.`;
