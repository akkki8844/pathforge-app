import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Search, facets, sort and paging for a discovery page, kept in the URL.
 *
 * The same contract the Universities shelf has: every filter is a query
 * parameter, so the back button from an opened row returns to exactly the
 * list the student left and a filtered view can be shared. Facet counts are
 * computed against every other active filter, so a number next to an option
 * is always the number of rows that ticking it would show.
 */

export interface FacetDef<T> {
  /** URL key. Keep it short and stable; it is shared in links. */
  key: string;
  label: string;
  /** The values this row has for the facet. A row can have several. */
  values: (item: T) => string[];
  /** A fixed order for the options. Without one, options sort by count. */
  order?: string[];
  /** How many options to show before "Show all". */
  collapse?: number;
  /** Adds a find box above the options. */
  searchable?: boolean;
}

export interface SortDef<T> {
  key: string;
  label: string;
  compare: (a: T, b: T) => number;
}

export interface Chip {
  key: string;
  value: string;
  label: string;
}

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

export function useFaceted<T>({
  items,
  facets,
  sorts,
  text,
  pageSize = 24,
  extraFilter,
}: {
  items: T[] | null;
  facets: FacetDef<T>[];
  sorts: SortDef<T>[];
  /** Everything a search should match against. */
  text: (item: T) => string;
  pageSize?: number;
  /** A filter the page owns outside the facets, such as "only my schools". */
  extraFilter?: (item: T) => boolean;
}) {
  const [params, setParams] = useSearchParams();

  const update = useCallback(
    (mutate: (next: URLSearchParams) => void) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          mutate(next);
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // The box is local state so typing never waits on a URL write; the URL
  // follows the deferred value.
  const [query, setQueryState] = useState(() => params.get("q") ?? "");
  const deferredQuery = useDeferredValue(query);
  useEffect(() => {
    const q = deferredQuery.trim();
    if ((params.get("q") ?? "") === q) return;
    update((n) => (q ? n.set("q", q) : n.delete("q")));
    // Only the typed value drives this; reading params here would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferredQuery]);

  // Keyed on the facet parameters alone. Opening a row writes `open` to the
  // URL too, and that must not count as a new filter: it would rebuild the
  // results and drop the student back to the first page of a list they had
  // scrolled.
  const selKey = facets.map((f) => `${f.key}=${encodeURIComponent(params.get(f.key) ?? "")}`).join("&");
  const sel = useMemo(() => {
    const read = new URLSearchParams(selKey);
    const out: Record<string, string[]> = {};
    for (const f of facets) {
      out[f.key] = (read.get(f.key) ?? "")
        .split("~")
        .map((v) => v.trim())
        .filter(Boolean);
    }
    return out;
  }, [selKey, facets]);

  const sortKey = params.get("sort");
  const sort = sorts.find((s) => s.key === sortKey) ?? sorts[0];

  const toggle = useCallback(
    (key: string, value: string) =>
      update((n) => {
        const cur = (n.get(key) ?? "").split("~").filter(Boolean);
        const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
        if (next.length) n.set(key, next.join("~"));
        else n.delete(key);
      }),
    [update],
  );

  const setSort = useCallback(
    (key: string) => update((n) => (key === sorts[0]?.key ? n.delete("sort") : n.set("sort", key))),
    [update, sorts],
  );

  const clear = useCallback(() => {
    setQueryState("");
    update((n) => {
      n.delete("q");
      for (const f of facets) n.delete(f.key);
    });
  }, [update, facets]);

  // Values per row, worked out once per list rather than once per render.
  const indexed = useMemo(() => {
    if (!items) return null;
    return items.map((item) => ({
      item,
      hay: fold(text(item)),
      values: Object.fromEntries(facets.map((f) => [f.key, f.values(item)])) as Record<string, string[]>,
    }));
  }, [items, facets, text]);

  const tokens = useMemo(() => fold(deferredQuery.trim()).split(/\s+/).filter(Boolean), [deferredQuery]);

  const { results, counts } = useMemo(() => {
    const counts: Record<string, Map<string, number>> = Object.fromEntries(facets.map((f) => [f.key, new Map()]));
    if (!indexed) return { results: [] as T[], counts };
    const out: T[] = [];
    for (const row of indexed) {
      if (tokens.length && !tokens.every((t) => row.hay.includes(t))) continue;
      if (extraFilter && !extraFilter(row.item)) continue;
      // Which facets this row fails. A row that fails exactly one still
      // counts towards that facet's options: ticking one of them is what
      // would bring it in.
      let failed: string | null = null;
      let failures = 0;
      for (const f of facets) {
        const picked = sel[f.key];
        if (picked.length && !row.values[f.key].some((v) => picked.includes(v))) {
          failures++;
          failed = f.key;
          if (failures > 1) break;
        }
      }
      if (failures > 1) continue;
      for (const f of facets) {
        if (failures === 1 && failed !== f.key) continue;
        const m = counts[f.key];
        for (const v of row.values[f.key]) m.set(v, (m.get(v) ?? 0) + 1);
      }
      if (failures === 0) out.push(row.item);
    }
    out.sort(sort.compare);
    return { results: out, counts };
  }, [indexed, tokens, sel, facets, sort, extraFilter]);

  // Every value a facet can take, in display order. Counted over the whole
  // list so an option does not vanish when another filter zeroes it.
  const options = useMemo(() => {
    const out: Record<string, string[]> = {};
    if (!indexed) return out;
    for (const f of facets) {
      const total = new Map<string, number>();
      for (const row of indexed) for (const v of row.values[f.key]) total.set(v, (total.get(v) ?? 0) + 1);
      out[f.key] = f.order
        ? f.order.filter((v) => total.has(v))
        : [...total.keys()].sort((a, b) => (total.get(b) ?? 0) - (total.get(a) ?? 0) || a.localeCompare(b));
    }
    return out;
  }, [indexed, facets]);

  const chips = useMemo(() => {
    const out: Chip[] = [];
    for (const f of facets) for (const v of sel[f.key]) out.push({ key: f.key, value: v, label: v });
    return out;
  }, [facets, sel]);

  // Paging: a page at a time, the next one when the sentinel comes into view.
  const [shown, setShown] = useState(pageSize);
  useEffect(() => setShown(pageSize), [results, pageSize]);
  const sentinel = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || results.length <= shown) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setShown((n) => n + pageSize);
      },
      { rootMargin: "800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [results.length, shown, pageSize]);

  const open = params.get("open");
  const setOpen = useCallback(
    (id: string | null) => update((n) => (id ? n.set("open", id) : n.delete("open"))),
    [update],
  );

  return {
    params,
    update,
    query,
    setQuery: setQueryState,
    sel,
    toggle,
    clear,
    sort,
    setSort,
    results,
    counts,
    options,
    chips,
    anyFilter: chips.length > 0 || !!deferredQuery.trim(),
    shown,
    sentinel,
    open,
    setOpen,
  };
}

export type Faceted<T> = ReturnType<typeof useFaceted<T>>;
