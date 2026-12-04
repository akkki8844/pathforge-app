import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import { Seo } from "@/components/Seo";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { UniCard, UniCardSkeleton } from "@/components/universities/UniVisuals";
import { cn } from "@/lib/utils";
import { formatCount, REGIONS, useAtlas, type University } from "@/lib/universityAtlas";

/**
 * Universities: every school Pathforge lists, to browse.
 *
 * Reached only from the dashboard tile. It is a reference shelf, not advice:
 * no fit scores, no "add to list", nothing that tells a student what to do.
 * They filter, they look, they open a school and read about it.
 *
 * The filters live in the URL, so the back button from a school returns to
 * exactly the shelf the student left, and a filtered view can be shared.
 */

/* ------------------------------------------------------------------ facets */

interface Bucket {
  id: string;
  label: string;
  test: (u: University) => boolean;
}

const RATE: Bucket[] = [
  { id: "under-10", label: "Under 10%", test: (u) => u.admitRate !== undefined && u.admitRate < 0.1 },
  { id: "10-25", label: "10 to 25%", test: (u) => u.admitRate !== undefined && u.admitRate >= 0.1 && u.admitRate < 0.25 },
  { id: "25-50", label: "25 to 50%", test: (u) => u.admitRate !== undefined && u.admitRate >= 0.25 && u.admitRate < 0.5 },
  { id: "50-plus", label: "50% and over", test: (u) => u.admitRate !== undefined && u.admitRate >= 0.5 },
];

const SIZE: Bucket[] = [
  { id: "under-5k", label: "Under 5,000", test: (u) => u.students !== undefined && u.students < 5000 },
  { id: "5k-20k", label: "5,000 to 20,000", test: (u) => u.students !== undefined && u.students >= 5000 && u.students < 20000 },
  { id: "20k-50k", label: "20,000 to 50,000", test: (u) => u.students !== undefined && u.students >= 20000 && u.students < 50000 },
  { id: "50k-plus", label: "50,000 and over", test: (u) => u.students !== undefined && u.students >= 50000 },
];

const ERA: Bucket[] = [
  { id: "before-1500", label: "Before 1500", test: (u) => u.founded !== undefined && u.founded < 1500 },
  { id: "1500s-1700s", label: "1500 to 1799", test: (u) => u.founded !== undefined && u.founded >= 1500 && u.founded < 1800 },
  { id: "1800s", label: "1800 to 1899", test: (u) => u.founded !== undefined && u.founded >= 1800 && u.founded < 1900 },
  { id: "1900s", label: "1900 to 1999", test: (u) => u.founded !== undefined && u.founded >= 1900 && u.founded < 2000 },
  { id: "2000s", label: "2000 and later", test: (u) => u.founded !== undefined && u.founded >= 2000 },
];

/** QS World University Rankings. Places past 500 are published only as bands, so they share one bucket. */
const RANKED: Bucket[] = [
  { id: "top-50", label: "Top 50", test: (u) => u.qs !== undefined && u.qs <= 50 },
  { id: "51-100", label: "51 to 100", test: (u) => u.qs !== undefined && u.qs > 50 && u.qs <= 100 },
  { id: "101-200", label: "101 to 200", test: (u) => u.qs !== undefined && u.qs > 100 && u.qs <= 200 },
  { id: "201-500", label: "201 to 500", test: (u) => u.qs !== undefined && u.qs > 200 && u.qs <= 500 },
  { id: "501-plus", label: "501 and below", test: (u) => u.qs !== undefined && u.qs > 500 },
];

const CONTROL: Bucket[] = [
  { id: "public", label: "Public", test: (u) => u.control === "public" },
  { id: "private", label: "Private", test: (u) => u.control === "private" },
];

type SortKey = "featured" | "ranked" | "name" | "oldest" | "newest" | "largest" | "selective";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "featured", label: "Best known first" },
  { key: "ranked", label: "QS World rank" },
  { key: "name", label: "Name, A to Z" },
  { key: "oldest", label: "Oldest first" },
  { key: "newest", label: "Newest first" },
  { key: "largest", label: "Most students" },
  { key: "selective", label: "Lowest admission rate" },
];

