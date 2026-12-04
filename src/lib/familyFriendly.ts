/**
 * A last line of defence that keeps the advisor's words family friendly.
 *
 * The system prompt already tells the model never to swear, and it does not.
 * This runs on what is put on screen anyway, so a reply that quotes a
 * student's own language, or a model that slips, still never shows a
 * profanity to a student. It masks whole words only, from a short list of
 * unambiguous ones, so "class", "assess", "Scunthorpe" and "Dickens" pass
 * untouched.
 *
 * Only the advisor's words go through it: the student's own message is shown
 * as they wrote it.
 */

const STEMS = [
  "fuck",
  "fucks",
  "fucked",
  "fucker",
  "fuckers",
  "fucking",
  "fuckin",
  "motherfucker",
  "motherfuckers",
  "motherfucking",
  "shit",
  "shits",
  "shitty",
  "shitting",
  "bullshit",
  "horseshit",
  "bitch",
  "bitches",
  "bitchy",
  "asshole",
  "assholes",
  "arsehole",
  "arseholes",
  "bastard",
  "bastards",
  "cunt",
  "cunts",
  "dickhead",
  "dickheads",
  "goddamn",
  "goddamned",
  "damn",
  "damned",
  "dammit",
  "crap",
  "crappy",
  "piss",
  "pissed",
  "pissing",
  "wtf",
  "stfu",
  "lmfao",
  "slut",
  "sluts",
  "whore",
  "whores",
  "wanker",
  "wankers",
  "bollocks",
  "twat",
  "twats",
];

// A word counts only when no letter touches it on either side, so "shit's"
// is caught and "Dickens" or "scrappy" is not. The leading edge is captured
// rather than looked behind: Safari before 16.4 cannot parse a lookbehind,
// and a regex that fails to parse takes the whole page down with it.
const PATTERN = new RegExp(`(^|[^A-Za-z])(${STEMS.join("|")})(?![A-Za-z])`, "gi");

/** The text with any profanity masked. Returns the same string when clean. */
export function familyFriendly(text: string): string {
  if (!text) return text;
  // A neutral mask the same length as the word, so tables keep their shape.
  return text.replace(PATTERN, (_m, edge: string, word: string) => edge + "\u2022".repeat(word.length));
}
