import { useEffect, useState, type RefObject } from "react";
import { UNIVERSITY_ATLAS_META } from "@/data/universityAtlasMeta";
import { DISCOVERY_SUMMARY } from "@/data/discoverySummary";
import { commonsThumb } from "@/lib/universityAtlas";

/**
 * The discovery surfaces: the places a student goes to find things they do not
 * already know about.
 *
 * One descriptor per surface, in one file, because the dashboard cards, the
 * explore pages and the counts all have to agree about what a surface is
 * called, where it goes and what it holds.
 *
 * Every figure a card prints is real. Universities, careers and financial aid
 * are known when the bundle is built (the atlas meta and the generated
 * discovery summary); the rest are counted from the activity catalogue, the
 * majors table and the supplement prompts once the band scrolls near, and a
 * card shows a placeholder rule rather than a guess until they land.
 */

export type DiscoveryId =
  | "universities"
  | "programs"
  | "careers"
  | "competitions"
  | "summer"
  | "internships"
  | "research"
  | "essays"
  | "aid"
  | "foryou";

export interface DiscoverySurface {
  id: DiscoveryId;
  /** The card's name and the explore page's title. */
  title: string;
  /** Where the card goes. */
  route: string;
  /** Says what the figure counts. */
  blurb: string;
  /** The verb on the card's link. */
  action: string;
  /**
   * The surface's own photograph, a file in public/images/discover. Every
   * surface but Universities has one, chosen for its subject.
   */
  photo?: string;
  /** Widest copy of `photo` on disk, when it is narrower than 1600px. */
  photoMax?: number;
  /**
   * Universities draws from the atlas instead, as an offset into its featured
   * set, so the card shows a different campus each day.
   */
  atlas?: number;
  /** What the explore page is for, in the student's terms. */
  purpose: string;
}

/*
 * The photographs are CC0 (no rights reserved), from StockSnap, re-encoded to
 * WebP at 1600px and 800px and served from this origin so a card can never
 * lose its picture to someone else's link going away.
 *
 *   programs      Seattle Central Library, Pavan Trikutam
 *   careers       Jersey City at dusk, Matt Bango
 *   competitions  Two kings and a pawn, George Becker
 *   summer        Corpus Christi College, Cambridge, Vadim Sherbakov
 *   internships   A desk by a window, Leeroy
 *   research      A night launch over the water, SpaceX
 *   essays        Fountain pen and a handwritten page, Alvaro Serrano
 *   aid           A graduating class from above, Faustin Tuyambaze
 *   foryou        Coffee, a notebook and paper clips, Shopify
 */

export const DISCOVERY_SURFACES: Record<DiscoveryId, DiscoverySurface> = {
  universities: {
    id: "universities",
    title: "Universities",
    route: "/universities",
    blurb: `universities in ${UNIVERSITY_ATLAS_META.countries} countries`,
    action: "Open the atlas",
    atlas: 0,
    purpose: "",
  },
  programs: {
    id: "programs",
    title: "Programs",
    route: "/explore/programs",
    blurb: "fields of study",
    action: "Explore programs",
    photo: "programs",
    purpose:
      "Every field you can read for, the careers it leads into, and the competitions and research you can do in it now.",
  },
  careers: {
    id: "careers",
    title: "Careers",
    route: "/explore/careers",
    blurb: "occupations, with pay and growth",
    action: "Explore careers",
    photo: "careers",
    purpose:
      "Work backwards from the job: what it pays, how fast it is growing, and the fields of study that lead to it.",
  },
  competitions: {
    id: "competitions",
    title: "Competitions",
    route: "/explore/competitions",
    blurb: "olympiads, contests and challenges",
    action: "Explore competitions",
    photo: "competitions",
    purpose: "Olympiads, contests and challenges, by what you study and what grade you are in.",
  },
  summer: {
    id: "summer",
    title: "Summer programs",
    route: "/explore/summer",
    blurb: "summer schools and camps",
    action: "Explore summer programs",
    photo: "summer",
    purpose:
      "Pre-college courses, academic camps, university summer schools and summer research placements.",
  },
  internships: {
    id: "internships",
    title: "Internships",
    route: "/explore/internships",
    blurb: "internships that take high-school students",
    action: "Explore internships",
    photo: "internships",
    purpose: "Placements that take students before university, including remote work.",
  },
  research: {
    id: "research",
    title: "Research",
    route: "/explore/research",
    blurb: "research programs and mentored projects",
    action: "Explore research",
    photo: "research",
    purpose:
      "Student research programs and mentored projects: the route to a finished piece of work with your name on it.",
  },
  essays: {
    id: "essays",
    title: "Essays",
    route: "/explore/essays",
    blurb: "supplement prompts",
    action: "Explore essays",
    photo: "essays",
    purpose:
      "Every supplement prompt Pathforge holds, with its word limit, read against the schools on your list.",
  },
  aid: {
    id: "aid",
    title: "Financial aid",
    route: "/explore/aid",
    blurb: "US colleges, priced by family income",
    action: "Explore financial aid",
    photo: "aid",
    purpose:
      "What a year at each college actually costs after grants, at your family's income, with the calculator that gives your own figure.",
  },
  foryou: {
    id: "foryou",
    title: "For you",
    route: "/recommendations",
    blurb: "Picked from your profile",
    action: "View recommendations",
    photo: "foryou",
    purpose: "",
  },
};