/** URL keys, one per facet. Multi-value facets are comma-separated. */
const KEYS = ["region", "country", "qs", "type", "rate", "size", "founded", "group"] as const;
type FacetKey = (typeof KEYS)[number];

interface Filters {
  q: string;
  sel: Record<FacetKey, string[]>;
  photos: boolean;
  sort: SortKey;
}

function readFilters(params: URLSearchParams): Filters {
  const sel = Object.fromEntries(
    KEYS.map((k) => [k, (params.get(k) ?? "").split(",").map((v) => v.trim()).filter(Boolean)]),
  ) as Record<FacetKey, string[]>;
  const sort = params.get("sort") as SortKey | null;
  return {
    q: params.get("q") ?? "",
    sel,
    photos: params.get("photos") === "1",
    sort: SORTS.some((s) => s.key === sort) ? (sort as SortKey) : "featured",
  };
}

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** One facet's test against a school, given what is selected in it. Empty selection passes everything. */
function bucketsOf(key: FacetKey): Bucket[] | null {
  return key === "qs" ? RANKED : key === "type" ? CONTROL : key === "rate" ? RATE : key === "size" ? SIZE : key === "founded" ? ERA : null;
}

function facetPasses(key: FacetKey, picked: string[], u: University): boolean {
  if (picked.length === 0) return true;
  switch (key) {
    case "region":
      return u.region !== null && picked.includes(u.region);
    case "country":
      return picked.includes(u.country);
    case "group":
      return u.groups.some((g) => picked.includes(g));
    default: {
      const buckets = bucketsOf(key)!;
      return buckets.some((b) => picked.includes(b.id) && b.test(u));
    }
  }
}

function searchPasses(q: string, u: University & { _hay?: string }): boolean {
  if (!q) return true;
  u._hay ??= fold(`${u.name} ${u.place ?? ""} ${u.country} ${u.domain}`);
  return q.split(/\s+/).every((t) => u._hay!.includes(t));
}

function sortList(list: University[], sort: SortKey): University[] {
  const out = [...list];
  const byName = (a: University, b: University) => a.name.localeCompare(b.name);
  // Schools without the fact being sorted on go to the end, A to Z, rather than being ranked as zero.
  const by = (get: (u: University) => number | undefined, dir: 1 | -1) => (a: University, b: University) => {
    const x = get(a);
    const y = get(b);
    if (x === undefined && y === undefined) return byName(a, b);
    if (x === undefined) return 1;
    if (y === undefined) return -1;
    return (x - y) * dir || byName(a, b);
  };
  switch (sort) {
    case "name":
      return out.sort(byName);
    case "oldest":
      return out.sort(by((u) => u.founded, 1));
    case "newest":
      return out.sort(by((u) => u.founded, -1));
    case "largest":
      return out.sort(by((u) => u.students, -1));
    case "selective":
      return out.sort(by((u) => u.admitRate, 1));
    case "ranked":
      return out.sort(by((u) => u.qs, 1));
    default:
      // Best known first: the schools with articles in the most Wikipedia languages.
      return out.sort((a, b) => b.reach - a.reach || Number(!!b.image) - Number(!!a.image) || byName(a, b));
  }
}

/* ------------------------------------------------------------------- page */

const PAGE = 48;

