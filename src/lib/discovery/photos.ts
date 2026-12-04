import { majors } from "@/lib/majors";
import { PHOTO_CREDITS, type PhotoCredit } from "./photoCredits";

/**
 * The photographs the discovery pages hang on their cards.
 *
 * There is no photograph of every competition, career or program, and a card
 * with a stock picture of "a student" on it says nothing. So the picture is
 * about the field: a field of study has its own photograph, and a career, a
 * competition or a summer program borrows the photograph of the field it
 * belongs to. When it belongs to several, which one it shows is fixed by its
 * id, so the same card never changes picture but a shelf of them is not one
 * picture repeated.
 *
 * Files are in public/images/fields, 480 and 960 wide, all public domain or
 * CC0. Where each came from is in photoCredits.ts.
 */

export interface FieldPhoto {
  name: string;
  src: string;
  srcSet: string;
  credit: PhotoCredit | undefined;
}

export function fieldPhoto(name: string): FieldPhoto {
  const base = `/images/fields/${name}`;
  return { name, src: `${base}-480.webp`, srcSet: `${base}-480.webp 480w, ${base}-960.webp 960w`, credit: PHOTO_CREDITS[name] };
}

/** Major id -> photograph. Every major has one; two share only where the field is the same room. */
const MAJOR_PHOTO: Record<string, string> = {
  accounting: "accounting",
  ae: "aerospace",
  ai: "ai",
  arch: "architecture",
  biochem: "chemistry3",
  bme: "medicine",
  "bio-premed": "biology",
  business: "economics",
  bizmgmt: "business2",
  che: "chemistry2",
  chemistry: "chemistry",
  ce: "civil",
  comm: "communications",
  cs: "software",
  cybersecurity: "software2",
  ds: "statistics",
  econ: "economics",
  ee: "physics2",
  english: "english",
  entrepren: "entrepreneur",
  enveng: "environment",
  envsci: "environment2",
  film: "film",
  finearts: "fineart",
  graphicdesign: "graphic",
  history: "history",
  industrial: "industrial",
  ir: "international",
  journalism: "journalism",
  law: "law",
  management: "business",
  marketing: "marketing",
  math: "math",
  me: "mechanical",
  neuro: "neuroscience",
  nursing: "nursing",
  physics: "physics",
  polisci: "politics",
  psych: "psychology",
  pubhealth: "publichealth",
  pubpol: "publicpolicy",
  se: "software",
  soc: "sociology",
  stats: "statistics",
  anthro: "anthropology",
  astro: "astronomy",
  crim: "criminology",
  dance: "dance",
  drama: "drama",
  edu: "education",
  gamedev: "game",
  geog: "geography",
  geo: "geology",
  hospitality: "hospitality",
  linguistics: "linguistics",
  music: "music",
  philos: "philosophy",
  religion: "religion",
  socialwork: "socialwork",
  sportsmgmt: "sports",
  supplychain: "supplychain",
  urbanplan: "urban",
  uxdesign: "ux",
  vetsci: "vet",
};

const BY_NAME = new Map(majors.map((m) => [m.name, m.id]));

export function majorPhoto(majorId: string): FieldPhoto {
  return fieldPhoto(MAJOR_PHOTO[majorId] ?? "research");
}

/** The same, for a field named the way the majors table names it. */
export function majorPhotoByName(name: string): FieldPhoto | null {
  const id = BY_NAME.get(name);
  return id ? majorPhoto(id) : null;
}

/** Cheap stable hash, so the same id always picks the same photograph. */
export function pick(id: string, n: number): number {
  let h = 5381;
  for (let i = 0; i < id.length; i++) h = ((h << 5) + h + id.charCodeAt(i)) | 0;
  return Math.abs(h) % n;
}

/** The photograph for something that lists the fields it belongs to, by name. */
function fromMajorNames(id: string, names: string[]): string | null {
  const ids = names.map((n) => BY_NAME.get(n)).filter((x): x is string => !!x && !!MAJOR_PHOTO[x]);
  if (!ids.length) return null;
  // Only the first three are the ones it is mostly about; later ones are reach.
  const near = ids.slice(0, 3);
  return MAJOR_PHOTO[near[pick(id, near.length)]];
}

