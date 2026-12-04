/**
 * How to apply to the well-known US universities that are not on Common App's
 * first-year requirements grid: MIT and the University of California run
 * their own applications, CUNY has its own, and Yale takes the Common App but
 * is not listed on the grid.
 *
 * Every line here is taken from the university's own admissions pages (linked
 * in `sources`), read on the `checked` date for the 2026-27 cycle (fall 2027
 * entry). Nothing is inferred: what a page does not say is left out. Dates
 * and fees change from cycle to cycle, so this list is checked again each
 * August when applications open.
 */

export interface OwnRound {
  key: string;
  name: string;
  about: string;
  /** ISO date of the deadline. */
  date: string;
}

export interface OwnNeed {
  label: string;
  detail?: string;
}

export interface OwnApplyRoute {
  /** The application students submit, in a sentence ("MIT's own application, in the MIT application portal"). */
  how: string;
  cycle: string;
  checked: string;
  rounds: OwnRound[];
  /** Fee for US applicants and for international applicants, in US dollars. */
  feeUs?: number;
  feeIntl?: number;
  feeNote?: string;
  send: OwnNeed[];
  testing: { label: string; about: string };
  english?: string;
  /** Minimum course and grade rules the university states. */
  requirements?: string[];
  notes?: string[];
  sources: { label: string; href: string }[];
}

const CHECKED = "2026-12-04";
const CYCLE = "2026-27";

const MIT: OwnApplyRoute = {
  how: "MIT does not use the Common App. Apply with MIT's own first-year application in the MIT application portal; only one application per entry year, in either Early Action or Regular Action.",
  cycle: CYCLE,
  checked: CHECKED,
  rounds: [
    { key: "ea", name: "Early Action", about: "Non-binding. Decisions in mid-December.", date: "2026-11-01" },
    { key: "ra", name: "Regular Action", about: "The standard round. Decisions in mid-March.", date: "2027-01-04" },
  ],
  feeUs: 75,
  feeIntl: 75,
  feeNote: "A fee waiver can be requested in the application.",
  send: [
    { label: "MIT first-year application", detail: "Biographical information, essays, activities and academics." },
    { label: "Two teacher recommendations", detail: "MIT suggests one from a math or science teacher and one from a humanities, social science or language teacher." },
    { label: "Secondary School Report with transcript", detail: "From each high school (and college) attended, requested from your counselor through the portal." },
  ],
  testing: {
    label: "Tests required",
    about: "SAT or ACT, taken before November 30 for Early Action or before December 31 for Regular Action.",
  },
  english: "English proficiency exams are strongly recommended for some non-native English speakers; Regular Action applicants take them before January 31.",
  notes: [
    "Optional creative portfolios (research, performing arts, visual arts, making) go through SlideRoom by the round's deadline.",
    "An interview with an MIT Educational Counselor is offered where one is available; if none is, the interview is waived without counting against you.",
    "Admitted and deferred students send the February Updates & Notes form with midyear grades in mid-February.",
    "Financial aid applications are due November 30 (Early Action) or February 15 (Regular Action).",
  ],
  sources: [{ label: "MIT Admissions: deadlines and requirements", href: "https://mitadmissions.org/apply/firstyear/deadlines-requirements/" }],
};

const YALE: OwnApplyRoute = {
  how: "Yale takes the Common App, the Coalition Application on SCOIR or the QuestBridge Application; submit one of them, once per cycle. Yale is not listed on Common App's requirements grid, so its own pages are the source here.",
  cycle: CYCLE,
  checked: CHECKED,
  rounds: [
    { key: "scea", name: "Single-Choice Early Action", about: "Non-binding, but you may not apply early to other colleges, with some exceptions. Decisions in mid-December.", date: "2026-11-01" },
    { key: "qb", name: "QuestBridge National College Match", about: "Binding: a match means withdrawing your other applications.", date: "2026-11-01" },
    { key: "rd", name: "Regular Decision", about: "The standard round, with decisions in the spring.", date: "2027-01-02" },
  ],
  feeNote: "Yale has no fee waiver of its own: use the waiver of the Common App or the Coalition Application if you qualify. The QuestBridge Application is always free, and US military veterans and service members get an automatic waiver.",
  send: [
    { label: "Two teacher recommendations", detail: "From teachers who taught you recently in core academic subjects (languages, math, sciences, social studies)." },
    { label: "Counselor recommendation", detail: "From your school's college counselor, or a school administrator if there is none." },
    { label: "School Report with official transcript" },
    { label: "Mid-Year Report", detail: "Senior grades from the first marking period, usually in January or February." },
  ],
  testing: {
    label: "Tests required",
    about: "SAT or ACT scores, self-reported in the application; superscores are accepted. AP or IB scores may be added but are not required.",
  },
  english: "Required of non-native English speakers who have not spent two or more years at an English-medium school, in addition to the SAT or ACT.",
  notes: ["Optional supplements: visual art, dance, music, film or STEM research."],
  sources: [
    { label: "Yale Admissions: requirements", href: "https://admissions.yale.edu/requirements" },
    { label: "Yale Admissions: deadlines", href: "https://admissions.yale.edu/application-deadlines" },
    { label: "Yale Admissions: standardized testing", href: "https://admissions.yale.edu/standardized-testing" },
  ],
};