/** The order the dashboard composes them in. */
export const DISCOVERY_ORDER: DiscoveryId[] = [
  "programs",
  "foryou",
  "careers",
  "research",
  "universities",
  "competitions",
  "essays",
  "summer",
  "aid",
  "internships",
];

/* ------------------------------------------------------------------ photos */

export interface DiscoveryPicture {
  src: string;
  srcSet: string;
  /** What the photograph shows, for the atlas campuses. Empty for the rest. */
  name: string;
}

/**
 * The photograph a card and its explore page draw.
 *
 * A surface with a photograph of its own always draws that one. Universities
 * draws a campus from the atlas, a different one each day.
 */
export function discoveryPhoto(surface: DiscoverySurface): DiscoveryPicture | null {
  if (surface.photo) {
    const base = `/images/discover/${surface.photo}`;
    const max = surface.photoMax ?? 1600;
    return { src: `${base}-800.webp`, srcSet: `${base}-800.webp 800w, ${base}-${max}.webp ${max}w`, name: "" };
  }
  // The meta file is generated, so its `featured` array is typed as a fixed
  // tuple. Widening keeps this honest about a rebuild changing its length.
  const featured: readonly { image: string; name: string }[] = UNIVERSITY_ATLAS_META.featured;
  if (surface.atlas === undefined || featured.length === 0) return null;
  const day = Math.floor(Date.now() / 86_400_000);
  const pick = featured[(day + surface.atlas) % featured.length];
  if (!pick) return null;
  return {
    src: commonsThumb(pick.image, 960),
    srcSet: `${commonsThumb(pick.image, 500)} 500w, ${commonsThumb(pick.image, 960)} 960w, ${commonsThumb(pick.image, 1280)} 1280w`,
    name: pick.name,
  };
}

/* ------------------------------------------------------------------ counts */

export type DiscoveryCounts = Partial<Record<DiscoveryId, number>>;

/** One named entry a card lists out of its catalogue. */
export interface DiscoverySample {
  name: string;
  note: string;
}

/**
 * The real rows a card names. A card that prints a figure and nothing else is
 * a statistic; naming what is actually in there is what makes it worth a
 * click. Where the student's profile says what they study, the rows are the
 * ones that fit it.
 */
export interface DiscoverySamples {
  competitions: DiscoverySample[];
  research: DiscoverySample[];
  summer: DiscoverySample[];
  internships: DiscoverySample[];
  essays: { school: string; label: string; words: number }[];
  /** True when the prompts above are from schools on the student's own list. */
  essaysFromList: boolean;
  /** Fields of study by area, largest first. */
  programAreas: { name: string; count: number }[];
  /** Fields close to the student's intended major. */
  related: string[];
}

export interface DiscoveryData {
  counts: DiscoveryCounts;
  samples: DiscoverySamples;
  /** False until the lazily loaded catalogues have landed. */
  ready: boolean;
}

const NO_SAMPLES: DiscoverySamples = {
  competitions: [],
  research: [],
  summer: [],
  internships: [],
  essays: [],
  essaysFromList: false,
  programAreas: [],
  related: [],
};

/** The figures known when the bundle is built. True on the first frame. */
const STATIC_COUNTS: DiscoveryCounts = {
  universities: UNIVERSITY_ATLAS_META.count,
  careers: DISCOVERY_SUMMARY.careers.count,
  aid: DISCOVERY_SUMMARY.aid.count,
};

export interface DiscoveryProfile {
  major?: string;
  schools?: string[];
}

/**
 * The live figures and rows, read from the data this repository holds.
 *
 * The activity catalogue is a chunk of its own, so this asks for it only once
 * `enabled` is true - the dashboard sets that when the band is near the
 * viewport, and a student who never scrolls never pays for it.
 */
