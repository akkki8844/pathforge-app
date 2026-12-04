/**
 * The deep facts behind a university's page: rankings, contacts and faculties
 * from Wikidata for schools everywhere, and for schools in the United States
 * the federal figures on admissions, cost, majors, students and outcomes.
 *
 * Built by scripts/build-university-details.mjs into 64 small shards in
 * public/data/university-details; a page fetches only the shard its school is
 * in. As with the atlas, nothing here is estimated: a figure the source does
 * not publish is absent, and the page leaves its slot out.
 */
import { useEffect, useState } from "react";
import type { University } from "@/lib/universityAtlas";

/** Must match SHARDS in scripts/build-university-details.mjs. */
const SHARDS = 64;

export type RankingKey = "qs" | "the" | "arwu" | "bcur";
/** [year, rank] pairs, oldest first. */
export type RankHistory = [number, number][];

/** [CIP title, graduates in the latest year, median earnings 4 years on, median federal debt, CIP family] */
export type Programme = [string, number, number | null, number | null, string];

/** How a part of the application is used, in IPEDS codes: 1 required, 5 considered, 3 not considered. */
export type FactorUse = 1 | 3 | 5 | null;

export interface UsDetails {
  unitId: string;
  netPriceCalculator?: string;
  locale?: number;
  carnegie?: number;
  religion?: number;
  hbcu?: boolean;
  womenOnly?: boolean;
  menOnly?: boolean;
  calendar?: number;
  admissions?: {
    applicants?: number;
    admitted?: number;
    enrolled?: number;
    applicantsMen?: number;
    applicantsWomen?: number;
    admittedMen?: number;
    admittedWomen?: number;
    satShare?: number;
    actShare?: number;
    /** [25th, median, 75th] percentile; the median can be missing. */
    satReading?: [number, number | null, number];
    satMath?: [number, number | null, number];
    act?: [number, number | null, number];
    /** Twelve entries, in the order of ADMISSION_FACTORS. */
    factors?: FactorUse[];
  };
  cost?: {
    tuitionInState?: number;
    tuitionOutOfState?: number;
    roomBoard?: number;
    roomBoardOnCampus?: boolean;
    books?: number;
    other?: number;
    total?: number;
    netPrice?: number;
    /** Five brackets, in the order of INCOME_BRACKETS. */
    netByIncome?: (number | null)[];
    pell?: number;
    federalLoan?: number;
    medianDebt?: number;
  };
  students?: {
    undergraduates?: number;
    graduates?: number;
    men?: number;
    women?: number;
    race?: Partial<Record<RaceKey, number>>;
    partTime?: number;
    firstGeneration?: number;
    ageAtEntry?: number;
  };
  academics?: {
    studentFaculty?: number;
    fullTimeFaculty?: number;
    /** [CIP family code, share of bachelor's degrees], largest first. */
    fields?: [string, number][];
    programmes?: Programme[];
  };
  outcomes?: {
    graduation?: number;
    retention?: number;
    earnings10?: number;
    earnings6?: number;
    aboveHighSchool?: number;
  };
  opportunities?: Partial<Record<"studyAbroad" | "rotc" | "research" | "apCredit" | "counseling" | "employment" | "placement" | "childcare", boolean>>;
  athletics?: {
    ncaa?: boolean;
    naia?: boolean;
    football?: string;
    basketball?: string;
    baseball?: string;
    track?: string;
  };
}

/**
 * One college's row in Common App's first-year requirements grid, as the grid
 * prints it. Dates are ISO; "Rolling" stands for rolling admission. A field
 * the grid leaves blank is absent.
 */
export interface CommonAppEntry {
  /** The name Common App lists the college under. */
  name: string;
  type?: string;
  ed?: string;
  ed2?: string;
  ea?: string;
  ea2?: string;
  rea?: string;
  rd?: string;
  feeUs?: number;
  feeIntl?: number;
  /** "Accepted", "U.S. only" or "Not Accepted". */
  feeWaiver?: string;
  essay?: boolean;
  coursesGrades?: boolean;
  /** "SR" (SlideRoom) or "COL" (the college's own system). */
  portfolio?: string;
  writing?: boolean;
  /** A always required, F flexible, I ignored, N never required, S sometimes required. */
  testPolicy?: string;
  testsUsed?: string;
  /** Codes joined by " or ": C Cambridge, D Duolingo, I IELTS, P PTE Academic, T TOEFL, N none; or "See website". */
  english?: string;
  te?: number;
  oe?: number;
  mr?: boolean;
  cr?: boolean;
  savesForms?: boolean;
  /** The admission cycle the grid is for, "2026-27". */
  cycle?: string;
  /** The date Common App last updated the grid, ISO. */
  updated?: string;
}