const UC: OwnApplyRoute = {
  how: "The University of California does not use the Common App. One UC application covers all nine undergraduate campuses: choose the campuses you want, each with its own fee. UC advises applying to more than one. Submit one application per term.",
  cycle: CYCLE,
  checked: CHECKED,
  rounds: [
    { key: "uc", name: "Fall filing period", about: "The application opens August 1 and can be submitted from October 1. Decisions from March 1 to 31; some campuses answer earlier.", date: "2026-11-30" },
  ],
  feeUs: 80,
  feeIntl: 95,
  feeNote: "Per campus. A UC fee waiver covers four campuses for US citizens, permanent residents and AB540-eligible students who qualify on family income; College Board or NACAC waivers are accepted but cannot be combined with it. International students already at a US institution may pay $80.",
  send: [
    { label: "Academic history", detail: "Every course and grade from high school, entered exactly as on your transcripts." },
    { label: "Personal insight questions", detail: "Answer 4 of the 8 questions." },
    { label: "Activities and awards", detail: "Sorted into six categories, from awards to work experience." },
  ],
  testing: {
    label: "Test blind",
    about: "UC does not consider SAT or ACT scores for admission or scholarships. AP, IB, English proficiency and international exams are reported in the application.",
  },
  english: "For applicants schooled where English is not the language of instruction, by December of the final school year: IELTS 6.5, TOEFL iBT 80 (4.5 on the scale used from January 2026), Duolingo 115, or a qualifying AP or IB English score. Campuses may ask for more.",
  requirements: [
    "15 A-G courses with a C or better, 11 of them before the final year: 2 years history, 4 English, 3 math (4 recommended), 2 science (3 recommended), 2 of a language other than English (3 recommended), 1 visual and performing arts, 1 elective.",
    "GPA of at least 3.0 in those courses for California residents, 3.4 for nonresidents and international students.",
  ],
  notes: ["Admitted students accept their place (the Statement of Intent to Register) by May 1."],
  sources: [
    { label: "UC Admissions: dates and deadlines", href: "https://admission.universityofcalifornia.edu/how-to-apply/applying-as-a-first-year/dates-and-deadlines.html" },
    { label: "UC Admissions: filling out the application", href: "https://admission.universityofcalifornia.edu/how-to-apply/applying-as-a-first-year/filling-out-the-application.html" },
    { label: "UC Admissions: first-year requirements", href: "https://admission.universityofcalifornia.edu/admission-requirements/first-year-requirements/index.html" },
    { label: "UC Admissions: English proficiency", href: "https://admission.universityofcalifornia.edu/admission-requirements/international-applicants/english-language-proficiency-toefl-ielts.html" },
    { label: "UC Admissions: fees and waivers", href: "https://admission.universityofcalifornia.edu/counselors/preparing-freshman-students/index.html" },
  ],
};

const CUNY: OwnApplyRoute = {
  how: "CUNY has its own application, which lists your choice of CUNY colleges at once.",
  cycle: CYCLE,
  checked: CHECKED,
  rounds: [
    { key: "macaulay", name: "Macaulay Honors College", about: "Application and supporting documents, by 11:59 pm Eastern.", date: "2026-11-16" },
    { key: "intl", name: "International applicants", about: "Applicants needing a student visa or with credentials from outside the US. Supporting documents by December 15.", date: "2026-12-01" },
    { key: "prio", name: "Priority deadline, US-educated applicants", about: "Application and supporting documents. Decisions on a rolling basis from January to July.", date: "2027-02-01" },
  ],
  feeUs: 65,
  feeIntl: 65,
  feeNote: "Fee waivers are for New York State applicants: free during the Free Application Period for New York high school students, or on request through your counselor, plus hardship and veteran waivers.",
  send: [
    { label: "Supporting documents", detail: "Essays and recommendation letters are encouraged; check each program's own requirements." },
    { label: "Essay for Hunter and Queens", detail: "Hunter College and Queens College require an essay; Baruch College recommends one." },
  ],
  testing: { label: "See each college", about: "Testing and program requirements are set out by each CUNY college." },
  sources: [{ label: "CUNY: apply for undergraduate admission", href: "https://www.cuny.edu/admissions/undergraduate/apply/" }],
};

const BY_DOMAIN: Record<string, OwnApplyRoute> = {
  "mit.edu": MIT,
  "yale.edu": YALE,
  "berkeley.edu": UC,
  "ucla.edu": UC,
  "ucsd.edu": UC,
  "ucdavis.edu": UC,
  "ucsb.edu": UC,
  "uci.edu": UC,
  "ucr.edu": UC,
  "ucsc.edu": UC,
  "ucmerced.edu": UC,
  "cuny.edu": CUNY,
};

export function ownApplyRoute(domain: string | undefined): OwnApplyRoute | null {
  return (domain && BY_DOMAIN[domain]) || null;
}

/** The next deadline still ahead, if any. */
export function nextOwnDeadline(route: OwnApplyRoute, daysUntil: (iso: string) => number): OwnRound | null {
  const open = route.rounds.filter((r) => daysUntil(r.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  return open[0] ?? null;
}
