import { useEffect, useState } from "react";
import type { University } from "@/lib/universityAtlas";

/**
 * What a school's page fetches live when it opens: the opening of its English
 * Wikipedia article, its buildings, and its best-known alumni.
 *
 * The buildings come from Wikidata: structures recorded as part of, owned by,
 * occupied by or located at the university, each with its own photograph and
 * name. That is a campus a student can actually look around, where a Commons
 * category for the same school turns out to be mostly scanned diplomas,
 * crockery and museum objects.
 *
 * Both are read straight from the Wikimedia APIs in the student's browser
 * (they allow it), so they are current and cost Pathforge nothing. Either can
 * fail or come back empty; the page then leaves that part out rather than
 * showing an error.
 */

export interface Building {
  qid: string;
  name: string;
  /** Commons file name. */
  file: string;
  thumb: string;
  page: string;
}

export interface Person {
  qid: string;
  name: string;
  /** Wikidata's one-line description: "44th president of the United States". */
  about?: string;
  thumb?: string;
  page: string;
}

export interface Extras {
  intro: string[] | null;
  buildings: Building[] | null;
  /** The best-known people Wikidata records as educated here, by Wikipedia reach. */
  alumni: Person[] | null;
  /** True once both requests have settled. */
  done: boolean;
}

const cache = new Map<string, Extras>();

async function intro(title: string, signal: AbortSignal): Promise<string[] | null> {
  const url =
    "https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&prop=extracts&exintro=1&explaintext=1&redirects=1&titles=" +
    encodeURIComponent(title);
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const data = await res.json();
  const text: string | undefined = data?.query?.pages?.[0]?.extract;
  if (!text) return null;
  const paras = text
    .split(/\n+/)
    .map((p) => p.trim())
    // A paragraph that ends on a colon introduced a list the plain-text extract drops.
    .filter((p) => p.length > 40 && !p.endsWith(":"));
  return paras.length ? paras.slice(0, 4) : null;
}

const NOT_A_PHOTO = /\b(shield|logo|seal|coat of arms|arms|crest|emblem|insignia|flag|map|plan|diagram|drawing|signature)\b/i;

/** Architectural structures (Q811979) tied to the university, with a photograph. */
async function buildings(qid: string, signal: AbortSignal): Promise<Building[] | null> {
  if (!/^Q\d+$/.test(qid)) return null;
  const query = `SELECT ?x ?xLabel (SAMPLE(?img) AS ?image) WHERE {
  { ?x wdt:P361 wd:${qid} } UNION { ?x wdt:P127 wd:${qid} } UNION { ?x wdt:P466 wd:${qid} } UNION { ?x wdt:P276 wd:${qid} } UNION { wd:${qid} wdt:P527 ?x }
  ?x wdt:P18 ?img ; wdt:P31/wdt:P279* wd:Q811979 .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
} GROUP BY ?x ?xLabel LIMIT 24`;
  const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
    signal,
    headers: { Accept: "application/sparql-results+json" },
  });
  if (!res.ok) return null;
  const data = await res.json();
  type Row = { x: { value: string }; xLabel?: { value: string }; image: { value: string } };
  const out: Building[] = [];
  for (const b of (data?.results?.bindings ?? []) as Row[]) {
    const id = b.x.value.slice(b.x.value.lastIndexOf("/") + 1);
    const name = b.xLabel?.value ?? "";
    // An item with no English name comes back labelled with its own id; there is nothing to caption it with.
    if (!name || name === id) continue;
    const file = decodeURIComponent(b.image.value.slice(b.image.value.lastIndexOf("/") + 1));
    if (!/\.(jpe?g|png|webp)$/i.test(file)) continue;
    // Some buildings' image is their crest or a plan, not the building.
    if (NOT_A_PHOTO.test(file.replace(/[_.-]/g, " "))) continue;
    const enc = encodeURIComponent(file);
    out.push({
      qid: id,
      name,
      file,
      thumb: `https://commons.wikimedia.org/wiki/Special:FilePath/${enc}?width=500`,
      page: `https://commons.wikimedia.org/wiki/File:${enc}`,
    });
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out.length ? out.slice(0, 12) : null;
}