export const COMMON_APP_GRID_URL = "https://content.commonapp.org/Files/ReqGrid.pdf";

export interface UniversityDetails {
  ranks?: Partial<Record<RankingKey, RankHistory>>;
  endowment?: { amount: number; currency: string; year?: number };
  shortName?: string;
  mascot?: string;
  colors?: string[];
  parent?: string;
  religion?: string;
  head?: string;
  address?: string;
  phone?: string;
  email?: string;
  social?: Partial<Record<"x" | "instagram" | "facebook" | "youtube" | "linkedin", string>>;
  units?: string[];
  us?: UsDetails;
  commonApp?: CommonAppEntry;
  /** Australia: what international students pay a year for the university's bachelor's degrees, from CRICOS. */
  auFees?: AuFees;
}

export interface AuFees {
  /** Australian dollars a year: course tuition divided by its length in years. */
  median: number;
  /** The middle half of its bachelor's courses lies between these. */
  low: number;
  high: number;
  courses: number;
  /** The provider name or names on the register. */
  provider: string;
  /** The institution that now teaches the courses, when the university has merged into it. */
  successor?: string;
}

export const CRICOS_URL = "https://data.gov.au/data/dataset/cricos";

/* ------------------------------------------------------------------ loading */

function shardOf(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % SHARDS;
}

/** The key the build script files a school under: its Wikidata id, else its website. */
export function detailKey(uni: Pick<University, "qid" | "domain">): string | null {
  return uni.qid ?? (uni.domain ? `d:${uni.domain}` : null);
}

const shards = new Map<number, Promise<Record<string, UniversityDetails>>>();