/** BLS major group -> photograph, for the careers that name no field of study. */
const GROUP_PHOTO: [RegExp, string][] = [
  [/^Management/i, "business2"],
  [/^Business and financial/i, "accounting"],
  [/^Computer and mathematical/i, "software"],
  [/^Architecture and engineering/i, "mechanical"],
  [/^Life, physical/i, "biology"],
  [/^Community and social/i, "socialwork"],
  [/^Legal/i, "law"],
  [/^Education/i, "education"],
  [/^Arts, design/i, "film"],
  [/^Healthcare practitioners/i, "medicine"],
  [/^Healthcare support/i, "nursing"],
  [/^Protective/i, "criminology"],
  [/^Personal care/i, "hospitality"],
  [/^Sales/i, "marketing"],
  [/^Office and admin/i, "communications"],
  [/^Farming/i, "agri"],
  [/^Installation/i, "industrial"],
  [/^Transportation/i, "supplychain"],
  [/^Construction/i, "civil"],
  [/^Production/i, "industrial"],
  [/^Food/i, "hospitality"],
  [/^Building and grounds/i, "environment"],
  [/^Military/i, "aerospace"],
];

/**
 * A photograph for a school whose campus the atlas holds none of. A school with
 * no picture next to one with a picture reads as broken, so these stand in:
 * rooms where a supplement gets written and read.
 */
const SCHOOL_STANDINS = ["english", "history", "education", "philosophy", "linguistics"];
export function schoolStandIn(id: string): FieldPhoto {
  return fieldPhoto(SCHOOL_STANDINS[pick(id, SCHOOL_STANDINS.length)]);
}

export function careerPhoto(c: { id: string; field: string; majors: string[] }): FieldPhoto {
  const byGroup = GROUP_PHOTO.find(([re]) => re.test(c.field))?.[1];
  return fieldPhoto(fromMajorNames(c.id, c.majors) ?? byGroup ?? "research");
}

type ActivitySurface = "competitions" | "research" | "summer" | "internships";
const SURFACE_PHOTO: Record<ActivitySurface, string> = {
  competitions: "chess",
  research: "research",
  summer: "summer",
  internships: "intern",
};

/** Subjects named on an activity that no major list reaches. */
const SUBJECT_PHOTO: [RegExp, string][] = [
  [/chess|game/i, "chess"],
  [/music/i, "music"],
  [/dance|theat|drama/i, "drama"],
  [/art|design|photo/i, "fineart"],
  [/writ|essay|poetry|literat/i, "english"],
  [/debate|speech|model un|government|civic/i, "politics"],
  [/robot/i, "ai"],
  [/space|astron/i, "astronomy"],
  [/environment|climate|sustain/i, "environment"],
  [/entrepreneur|business/i, "entrepreneur"],
  [/health|medic/i, "medicine"],
  [/cyber|coding|program|computer/i, "software"],
  [/math/i, "math"],
  [/physic/i, "physics"],
  [/chem/i, "chemistry"],
  [/bio/i, "biology"],
  [/econ|financ/i, "economics"],
  [/history/i, "history"],
  [/philosoph|ethic/i, "philosophy"],
  [/engineer/i, "mechanical"],
];

export function activityPhoto(a: { id: string; category: string; relevantMajors: string[] }, surface: ActivitySurface): FieldPhoto {
  // The subject it is filed under is the likeliest picture; the fields it
  // suits are the others it may show, so fourteen maths contests are not one
  // photograph fourteen times.
  const options: string[] = [];
  const bySubject = SUBJECT_PHOTO.find(([re]) => re.test(a.category))?.[1];
  if (bySubject) options.push(bySubject);
  for (const n of a.relevantMajors.slice(0, 3)) {
    const id = BY_NAME.get(n);
    const name = id ? MAJOR_PHOTO[id] : undefined;
    if (name && !options.includes(name)) options.push(name);
  }
  // Programs and placements also draw their own kind of room, which is what keeps a
  // page of them from being the same three pictures.
  if (surface !== "competitions" && !options.includes(SURFACE_PHOTO[surface])) options.push(SURFACE_PHOTO[surface]);
  if (!options.length) return fieldPhoto(SURFACE_PHOTO[surface]);
  return fieldPhoto(options[pick(a.id, options.length)]);
}