export function useDiscovery(enabled: boolean, profile: DiscoveryProfile): DiscoveryData {
  const [data, setData] = useState<DiscoveryData>({ counts: STATIC_COUNTS, samples: NO_SAMPLES, ready: false });
  const major = profile.major ?? "";
  const schoolsKey = (profile.schools ?? []).join("\n");

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void Promise.all([import("@/lib/discovery/catalogue"), import("@/lib/universities"), import("@/lib/majors")])
      .then(async ([catalogue, universities, majorsMod]) => {
        const rows = await catalogue.loadActivities();
        if (!live) return;
        const list = rows.map((r) => r.a);
        // A program can be both research and a summer school (RSI is both).
        // Each card names different ones, so the band never repeats itself.
        const shown = new Set<string>();
        const pickFor = (surface: "competitions" | "research" | "summer" | "internships") => {
          const chosen: typeof rows = [];
          for (const r of pick(rows.filter((x) => catalogue.activityMatches(surface, x.a)), major)) {
            const key = sameProgram(r.a.name);
            if (shown.has(key)) continue;
            shown.add(key);
            chosen.push(r);
            if (chosen.length === 3) break;
          }
          return chosen.map((r) => ({ name: r.a.name, note: r.where }));
        };

        const counts: DiscoveryCounts = { ...STATIC_COUNTS, programs: majorsMod.majors.length };
        for (const s of ["competitions", "research", "summer", "internships"] as const) {
          counts[s] = list.filter((a) => catalogue.activityMatches(s, a)).length;
        }
        counts.essays = universities.UNIVERSITIES.reduce((n, u) => n + u.supplements.length, 0);

        const wanted = schoolsKey ? schoolsKey.split("\n").map(norm) : [];
        const onList = universities.UNIVERSITIES.filter((u) =>
          wanted.some((w) => w === norm(u.name) || w === norm(u.shortName)),
        );
        const essaySource = onList.length ? onList : universities.UNIVERSITIES;
        const essays = essaySource
          .flatMap((u) => u.supplements.slice(0, 1).map((s) => ({ school: u.shortName || u.name, label: s.label, words: s.wordLimit })))
          .slice(0, 3);

        const areas = new Map<string, number>();
        for (const m of majorsMod.majors) areas.set(m.category, (areas.get(m.category) ?? 0) + 1);
        const mine = major ? majorsMod.getMajorByName(major) : undefined;

        setData({
          counts,
          ready: true,
          samples: {
            // Called in this order on purpose: research and competitions get
            // first pick, the two surfaces matched on words get what is left.
            research: pickFor("research"),
            competitions: pickFor("competitions"),
            internships: pickFor("internships"),
            summer: pickFor("summer"),
            essays,
            essaysFromList: onList.length > 0,
            programAreas: [...areas.entries()]
              .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
              .map(([name, count]) => ({ name, count })),
            related: mine?.relatedMajors.slice(0, 3) ?? [],
          },
        });
      })
      .catch(() => {
        /* The static figures stay on screen. Nothing else depends on this. */
      });
    return () => {
      live = false;
    };
  }, [enabled, major, schoolsKey]);

  return data;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * One key for the catalogue's several entries for the same program: "MIT
 * Research Science Institute (RSI)", "Research Science Institute (RSI)" and
 * "Research Science Institute (RSI) at MIT" are one thing, named by the
 * acronym they share.
 */
function sameProgram(name: string): string {
  const acronym = /\(([A-Z][A-Za-z0-9&]{1,9})\)/.exec(name)?.[1];
  return acronym ? `#${acronym}` : norm(name);
}

/**
 * Rows in the order worth naming them: the ones that list the student's major
 * first, then the ones Pathforge rates as mattering most to an application.
 */
function pick<T extends { a: { name: string; relevantMajors: string[]; priorityFactors: { collegeImpact: number } } }>(
  rows: T[],
  major: string,
): T[] {
  const fits = (r: T) => (major && r.a.relevantMajors.some((m) => m === major) ? 1 : 0);
  return [...rows]
    .sort(
      (x, y) =>
        fits(y) - fits(x) ||
        y.a.priorityFactors.collegeImpact - x.a.priorityFactors.collegeImpact ||
        x.a.name.localeCompare(y.a.name),
    );
}

/**
 * True once the element has come within a screen of the viewport, and true
 * from then on. Falls back to true where IntersectionObserver is missing,
 * because the point is to delay a download, not to gate the content.
 */
export function useNearViewport(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [ref]);

  return near;
}

/** The figure a card prints, or null while it is still being counted. */
export function figureFor(id: DiscoveryId, counts: DiscoveryCounts): string | null {
  const n = counts[id];
  return typeof n === "number" ? n.toLocaleString("en-US") : null;
}