export default function Universities() {
  const state = useAtlas();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const [query, setQuery] = useState(filters.q);
  const deferredQuery = useDeferredValue(query);

  // Typing writes to the URL without stacking a history entry per keystroke.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (query.trim()) next.set("q", query.trim());
          else next.delete("q");
          return next;
        },
        { replace: true },
      );
    }, 250);
    return () => window.clearTimeout(t);
  }, [query, setParams]);

  const update = useCallback(
    (fn: (next: URLSearchParams) => void) => {
      setParams((prev) => {
        const next = new URLSearchParams(prev);
        fn(next);
        return next;
      });
    },
    [setParams],
  );

  const toggle = useCallback(
    (key: FacetKey, value: string) =>
      update((next) => {
        const cur = (next.get(key) ?? "").split(",").filter(Boolean);
        const set = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
        if (set.length) next.set(key, set.join(","));
        else next.delete(key);
      }),
    [update],
  );

  const clearAll = useCallback(() => {
    setQuery("");
    setParams(new URLSearchParams(filters.sort === "featured" ? {} : { sort: filters.sort }));
  }, [setParams, filters.sort]);

  const list = state.status === "ready" ? state.atlas.list : null;
  const q = fold(deferredQuery.trim());

  /** Schools passing everything except one facet, so each facet's counts show what picking it would give. */
  const passingExcept = useCallback(
    (except: FacetKey | null) =>
      (list ?? []).filter(
        (u) =>
          (!filters.photos || !!u.image) &&
          searchPasses(q, u) &&
          KEYS.every((k) => k === except || facetPasses(k, filters.sel[k], u)),
      ),
    [list, filters, q],
  );

  const results = useMemo(() => sortList(passingExcept(null), filters.sort), [passingExcept, filters.sort]);

  const facets = useMemo(() => {
    if (!list) return null;
    const count = (pool: University[], key: (u: University) => string | string[] | null | undefined) => {
      const m = new Map<string, number>();
      for (const u of pool) {
        const v = key(u);
        for (const x of Array.isArray(v) ? v : v ? [v] : []) m.set(x, (m.get(x) ?? 0) + 1);
      }
      return m;
    };
    const bucketCounts = (k: FacetKey, buckets: Bucket[]) => {
      const pool = passingExcept(k);
      return new Map(buckets.map((b) => [b.id, pool.filter(b.test).length]));
    };
    // The associations worth offering are the ones with real membership in the whole list.
    const allGroups = [...count(list, (u) => u.groups)].sort((a, b) => b[1] - a[1]).slice(0, 18).map(([g]) => g);
    return {
      region: count(passingExcept("region"), (u) => u.region),
      country: count(passingExcept("country"), (u) => u.country),
      group: count(passingExcept("group"), (u) => u.groups),
      allGroups,
      allCountries: [...count(list, (u) => u.country)].sort((a, b) => b[1] - a[1]).map(([c]) => c),
      qs: bucketCounts("qs", RANKED),
      type: bucketCounts("type", CONTROL),
      rate: bucketCounts("rate", RATE),
      size: bucketCounts("size", SIZE),
      founded: bucketCounts("founded", ERA),
    };
  }, [list, passingExcept]);

  /* Infinite shelf: a page at a time as the end comes into view. */
  const [shown, setShown] = useState(PAGE);
  useEffect(() => setShown(PAGE), [results]);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setShown((n) => n + PAGE);
    }, { rootMargin: "900px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [results.length, shown]);

  const activeChips = useMemo(() => {
    const chips: { key: FacetKey; value: string; label: string }[] = [];
    const labelOf = (k: FacetKey, v: string) => {
      const label = bucketsOf(k)?.find((b) => b.id === v)?.label ?? v;
      // A chip reading "Top 50" on its own would not say top 50 of what.
      return k === "qs" ? `QS ${label.charAt(0).toLowerCase()}${label.slice(1)}` : label;
    };
    for (const k of KEYS) for (const v of filters.sel[k]) chips.push({ key: k, value: v, label: labelOf(k, v) });
    return chips;
  }, [filters]);
  const anyFilter = activeChips.length > 0 || filters.photos || !!filters.q;

  const panel = facets && (
    <FilterPanel
      filters={filters}
      facets={facets}
      toggle={toggle}
      setPhotos={(on) => update((n) => (on ? n.set("photos", "1") : n.delete("photos")))}
    />
  );

  return (
    <>
      <Seo title="Universities" description="Browse universities in every country, with campus photographs and the facts that matter." path="/universities" noindex />
      <div className="px-4 pb-20 pt-6 sm:px-6 xl:px-8 2xl:px-10">
        <header className="flex flex-col gap-4 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-[2rem] font-semibold leading-none tracking-[-0.025em] text-foreground md:text-[2.5rem]">
              Universities
            </h1>
            <p className="mt-2 text-[14px] text-muted-foreground">
              {list ? (
                <>
                  {formatCount(list.length)} universities in {facets?.allCountries.length ?? 0} countries.
                </>
              ) : (
                <span className="inline-block h-4 w-64 animate-pulse rounded bg-muted align-middle" />
              )}
            </p>
          </div>
          <div className="flex w-full items-center gap-2 lg:max-w-[46rem]">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search universities</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name, city or country"
                className="h-11 w-full rounded-lg border border-border bg-card pl-10 pr-3 text-[14.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
              />
            </label>
            <Select value={filters.sort} onValueChange={(v) => update((n) => (v === "featured" ? n.delete("sort") : n.set("sort", v)))}>
              <SelectTrigger className="h-11 w-[12.5rem] shrink-0 rounded-lg bg-card max-sm:hidden" aria-label="Sort">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORTS.map((s) => (
                  <SelectItem key={s.key} value={s.key}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Sheet>
              <SheetTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-3.5 text-[14px] font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.98] lg:hidden"
                >
                  <SlidersHorizontal className="h-4 w-4" aria-hidden />
                  Filters
                  {activeChips.length > 0 && (
                    <span className="rounded-md bg-primary px-1.5 text-[11.5px] font-semibold tabular-nums text-primary-foreground">{activeChips.length}</span>
                  )}
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[min(22rem,92vw)] overflow-y-auto p-0">
                <SheetHeader className="border-b border-border px-5 py-4">
                  <SheetTitle className="text-left">Filters</SheetTitle>
                </SheetHeader>
                <div className="px-5 pb-8">
                  <div className="pt-4 sm:hidden">
                    <FacetLabel>Sort</FacetLabel>
                    <Select value={filters.sort} onValueChange={(v) => update((n) => (v === "featured" ? n.delete("sort") : n.set("sort", v)))}>
                      <SelectTrigger className="mt-2 h-10 rounded-lg" aria-label="Sort">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SORTS.map((s) => (
                          <SelectItem key={s.key} value={s.key}>
                            {s.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {panel}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </header>

        <div className="mt-5 grid gap-6 lg:grid-cols-[15.5rem_minmax(0,1fr)] xl:gap-8">
          <aside className="hidden lg:block" aria-label="Filters">
            <div className="sticky top-20 max-h-[calc(100svh-6rem)] overflow-y-auto overscroll-contain pb-6 pr-2 [scrollbar-width:thin]">
              {panel ?? <FilterSkeleton />}
            </div>
          </aside>

          <section aria-label="Results" className="min-w-0">
            <div className="mb-3 flex min-h-8 flex-wrap items-center gap-2">
              <p className="mr-1 text-[13.5px] text-muted-foreground" aria-live="polite">
                {list ? (
                  <>
                    <span className="font-semibold tabular-nums text-foreground">{formatCount(results.length)}</span>{" "}
                    {results.length === 1 ? "university" : "universities"}
                  </>
                ) : (
                  "Loading"
                )}
              </p>
              {activeChips.map((c) => (
                <button
                  key={`${c.key}:${c.value}`}
                  type="button"
                  onClick={() => toggle(c.key, c.value)}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card pl-2.5 pr-1.5 text-[12.5px] text-foreground transition-colors hover:border-foreground/30"
                  aria-label={`Remove filter ${c.label}`}
                >
                  {c.label}
                  <X className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                </button>
              ))}
              {filters.photos && (
                <button
                  type="button"
                  onClick={() => update((n) => n.delete("photos"))}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-card pl-2.5 pr-1.5 text-[12.5px] text-foreground transition-colors hover:border-foreground/30"
                  aria-label="Remove filter: with photographs"
                >
                  With photographs
                  <X className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                </button>
              )}
              {anyFilter && (
                <button type="button" onClick={clearAll} className="ml-1 inline-flex h-7 items-center gap-1.5 px-1 text-[12.5px] font-medium text-primary hover:underline">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                  Clear all
                </button>
              )}
            </div>

            <Shelf>
              {state.status === "loading" && Array.from({ length: 16 }, (_, i) => <UniCardSkeleton key={i} />)}
              {list && results.slice(0, shown).map((u) => <UniCard key={u.key} uni={u} />)}
            </Shelf>

            {state.status === "error" && (
              <div className="rounded-xl border border-border bg-card px-6 py-10">
                <p className="font-display text-lg font-semibold text-foreground">The list did not load.</p>
                <p className="mt-1 text-[14px] text-muted-foreground">Check your connection and try again.</p>
                <button
                  type="button"
                  onClick={state.retry}
                  className="mt-4 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-[14px] font-semibold text-primary-foreground active:scale-[0.98]"
                >
                  Try again
                </button>
              </div>
            )}

            {list && results.length === 0 && (
              <div className="rounded-xl border border-dashed border-border px-6 py-14">
                <p className="font-display text-lg font-semibold text-foreground">No universities match.</p>
                <p className="mt-1 max-w-[52ch] text-[14px] text-muted-foreground">
                  {q ? <>Nothing is called or located in &ldquo;{deferredQuery.trim()}&rdquo; with these filters. </> : null}
                  Remove a filter to widen the shelf.
                </p>
                <button
                  type="button"
                  onClick={clearAll}
                  className="mt-4 inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-[14px] font-medium text-foreground hover:bg-muted active:scale-[0.98]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden />
                  Clear all filters
                </button>
              </div>
            )}

            {list && results.length > shown && <div ref={sentinel} className="h-px" aria-hidden />}

            {list && results.length > 0 && (
              <p className="mt-10 text-[12.5px] text-muted-foreground">
                Photographs, logos and facts from{" "}
                <a href="https://www.wikidata.org" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                  Wikidata
                </a>{" "}
                and{" "}
                <a href="https://commons.wikimedia.org" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
                  Wikimedia Commons
                </a>
                , updated {state.status === "ready" ? state.atlas.built : ""}. A missing figure means the source does not have it.
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function Shelf({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))] sm:gap-4">{children}</div>;
}

/* ------------------------------------------------------------ filter panel */

type Facets = {
  region: Map<string, number>;
  country: Map<string, number>;
  group: Map<string, number>;
  allGroups: string[];
  allCountries: string[];
  qs: Map<string, number>;
  type: Map<string, number>;
  rate: Map<string, number>;
  size: Map<string, number>;
  founded: Map<string, number>;
};

function FacetLabel({ children }: { children: ReactNode }) {
  return <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{children}</h2>;
}

function Option({ on, count, onClick, children }: { on: boolean; count: number; onClick: () => void; children: ReactNode }) {
  const empty = count === 0 && !on;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={onClick}
      disabled={empty}
      className={cn(
        "group flex min-h-8 w-full items-center gap-2.5 rounded-md px-1.5 py-1 text-left text-[13.5px] transition-colors",
        empty ? "cursor-default text-muted-foreground/50" : "text-foreground hover:bg-muted",
      )}
    >
      <span
        className={cn(
          "flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
          on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card group-hover:border-foreground/40",
        )}
        aria-hidden
      >
        {on && <Check className="h-3 w-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{formatCount(count)}</span>
    </button>
  );
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-t border-border py-4 first:border-t-0 first:pt-1">
      <div className="mb-2 flex items-center justify-between gap-2">
        <FacetLabel>{title}</FacetLabel>
        {aside}
      </div>
      <div className="space-y-0.5">{children}</div>
    </section>
  );
}

function FilterPanel({
  filters,
  facets,
  toggle,
  setPhotos,
}: {
  filters: Filters;
  facets: Facets;
  toggle: (key: FacetKey, value: string) => void;
  setPhotos: (on: boolean) => void;
}) {
  const [countryQuery, setCountryQuery] = useState("");
  const [allCountries, setAllCountries] = useState(false);
  const cq = fold(countryQuery.trim());
  const countries = useMemo(() => {
    const picked = filters.sel.country;
    const pool = facets.allCountries.filter((c) => picked.includes(c) || (facets.country.get(c) ?? 0) > 0);
    const matching = cq ? pool.filter((c) => fold(c).includes(cq)) : pool;
    const sorted = [...matching].sort(
      (a, b) => Number(picked.includes(b)) - Number(picked.includes(a)) || (facets.country.get(b) ?? 0) - (facets.country.get(a) ?? 0) || a.localeCompare(b),
    );
    return cq || allCountries ? sorted : sorted.slice(0, 12);
  }, [facets, filters.sel.country, cq, allCountries]);
  const moreCountries = !cq && !allCountries && facets.allCountries.filter((c) => (facets.country.get(c) ?? 0) > 0).length > 12;

  const buckets = (key: FacetKey, list: Bucket[], counts: Map<string, number>) =>
    list.map((b) => (
      <Option key={b.id} on={filters.sel[key].includes(b.id)} count={counts.get(b.id) ?? 0} onClick={() => toggle(key, b.id)}>
        {b.label}
      </Option>
    ));

  return (
    <div>
      <section className="pb-4 pt-1">
        <button
          type="button"
          role="switch"
          aria-checked={filters.photos}
          onClick={() => setPhotos(!filters.photos)}
          className="flex min-h-9 w-full items-center justify-between gap-3 text-left text-[13.5px] font-medium text-foreground"
        >
          With campus photographs
          <span className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", filters.photos ? "bg-primary" : "bg-foreground/15")} aria-hidden>
            <span
              className={cn(
                "absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200",
                filters.photos && "translate-x-4",
              )}
            />
          </span>
        </button>
      </section>

      <Section title="Region">
        {REGIONS.map((r) => (
          <Option key={r} on={filters.sel.region.includes(r)} count={facets.region.get(r) ?? 0} onClick={() => toggle("region", r)}>
            {r}
          </Option>
        ))}
      </Section>

      <Section title="Country">
        <label className="relative mb-1.5 block">
          <span className="sr-only">Find a country</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={countryQuery}
            onChange={(e) => setCountryQuery(e.target.value)}
            placeholder="Find a country"
            className="h-8 w-full rounded-md border border-border bg-card pl-8 pr-2 text-[13px] outline-none placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
          />
        </label>
        {countries.map((c) => (
          <Option key={c} on={filters.sel.country.includes(c)} count={facets.country.get(c) ?? 0} onClick={() => toggle("country", c)}>
            {c}
          </Option>
        ))}
        {countries.length === 0 && <p className="px-1.5 py-1 text-[13px] text-muted-foreground">No country by that name here.</p>}
        {(moreCountries || allCountries) && !cq && (
          <button type="button" onClick={() => setAllCountries((v) => !v)} className="px-1.5 pt-1 text-[13px] font-medium text-primary hover:underline">
            {allCountries ? "Show fewer" : "Show every country"}
          </button>
        )}
      </Section>

      <Section title="QS World rank">{buckets("qs", RANKED, facets.qs)}</Section>
      <Section title="Type">{buckets("type", CONTROL, facets.type)}</Section>
      <Section title="Admission rate">{buckets("rate", RATE, facets.rate)}</Section>
      <Section title="Students">{buckets("size", SIZE, facets.size)}</Section>
      <Section title="Founded">{buckets("founded", ERA, facets.founded)}</Section>

      {facets.allGroups.length > 0 && (
        <Section title="Member of">
          {facets.allGroups.map((g) => (
            <Option key={g} on={filters.sel.group.includes(g)} count={facets.group.get(g) ?? 0} onClick={() => toggle("group", g)}>
              {g}
            </Option>
          ))}
        </Section>
      )}
    </div>
  );
}

function FilterSkeleton() {
  return (
    <div className="space-y-6 pt-1" aria-hidden>
      {[7, 6, 2, 4].map((n, i) => (
        <div key={i} className="space-y-2.5">
          <div className="h-3 w-20 animate-pulse rounded bg-muted" />
          {Array.from({ length: n }, (_, j) => (
            <div key={j} className="h-5 animate-pulse rounded bg-muted/70" />
          ))}
        </div>
      ))}
    </div>
  );
}