/**
 * People recorded as "educated at" the university (P69), most widely known
 * first: the number of Wikipedia editions with an article on them.
 *
 * Only statements backed by a source (a "stated in" or a reference URL)
 * count. Unsourced ones include real mistakes: without this rule Harvard's
 * list carried Judy Garland and Paul Allen, neither of whom studied there.
 * The inner query picks the twelve before any labels are fetched, which keeps
 * it fast for universities with tens of thousands of recorded alumni.
 */
async function alumni(qid: string, signal: AbortSignal): Promise<Person[] | null> {
  if (!/^Q\d+$/.test(qid)) return null;
  const query = `SELECT ?p ?n ?pLabel ?pDescription (SAMPLE(?img) AS ?image) WHERE {
  { SELECT DISTINCT ?p ?n WHERE {
    ?p p:P69 ?s ; wdt:P31 wd:Q5 ; wikibase:sitelinks ?n .
    ?s ps:P69 wd:${qid} ; prov:wasDerivedFrom ?ref .
    ?ref pr:P248|pr:P854 ?source .
  } ORDER BY DESC(?n) LIMIT 12 }
  OPTIONAL { ?p wdt:P18 ?img }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
} GROUP BY ?p ?n ?pLabel ?pDescription ORDER BY DESC(?n)`;
  const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
    signal,
    headers: { Accept: "application/sparql-results+json" },
  });
  if (!res.ok) return null;
  const data = await res.json();
  type Row = { p: { value: string }; pLabel?: { value: string }; pDescription?: { value: string }; image?: { value: string } };
  const out: Person[] = [];
  for (const b of (data?.results?.bindings ?? []) as Row[]) {
    const id = b.p.value.slice(b.p.value.lastIndexOf("/") + 1);
    const name = b.pLabel?.value ?? "";
    if (!name || name === id) continue;
    const file = b.image ? decodeURIComponent(b.image.value.slice(b.image.value.lastIndexOf("/") + 1)) : "";
    out.push({
      qid: id,
      name,
      about: b.pDescription?.value,
      thumb: file && /\.(jpe?g|png|webp|tiff?)$/i.test(file) ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=330` : undefined,
      page: `https://www.wikidata.org/wiki/${id}`,
    });
  }
  return out.length ? out : null;
}

export function useUniversityExtras(uni: University | undefined): Extras {
  const key = uni?.key ?? "";
  const [state, setState] = useState<Extras>(() => cache.get(key) ?? { intro: null, buildings: null, alumni: null, done: false });

  useEffect(() => {
    if (!uni) return;
    const hit = cache.get(uni.key);
    if (hit) {
      setState(hit);
      return;
    }
    setState({ intro: null, buildings: null, alumni: null, done: false });
    const ctrl = new AbortController();
    // The query service can be slow for the largest campuses; give up rather than hold the skeleton forever.
    const timer = window.setTimeout(() => ctrl.abort(), 20000);
    const safe = <T,>(p: Promise<T>) => p.catch(() => null);
    let live = true;
    Promise.all([
      uni.wiki ? safe(intro(uni.wiki, ctrl.signal)) : Promise.resolve(null),
      uni.qid ? safe(buildings(uni.qid, ctrl.signal)) : Promise.resolve(null),
      uni.qid ? safe(alumni(uni.qid, ctrl.signal)) : Promise.resolve(null),
    ]).then(([i, b, a]) => {
      window.clearTimeout(timer);
      if (!live) return;
      const next = { intro: i, buildings: b, alumni: a, done: true };
      // A timeout is not an answer; only remember complete results.
      if (!ctrl.signal.aborted) cache.set(uni.key, next);
      setState(next);
    });
    return () => {
      live = false;
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [uni]);

  return state;
}
