/**
 * The university atlas: every school Pathforge lists, with the facts and the
 * campus photograph Wikidata holds for it.
 *
 * The data is built by scripts/build-university-atlas.mjs into a static file
 * in public/data and fetched once, the first time the Universities page opens.
 * Nothing in it is written by hand; a fact Wikidata does not have is simply
 * absent, and the page leaves its slot out rather than filling it.
 */
import { useEffect, useState } from "react";

export type Region =
  | "North America"
  | "Latin America"
  | "Europe"
  | "Middle East"
  | "Africa"
  | "Asia"
  | "Oceania";

export const REGIONS: Region[] = ["North America", "Latin America", "Europe", "Middle East", "Africa", "Asia", "Oceania"];

export type Control = "public" | "private";

export interface University {
  /** Stable key for the URL: the Wikidata id when there is one, else a slug of the name. */
  key: string;
  name: string;
  country: string;
  countryCode: string;
  region: Region | null;
  /** Bare domain of the official website, when known. */
  domain: string;
  /** Id in colleges.ts when the school is in the curated set. */
  curatedId?: string;
  /** 1 global, 2 national, 3 regional, for curated schools; 0 otherwise. */
  tier: number;
  qid?: string;
  /** English Wikipedia article title. */
  wiki?: string;
  /** Wikipedia language editions with an article on it: how widely known it is. */
  reach: number;
  /** Commons file as "ab/File_name.ext". */
  image?: string;
  logo?: string;
  founded?: number;
  students?: number;
  staff?: number;
  /** Fraction, 0 to 1. */
  admitRate?: number;
  coords?: [number, number];
  place?: string;
  groups: string[];
  motto?: string;
  control?: Control;
  /** Latest QS World University Rankings place, when the ranking is recent. 501 and up are bands. */
  qs?: number;
}

interface AtlasRow {
  n: string;
  c: number;
  d: string;
  k?: string;
  t?: number;
  q?: string;
  w?: string;
  i?: string;
  l?: string;
  f?: number;
  s?: number;
  a?: number;
  r?: number;
  g?: [number, number];
  p?: number;
  m?: number[];
  o?: string;
  y?: 1 | 2;
  v?: number;
  z?: number;
}

interface AtlasFile {
  built: string;
  countries: [string, string][];
  places: string[];
  groups: string[];
  rows: AtlasRow[];
}

/* ------------------------------------------------------------------ regions */

const REGION_CODES: Record<Region, string> = {
  "North America": "US CA BM GL PM",
  "Latin America":
    "MX AI AG AR AW BS BB BZ BO BQ BR VG KY CL CO CR CU CW DM DO EC SV FK GF GD GP GT GY HT HN JM MQ MS NI PA PY PE PR BL KN LC MF VC SR TT TC UY VE VI SX GS",
  Europe:
    "AX AL AD AT BY BE BA BG HR CY CZ DK EE FO FI FR DE GI GR GG HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL MK NO PL PT RO RU SM RS SK SI ES SJ SE CH TR UA GB VA",
  "Middle East": "AE BH IL IQ IR JO KW LB OM PS QA SA SY YE",
  Africa:
    "DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW",
  Asia: "AF AM AZ BD BT BN KH CN GE HK IN ID JP KZ KP KR KG LA MO MY MV MN MM NP PK PH SG LK TW TJ TH TL TM UZ VN IO",
  Oceania: "AS AU CK FJ PF GU KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV UM VU WF CC CX HM",
};

const REGION_OF = new Map<string, Region>(
  (Object.entries(REGION_CODES) as [Region, string][]).flatMap(([region, codes]) =>
    codes.split(" ").map((code) => [code, region] as const),
  ),
);

/* ------------------------------------------------------------------ loading */

export interface Atlas {
  built: string;
  list: University[];
  byKey: Map<string, University>;
}

const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