function loadShard(n: number) {
  let p = shards.get(n);
  if (!p) {
    p = fetch(`/data/university-details/${String(n).padStart(2, "0")}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<Record<string, UniversityDetails>>;
      })
      .catch((err) => {
        shards.delete(n);
        throw err;
      });
    shards.set(n, p);
  }
  return p;
}

/** Starts the download early, for instance when a card is hovered. */
export function preloadDetails(uni: Pick<University, "qid" | "domain">) {
  const key = detailKey(uni);
  if (key) loadShard(shardOf(key)).catch(() => undefined);
}

export type DetailsState = { status: "loading" } | { status: "ready"; details: UniversityDetails | null };

export function useUniversityDetails(uni: University): DetailsState {
  const key = detailKey(uni);
  const [state, setState] = useState<DetailsState>(key ? { status: "loading" } : { status: "ready", details: null });
  useEffect(() => {
    if (!key) {
      setState({ status: "ready", details: null });
      return;
    }
    let live = true;
    setState({ status: "loading" });
    loadShard(shardOf(key)).then(
      (shard) => live && setState({ status: "ready", details: shard[key] ?? null }),
      // The page is complete without these; a failed shard only means the extra sections stay out.
      () => live && setState({ status: "ready", details: null }),
    );
    return () => {
      live = false;
    };
  }, [key]);
  return state;
}

/* ------------------------------------------------------------------- labels */

export const RANKINGS: Record<RankingKey, { name: string; short: string; site: string; exactTo: number }> = {
  qs: { name: "QS World University Rankings", short: "QS World", site: "https://www.topuniversities.com/world-university-rankings", exactTo: 500 },
  the: { name: "Times Higher Education World University Rankings", short: "THE World", site: "https://www.timeshighereducation.com/world-university-rankings", exactTo: 200 },
  arwu: { name: "Academic Ranking of World Universities (Shanghai)", short: "ARWU", site: "https://www.shanghairanking.com/rankings/arwu", exactTo: 100 },
  bcur: { name: "Best Chinese Universities Ranking", short: "BCUR (China)", site: "https://www.shanghairanking.com/rankings/bcur", exactTo: 100 },
};

/**
 * Below the top places the rankings publish bands ("501-510", "201-250") and
 * Wikidata records the band's first place. Shown as "501+" rather than as an
 * exact place the ranking never gave.
 */
export function formatRank(kind: RankingKey, rank: number): string {
  return rank > RANKINGS[kind].exactTo ? `${rank}+` : `#${rank}`;
}

/** IPEDS admission considerations ADMCON1 to ADMCON12, in order. */
export const ADMISSION_FACTORS = [
  "Secondary school GPA",
  "Secondary school rank",
  "Secondary school record",
  "College-preparatory programme",
  "Recommendations",
  "Demonstrated competencies",
  "Admission test scores (SAT, ACT)",
  "English proficiency test",
  "Other tests",
  "Work experience",
  "Personal statement or essay",
  "Legacy status",
] as const;

/** Test policy from how test scores are used (ADMCON7). */
export function testPolicy(use: FactorUse | undefined): string | null {
  if (use === 1) return "Test required";
  if (use === 5) return "Test optional";
  if (use === 3) return "Test blind";
  return null;
}

/** College Scorecard net price income brackets, NPT41 to NPT45. */
export const INCOME_BRACKETS = ["$0 to $30k", "$30k to $48k", "$48k to $75k", "$75k to $110k", "Over $110k"] as const;

export type RaceKey = "white" | "hispanic" | "asian" | "black" | "multiracial" | "international" | "nativeAmerican" | "pacificIslander" | "unknown";
export const RACE_LABELS: Record<RaceKey, string> = {
  white: "White",
  hispanic: "Hispanic or Latino",
  asian: "Asian",
  black: "Black",
  multiracial: "Two or more races",
  international: "International",
  nativeAmerican: "American Indian or Alaska Native",
  pacificIslander: "Native Hawaiian or Pacific Islander",
  unknown: "Not reported",
};

/** IPEDS locale codes: urban-centric locale of the campus. */
export const LOCALES: Record<number, string> = {
  11: "Large city",
  12: "Midsize city",
  13: "Small city",
  21: "Large suburb",
  22: "Midsize suburb",
  23: "Small suburb",
  31: "Town, near a city",
  32: "Town, distant",
  33: "Town, remote",
  41: "Rural, near a town",
  42: "Rural, distant",
  43: "Rural, remote",
};

/** Carnegie basic classification, four-year codes. */
export const CARNEGIE: Record<number, string> = {
  14: "Baccalaureate/Associate's: Associate's dominant",
  15: "Doctoral: Very high research activity (R1)",
  16: "Doctoral: High research activity (R2)",
  17: "Doctoral/Professional university",
  18: "Master's: Larger programmes",
  19: "Master's: Medium programmes",
  20: "Master's: Small programmes",
  21: "Baccalaureate: Arts and sciences focus",
  22: "Baccalaureate: Diverse fields",
  23: "Baccalaureate/Associate's: Mixed",
  24: "Special focus: Faith-related",
  25: "Special focus: Medical schools and centres",
  26: "Special focus: Other health professions",
  27: "Special focus: Research institution",
  28: "Special focus: Engineering and technology",
  29: "Special focus: Business and management",
  30: "Special focus: Arts, music and design",
  31: "Special focus: Law",
  32: "Special focus: Other",
  33: "Tribal college",
};

export const CALENDARS: Record<number, string> = {
  1: "Semesters",
  2: "Quarters",
  3: "Trimesters",
  4: "4-1-4 plan",
  5: "Other academic year",
  6: "Differs by programme",
  7: "Continuous",
};

/** IPEDS religious affiliation codes. */
export const RELIGIONS: Record<number, string> = {
  22: "American Evangelical Lutheran Church",
  24: "African Methodist Episcopal Zion Church",
  27: "Assemblies of God",
  28: "Brethren Church",
  30: "Roman Catholic",
  33: "Wisconsin Evangelical Lutheran Synod",
  34: "Christian and Missionary Alliance",
  35: "Christian Reformed Church",
  36: "Evangelical Congregational Church",
  37: "Evangelical Covenant Church of America",
  38: "Evangelical Free Church of America",
  39: "Evangelical Lutheran Church",
  40: "International United Pentecostal Church",
  41: "Free Will Baptist Church",
  42: "Interdenominational",
  43: "Mennonite Brethren Church",
  44: "Moravian Church",
  45: "North American Baptist",
  47: "Pentecostal Holiness Church",
  48: "Christian Churches and Churches of Christ",
  49: "Reformed Church in America",
  50: "Reformed Episcopal Church",
  51: "African Methodist Episcopal",
  52: "American Baptist",
  53: "American Lutheran",
  54: "Baptist",
  55: "Christian Methodist Episcopal",
  57: "Church of God",
  58: "Church of the Brethren",
  59: "Church of the Nazarene",
  60: "Cumberland Presbyterian",
  61: "Christian Church (Disciples of Christ)",
  64: "Free Methodist",
  65: "Friends (Quaker)",
  66: "Presbyterian Church (USA)",
  67: "Lutheran Church in America",
  68: "Lutheran Church, Missouri Synod",
  69: "Mennonite Church",
  71: "United Methodist",
  73: "Protestant Episcopal",
  74: "Churches of Christ",
  75: "Southern Baptist",
  76: "United Church of Christ",
  77: "Protestant",
  78: "Multiple Protestant denominations",
  79: "Other Protestant",
  80: "Jewish",
  81: "Reformed Presbyterian Church",
  84: "United Brethren Church",
  87: "Missionary Church",
  88: "Undenominational",
  89: "Wesleyan",
  91: "Greek Orthodox",
  92: "Russian Orthodox",
  93: "Unitarian Universalist",
  94: "Latter-day Saints",
  95: "Seventh-day Adventist",
  97: "Presbyterian Church in America",
  99: "Other",
  100: "Original Free Will Baptist",
  101: "Ecumenical Christian",
  102: "Evangelical Christian",
  103: "Presbyterian",
  105: "General Baptist",
  106: "Muslim",
  107: "Plymouth Brethren",
  108: "Non-denominational",
  110: "Orthodox Christian",
};

/** Two-digit CIP families, as the College Scorecard names them. */
export const CIP_FAMILIES: Record<string, string> = {
  "01": "Agriculture",
  "03": "Natural resources and conservation",
  "04": "Architecture",
  "05": "Area, ethnic, cultural and gender studies",
  "09": "Communication and journalism",
  "10": "Communications technologies",
  "11": "Computer and information sciences",
  "12": "Personal and culinary services",
  "13": "Education",
  "14": "Engineering",
  "15": "Engineering technologies",
  "16": "Foreign languages and linguistics",
  "19": "Family and consumer sciences",
  "22": "Legal studies",
  "23": "English language and literature",
  "24": "Liberal arts and humanities",
  "25": "Library science",
  "26": "Biological and biomedical sciences",
  "27": "Mathematics and statistics",
  "29": "Military technologies",
  "30": "Multi/interdisciplinary studies",
  "31": "Parks, recreation and fitness",
  "38": "Philosophy and religious studies",
  "39": "Theology",
  "40": "Physical sciences",
  "41": "Science technologies",
  "42": "Psychology",
  "43": "Security and protective services",
  "44": "Public administration and social service",
  "45": "Social sciences",
  "46": "Construction trades",
  "47": "Mechanic and repair technologies",
  "48": "Precision production",
  "49": "Transportation",
  "50": "Visual and performing arts",
  "51": "Health professions",
  "52": "Business and management",
  "54": "History",
};

export const OPPORTUNITIES: Record<keyof NonNullable<UsDetails["opportunities"]>, string> = {
  studyAbroad: "Study abroad",
  research: "Undergraduate research",
  rotc: "ROTC",
  apCredit: "Credit for AP exams",
  counseling: "Academic and career counselling",
  employment: "Student employment services",
  placement: "Job placement for graduates",
  childcare: "On-campus childcare",
};

/* --------------------------------------------------------------- formatting */

export function formatMoney(n: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${n.toLocaleString("en-US")} ${currency}`;
  }
}

/** "$53.2 billion", "$840 million": for endowments. */
export function formatLargeMoney(n: number, currency: string): string {
  const unit = n >= 1e9 ? { d: 1e9, w: "billion" } : n >= 1e6 ? { d: 1e6, w: "million" } : null;
  if (!unit) return formatMoney(n, currency);
  const v = n / unit.d;
  const shown = v >= 100 ? Math.round(v) : Math.round(v * 10) / 10;
  try {
    const symbol = new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((p) => p.type === "currency")?.value;
    if (symbol && symbol.length <= 2) return `${symbol}${shown} ${unit.w}`;
  } catch {
    /* unknown code: fall through */
  }
  return `${shown} ${unit.w} ${currency}`;
}

export function formatShare(r: number): string {
  const pct = r * 100;
  if (pct > 0 && pct < 1) return "<1%";
  return `${Math.round(pct)}%`;
}

/** Social links from the account names Wikidata stores. */
export function socialUrl(kind: keyof NonNullable<UniversityDetails["social"]>, id: string): string {
  const e = encodeURIComponent(id);
  switch (kind) {
    case "x":
      return `https://x.com/${e}`;
    case "instagram":
      return `https://www.instagram.com/${e}/`;
    case "facebook":
      return `https://www.facebook.com/${e}`;
    case "youtube":
      return `https://www.youtube.com/channel/${e}`;
    case "linkedin":
      return `https://www.linkedin.com/company/${e}/`;
  }
}

export const SOCIAL_LABELS: Record<keyof NonNullable<UniversityDetails["social"]>, string> = {
  x: "X",
  instagram: "Instagram",
  facebook: "Facebook",
  youtube: "YouTube",
  linkedin: "LinkedIn",
};
