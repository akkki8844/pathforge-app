/**
 * A news summary as a student should read it.
 *
 * Some feeds put the headline, author, date and byline into the description
 * as separate HTML elements. Stripped without spaces they run together:
 * "The Time, Place and Manner of Censorship at PennSara BradyMon, 11/30/2026 -
 * 03:00 AM Byline(s) John K. Wilson It simply gives the administration...".
 * This drops everything up to and including that date stamp and byline, and a
 * repeated headline, and returns null when nothing readable is left.
 *
 * A copy of src/lib/newsSummary.ts (edge functions cannot import from src).
 * The feed fetcher runs it on new rows; the dashboard runs the other copy on
 * rows stored before this existed. Change both together.
 */

/** Words that start the sentence after a byline, never part of a name. */
const SENTENCE_START = new Set(
  "a an the it its this that these those there here in on at as for to of when what how why who where we i he she they you our my his her their just after before but and or so if one two last new more most some many students colleges college universities university".split(
    " ",
  ),
);

const NAME_TOKEN = /^(?:[A-Z][A-Za-z'\u2019-]+|[A-Z]\.)$/;

/** Remove the author names that follow "Byline(s)". */
function dropByline(text: string): string {
  const tokens = text.split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i].replace(/,$/, "");
    if (t.toLowerCase() === "and" && i > 0) {
      i += 1;
      continue;
    }
    if (!NAME_TOKEN.test(t) || SENTENCE_START.has(t.toLowerCase())) break;
    i += 1;
  }
  return tokens.slice(i).join(" ");
}

const STAMP =
  /^[\s\S]*?(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+\d{1,2}\/\d{1,2}\/\d{2,4}\s*-\s*\d{1,2}:\d{2}\s*(?:AM|PM)?\s*/i;

export function cleanNewsSummary(title: string, summary: string | null | undefined): string | null {
  if (!summary) return null;
  let s = summary.replace(/\s+/g, " ").trim();

  // "...Mon, 11/30/2026 - 03:00 AM" and everything before it.
  if (STAMP.test(s)) s = s.replace(STAMP, "");
  // "Byline(s) Name Name" (possibly several names).
  const by = s.match(/^Byline\(s\)\s*/i);
  if (by) s = dropByline(s.slice(by[0].length));

  // A summary that opens by repeating the headline.
  const t = title.replace(/\s+/g, " ").trim();
  if (t && s.toLowerCase().startsWith(t.toLowerCase())) s = s.slice(t.length).replace(/^[\s:.\-\u2013\u2014]+/, "");

  s = s.trim();
  if (s.length < 20) return null;
  return s;
}