function decode(file: AtlasFile): Atlas {
  const used = new Set<string>();
  const list = file.rows.map((r): University => {
    const [country, code] = file.countries[r.c] ?? ["", ""];
    let key = r.q ?? slug(`${r.n}-${code}`);
    if (used.has(key)) {
      let n = 2;
      while (used.has(`${key}-${n}`)) n++;
      key = `${key}-${n}`;
    }
    used.add(key);
    return {
      key,
      name: r.n,
      country,
      countryCode: code,
      region: REGION_OF.get(code) ?? null,
      domain: r.d,
      curatedId: r.k,
      tier: r.t ?? 0,
      qid: r.q,
      wiki: r.w,
      reach: r.v ?? 0,
      image: r.i,
      logo: r.l,
      founded: r.f,
      students: r.s,
      staff: r.a,
      admitRate: r.r,
      coords: r.g,
      place: r.p === undefined ? undefined : file.places[r.p],
      groups: (r.m ?? []).map((i) => file.groups[i]).filter(Boolean),
      motto: r.o,
      control: r.y === 1 ? "public" : r.y === 2 ? "private" : undefined,
      qs: r.z,
    };
  });
  return { built: file.built, list, byKey: new Map(list.map((u) => [u.key, u])) };
}

let cache: Atlas | null = null;
let pending: Promise<Atlas> | null = null;

export function loadAtlas(): Promise<Atlas> {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = fetch("/data/university-atlas.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<AtlasFile>;
      })
      .then((file) => (cache = decode(file)))
      .catch((err) => {
        pending = null;
        throw err;
      });
  }
  return pending;
}

export type AtlasState = { status: "loading" } | { status: "error"; retry: () => void } | { status: "ready"; atlas: Atlas };

export function useAtlas(): AtlasState {
  const [state, setState] = useState<AtlasState>(cache ? { status: "ready", atlas: cache } : { status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (cache) {
      setState({ status: "ready", atlas: cache });
      return;
    }
    let live = true;
    setState({ status: "loading" });
    loadAtlas().then(
      (atlas) => live && setState({ status: "ready", atlas }),
      () => live && setState({ status: "error", retry: () => setAttempt((n) => n + 1) }),
    );
    return () => {
      live = false;
    };
  }, [attempt]);
  return state;
}

/* ------------------------------------------------------------------- images */

/**
 * Wikimedia serves thumbnails only at its standard widths, so every request
 * goes through one of these.
 */
export const THUMB_WIDTHS = [120, 250, 330, 500, 960, 1280, 1920] as const;
export type ThumbWidth = (typeof THUMB_WIDTHS)[number];

/** Direct thumbnail URL for a Commons file key ("ab/File_name.ext"). */
export function commonsThumb(key: string, width: ThumbWidth): string {
  const slash = key.indexOf("/");
  const hash = key.slice(0, slash);
  const name = key.slice(slash + 1);
  const enc = encodeURIComponent(name);
  // Vector and TIFF originals are rendered to raster thumbnails.
  const ext = /\.svg$/i.test(name) ? ".png" : /\.tiff?$/i.test(name) ? ".jpg" : "";
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${hash[0]}/${hash}/${enc}/${width}px-${enc}${ext}`;
}

export function commonsSrcSet(key: string, widths: ThumbWidth[]): string {
  return widths.map((w) => `${commonsThumb(key, w)} ${w}w`).join(", ");
}

/** The file's page on Commons, for credit. */
export function commonsPage(key: string): string {
  return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(key.slice(key.indexOf("/") + 1))}`;
}

/* ---------------------------------------------------------------- formatting */

export function formatCount(n: number): string {
  return n.toLocaleString("en-US");
}

/** "4%" under ten percent keeps one decimal ("3.6%"), above it rounds. */
export function formatRate(r: number): string {
  const pct = r * 100;
  return `${pct < 10 ? Math.round(pct * 10) / 10 : Math.round(pct)}%`;
}

/** Where it is, as one short line: "Cambridge, United States". */
export function placeLine(uni: University): string {
  return uni.place && uni.place !== uni.country ? `${uni.place}, ${uni.country}` : uni.country;
}

/** Country names that take "the" in running text: "in the United States". */
const WITH_THE = /^(United |Netherlands$|Philippines$|Bahamas$|Gambia$|Maldives$|Czech Republic$|Dominican Republic$|Central African Republic$|Comoros$|Marshall Islands$|Solomon Islands$|Seychelles$|Vatican City$)/;

export function countryInText(country: string): string {
  return WITH_THE.test(country) ? `the ${country}` : country;
}

export function initials(name: string): string {
  const words = name
    .replace(/\b(the|of|at|for|and|de|del|la|le|di|du|und)\b/gi, " ")
    .split(/[\s-]+/)
    .filter((w) => /^[\p{L}]/u.test(w));
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}
