import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { ArrowUpRight, Check, ChevronLeft, RotateCcw, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { EASE_OUT_EXPO } from "@/lib/motion";
import { discoveryPhoto, type DiscoverySurface } from "@/lib/discovery/surfaces";
import type { FieldPhoto } from "@/lib/discovery/photos";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FacetDef, Faceted, SortDef } from "./useFaceted";

/*
 * The parts every discovery page is built from.
 *
 * The pages share one frame with the Universities shelf, because that is the
 * page students already know how to use: search and sort across the top,
 * filters with live counts down the left, the shelf on the right, and a row
 * that opens in place instead of sending them away. What changes from page to
 * page is the card and the detail, never where the controls are.
 *
 * Type: Sora (font-display) for anything that is a name or a figure, Plus
 * Jakarta Sans for everything that is read. One radius scale: 22px for the
 * hero, 16px for cards, 8px for controls.
 */

/* -------------------------------------------------------------------- hero */

export interface HeroStat {
  value: string;
  label: string;
}

/**
 * The same photograph the dashboard card carries, so opening a card reads as
 * the card growing rather than as a new page. The figures under the title are
 * live counts of what the page holds; a figure that is not real is not shown.
 */
export function ExploreHero({
  surface,
  title,
  lede,
  stats,
}: {
  surface: DiscoverySurface;
  title?: string;
  lede?: string;
  /** A null entry is a figure still loading; a null list is the whole row loading. */
  stats: (HeroStat | null)[] | null;
}) {
  const pick = discoveryPhoto(surface);
  const reduce = useReducedMotion();
  const rise = (i: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 14 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.5, ease: EASE_OUT_EXPO, delay: 0.06 + i * 0.06 },
        };

  return (
    <header className="relative isolate overflow-hidden rounded-[22px] bg-[#131a2c] text-white">
      {pick && (
        <motion.img
          src={pick.src}
          srcSet={pick.srcSet}
          sizes="100vw"
          alt=""
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          initial={reduce ? false : { scale: 1.06 }}
          animate={{ scale: 1 }}
          transition={{ duration: 1.4, ease: EASE_OUT_EXPO }}
          className="absolute inset-0 -z-10 h-full w-full object-cover brightness-[0.94] saturate-[0.9]"
        />
      )}
      <span className="absolute inset-0 -z-10 bg-[rgba(6,12,26,0.5)]" aria-hidden />
      <span
        className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(4,9,20,0.78),rgba(4,9,20,0.18)_62%,transparent)]"
        aria-hidden
      />

      <div className="flex min-h-[17rem] flex-col p-5 sm:min-h-[19rem] sm:p-8 lg:p-10 [text-shadow:0_1px_3px_rgba(3,9,23,0.55)]">
        <Link
          to="/dashboard"
          className="inline-flex w-fit items-center gap-1 rounded-md text-[12.5px] font-medium text-white/75 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
          Discover
        </Link>

        <div className="mt-auto pt-10">
          <motion.h1
            {...rise(0)}
            className="font-display text-[2.5rem] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[3.25rem] lg:text-[3.75rem]"
          >
            {title ?? surface.title}
          </motion.h1>
          <motion.p {...rise(1)} className="mt-3 max-w-[58ch] text-[15px] leading-relaxed text-white/85 sm:text-[16px]">
            {lede ?? surface.purpose}
          </motion.p>

          <motion.dl {...rise(2)} className="mt-7 grid grid-cols-2 gap-x-6 gap-y-4 sm:flex sm:flex-wrap sm:gap-x-12">
            {(stats ?? [null, null, null]).map((s, i) =>
              s ? (
                <div key={i} className="min-w-0">
                  <dd className="font-display text-[1.6rem] font-semibold leading-none tracking-[-0.03em] tabular-nums sm:text-[1.9rem]">
                    {s.value}
                  </dd>
                  <dt className="mt-1.5 text-[12.5px] leading-snug text-white/70">{s.label}</dt>
                </div>
              ) : (
                <div key={i} aria-hidden>
                  <span className="block h-7 w-20 animate-pulse rounded-md bg-white/15" />
                  <span className="mt-2 block h-3 w-28 animate-pulse rounded bg-white/10" />
                </div>
              ),
            )}
          </motion.dl>
        </div>
      </div>

      {pick?.name && (
        <span className="absolute bottom-3 right-4 hidden text-[11px] text-white/50 sm:block">{pick.name}</span>
      )}
    </header>
  );
}

/* ----------------------------------------------------------------- toolbar */

export function Toolbar<T>({
  f,
  sorts,
  placeholder,
  panel,
  label,
  children,
}: {
  f: Faceted<T>;
  sorts: SortDef<T>[];
  placeholder: string;
  /** The filter panel, shown in a sheet below the large breakpoint. */
  panel: ReactNode;
  /** What the search is over, for screen readers. */
  label: string;
  /** Anything the page puts beside the search, such as an income picker. */
  children?: ReactNode;
}) {
  const sortSelect = (className: string) => (
    <Select value={f.sort.key} onValueChange={f.setSort}>
      <SelectTrigger className={className} aria-label="Sort">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {sorts.map((s) => (
          <SelectItem key={s.key} value={s.key}>
            {s.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className="mt-6 flex flex-col gap-3 border-b border-border pb-5">
      <div className="flex w-full items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{label}</span>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={f.query}
            onChange={(e) => f.setQuery(e.target.value)}
            placeholder={placeholder}
            className="h-11 w-full rounded-lg border border-border bg-card pl-10 pr-3 text-[14.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
          />
        </label>
        {sortSelect("h-11 w-[13.5rem] shrink-0 rounded-lg bg-card max-sm:hidden")}
        <Sheet>
          <SheetTrigger asChild>
            <button
              type="button"
              className="aq-btn aq-gloss aq-white inline-flex h-11 shrink-0 items-center gap-2 rounded-full px-3.5 text-[14px] font-medium text-foreground lg:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden />
              Filters
              {f.chips.length > 0 && (
                <span className="rounded-md bg-primary px-1.5 text-[11.5px] font-semibold tabular-nums text-primary-foreground">
                  {f.chips.length}
                </span>
              )}
            </button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[min(22rem,92vw)] overflow-y-auto p-0">
            <SheetHeader className="border-b border-border px-5 py-4">
              <SheetTitle className="text-left">Filters</SheetTitle>
              <SheetDescription className="sr-only">Narrow the list. Counts update as you choose.</SheetDescription>
            </SheetHeader>
            <div className="px-5 pb-8">
              <div className="pt-4 sm:hidden">
                <FacetLabel>Sort</FacetLabel>
                {sortSelect("mt-2 h-10 rounded-lg")}
              </div>
              {panel}
            </div>
          </SheetContent>
        </Sheet>
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------ filter panel */

export function FacetLabel({ children }: { children: ReactNode }) {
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
      <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{count.toLocaleString("en-US")}</span>
    </button>
  );
}

function FacetSection<T>({ f, def }: { f: Faceted<T>; def: FacetDef<T> }) {
  const [find, setFind] = useState("");
  const [all, setAll] = useState(false);
  const picked = f.sel[def.key];
  const counts = f.counts[def.key];
  const values = useMemo(() => {
    const pool = f.options[def.key] ?? [];
    const q = find.trim().toLowerCase();
    const matching = q ? pool.filter((v) => v.toLowerCase().includes(q)) : pool;
    // Ticked options first, so a choice never scrolls out of the collapsed list.
    return [...matching].sort((a, b) => Number(picked.includes(b)) - Number(picked.includes(a)));
  }, [f.options, def.key, find, picked]);
  const limit = def.collapse ?? 8;
  const visible = find || all ? values : values.slice(0, limit);
  if ((f.options[def.key] ?? []).length < 2) return null;

  return (
    <section className="border-t border-border py-4 first:border-t-0 first:pt-1">
      <div className="mb-2">
        <FacetLabel>{def.label}</FacetLabel>
      </div>
      {def.searchable && (
        <label className="relative mb-1.5 block">
          <span className="sr-only">Find in {def.label}</span>
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder={`Find ${def.label.toLowerCase()}`}
            className="h-8 w-full rounded-md border border-border bg-card pl-8 pr-2 text-[13px] outline-none placeholder:text-muted-foreground focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
          />
        </label>
      )}
      <div className="space-y-0.5">
        {visible.map((v) => (
          <Option key={v} on={picked.includes(v)} count={counts.get(v) ?? 0} onClick={() => f.toggle(def.key, v)}>
            {v}
          </Option>
        ))}
        {visible.length === 0 && <p className="px-1.5 py-1 text-[13px] text-muted-foreground">Nothing by that name.</p>}
      </div>
      {!find && values.length > limit && (
        <button type="button" onClick={() => setAll((v) => !v)} className="px-1.5 pt-1 text-[13px] font-medium text-primary hover:underline">
          {all ? "Show fewer" : `Show all ${values.length}`}
        </button>
      )}
    </section>
  );
}

export function FacetPanel<T>({ f, facets, top }: { f: Faceted<T>; facets: FacetDef<T>[]; top?: ReactNode }) {
  return (
    <div>
      {top}
      {facets.map((def) => (
        <FacetSection key={def.key} f={f} def={def} />
      ))}
    </div>
  );
}

/** A switch row for a filter the page owns, such as "only my schools". */
export function SwitchRow({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <section className="pb-4 pt-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => onChange(!on)}
        className="flex min-h-9 w-full items-center justify-between gap-3 text-left text-[13.5px] font-medium text-foreground"
      >
        {children}
        <span className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors", on ? "bg-primary" : "bg-foreground/15")} aria-hidden>
          <span
            className={cn(
              "absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200",
              on && "translate-x-4",
            )}
          />
        </span>
      </button>
    </section>
  );
}

export function FilterSkeleton() {
  return (
    <div className="space-y-6 pt-1" aria-hidden>
      {[6, 3, 3, 4].map((n, i) => (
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

/* ------------------------------------------------------------------ layout */

/** Filters on the left from the large breakpoint, the results beside them. */
export function Body({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[15.5rem_minmax(0,1fr)] xl:gap-8">
      <aside className="hidden lg:block" aria-label="Filters">
        <div className="sticky top-20 max-h-[calc(100svh-6rem)] overflow-y-auto overscroll-contain pb-6 pr-2 [scrollbar-width:thin]">
          {panel}
        </div>
      </aside>
      <section aria-label="Results" className="min-w-0">
        {children}
      </section>
    </div>
  );
}

export function ResultsBar<T>({ f, loaded, one, many }: { f: Faceted<T>; loaded: boolean; one: string; many: string }) {
  const n = f.results.length;
  return (
    <div className="mb-4 flex min-h-8 flex-wrap items-center gap-2">
      <p className="mr-1 text-[13.5px] text-muted-foreground" aria-live="polite">
        {loaded ? (
          <>
            <span className="font-semibold tabular-nums text-foreground">{n.toLocaleString("en-US")}</span> {n === 1 ? one : many}
          </>
        ) : (
          "Loading"
        )}
      </p>
      {f.chips.map((c) => (
        <button
          key={`${c.key}:${c.value}`}
          type="button"
          onClick={() => f.toggle(c.key, c.value)}
          className="aq-btn aq-gloss aq-white inline-flex h-7 items-center gap-1 rounded-full pl-2.5 pr-1.5 text-[12.5px] text-foreground"
          aria-label={`Remove filter ${c.label}`}
        >
          {c.label}
          <X className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        </button>
      ))}
      {f.anyFilter && (
        <button type="button" onClick={f.clear} className="ml-1 inline-flex h-7 items-center gap-1.5 px-1 text-[12.5px] font-medium text-primary hover:underline">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          Clear all
        </button>
      )}
    </div>
  );
}

export function Shelf({ children, min = "18rem" }: { children: ReactNode; min?: string }) {
  return (
    <div
      className="grid gap-3 sm:gap-4"
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${min}), 1fr))` }}
    >
      {children}
    </div>
  );
}

/**
 * A card rising into place. Only the first screenful is staggered: anything
 * appended by scrolling arrives at once, because a list that keeps animating
 * under the reader's thumb is a list that feels slow.
 */
export function Rise({ i, children, className, as = "div" }: { i: number; children: ReactNode; className?: string; as?: "div" | "li" }) {
  const reduce = useReducedMotion();
  if (reduce || i >= 12) {
    const Plain = as;
    return <Plain className={className}>{children}</Plain>;
  }
  const Moving = as === "li" ? motion.li : motion.div;
  return (
    <Moving
      className={className}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: EASE_OUT_EXPO, delay: i * 0.035 }}
    >
      {children}
    </Moving>
  );
}

/** The card frame. A button, because it opens the row in place. */
export const CARD =
  "group relative flex h-full w-full flex-col rounded-2xl border border-border bg-card p-5 text-left " +
  "shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-[border-color,box-shadow,transform] duration-200 ease-out " +
  "hover:-translate-y-0.5 hover:border-foreground/20 hover:shadow-[0_14px_34px_-20px_rgba(15,23,42,0.45)] " +
  "active:translate-y-0 active:scale-[0.995] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * The photograph across the top of a card. It bleeds to the card's edge, so
 * it cancels the card's padding, and it is decorative: the title under it says
 * what the card is.
 */
export function CardPhoto({ photo, className }: { photo: FieldPhoto; className?: string }) {
  return (
    <div className={cn("relative -mx-5 -mt-5 mb-4 aspect-[2/1] overflow-hidden rounded-t-2xl bg-muted", className)} aria-hidden>
      <img
        src={photo.src}
        srcSet={photo.srcSet}
        sizes="(min-width: 1280px) 22rem, (min-width: 640px) 32vw, 92vw"
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
      />
      <span className="pointer-events-none absolute inset-0 rounded-t-2xl ring-1 ring-inset ring-black/5" />
    </div>
  );
}

/** The same photograph, across the top of an opened sheet, with where it came from. */
export function DetailPhoto({ photo }: { photo: FieldPhoto }) {
  const c = photo.credit;
  return (
    <figure className="relative">
      <div className="aspect-[16/9] w-full overflow-hidden bg-muted">
        <img
          src={photo.src}
          srcSet={photo.srcSet}
          sizes="36rem"
          alt=""
          decoding="async"
          draggable={false}
          className="h-full w-full object-cover"
        />
      </div>
      {c && (
        <figcaption className="px-6 pt-2 text-[11px] leading-snug text-muted-foreground sm:px-8">
          {c.page ? (
            <a href={c.page} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
              {c.source}
            </a>
          ) : (
            c.source
          )}
          {" - public domain"}
        </figcaption>
      )}
    </figure>
  );
}

export function CardSkeleton({ tall = false, photo = false }: { tall?: boolean; photo?: boolean }) {
  return (
    <div
      className={cn("overflow-hidden rounded-2xl border border-border bg-card p-5", photo ? "h-[22rem]" : tall ? "h-[15.5rem]" : "h-[13.5rem]")}
      aria-hidden
    >
      {photo && <div className="-mx-5 -mt-5 mb-4 aspect-[2/1] animate-pulse bg-muted" />}
      <div className="h-3 w-24 animate-pulse rounded bg-muted" />
      <div className="mt-4 h-5 w-3/4 animate-pulse rounded bg-muted" />
      <div className="mt-3 h-3 w-full animate-pulse rounded bg-muted/70" />
      <div className="mt-2 h-3 w-2/3 animate-pulse rounded bg-muted/70" />
    </div>
  );
}

export function Empty<T>({ f, what }: { f: Faceted<T>; what: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border px-6 py-14">
      <p className="font-display text-lg font-semibold text-foreground">No {what} match.</p>
      <p className="mt-1 max-w-[52ch] text-[14px] text-muted-foreground">
        {f.query.trim() ? <>Nothing matches &ldquo;{f.query.trim()}&rdquo; with these filters. </> : null}
        Remove a filter to widen the list.
      </p>
      <button
        type="button"
        onClick={f.clear}
        className="aq-btn aq-gloss aq-white mt-4 inline-flex h-10 items-center gap-2 rounded-full px-4 text-[14px] font-medium text-foreground"
      >
        <RotateCcw className="h-4 w-4" aria-hidden />
        Clear all filters
      </button>
    </div>
  );
}

export function LoadError({ retry }: { retry: () => void }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-6 py-10">
      <p className="font-display text-lg font-semibold text-foreground">The list did not load.</p>
      <p className="mt-1 text-[14px] text-muted-foreground">Check your connection and try again.</p>
      <button
        type="button"
        onClick={retry}
        className="aq-btn aq-gloss aq-blue mt-4 inline-flex h-10 items-center rounded-full px-4 text-[14px] font-semibold"
      >
        Try again
      </button>
    </div>
  );
}

export function SourceNote({ children }: { children: ReactNode }) {
  return <p className="mt-10 max-w-[80ch] text-[12.5px] leading-relaxed text-muted-foreground">{children}</p>;
}

/* ------------------------------------------------------------ small marks */

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("block truncate text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground", className)}>
      {children}
    </span>
  );
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-md px-2 text-[11.5px] font-medium",
        tone === "accent" ? "bg-primary/10 text-primary" : "bg-muted text-foreground/80",
      )}
    >
      {children}
    </span>
  );
}

/** Three steps, filled to the level. Beginner, intermediate, advanced. */
export function Steps({ value, of = 3, label }: { value: number; of?: number; label: string }) {
  return (
    <span className="inline-flex items-end gap-[3px]" role="img" aria-label={label}>
      {Array.from({ length: of }, (_, i) => (
        <span
          key={i}
          className={cn("w-[5px] rounded-[1.5px]", i < value ? "bg-primary" : "bg-foreground/15")}
          style={{ height: 6 + i * 4 }}
        />
      ))}
    </span>
  );
}

/** A ten-segment rating, for Pathforge's own judgements. */
export function Segments({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex gap-1" role="img" aria-label={`${label}: ${value} of 10`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < value ? "bg-primary" : "bg-foreground/10")} />
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ detail */

/**
 * A row, opened. A sheet from the right on wide screens and the full width on
 * a phone, so the list stays where the student left it underneath.
 */
export function Detail({
  open,
  onClose,
  eyebrow,
  title,
  description,
  media,
  children,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  eyebrow: ReactNode;
  title: string;
  description?: string;
  /** Optional picture above the title. */
  media?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
}) {
  // The sheet is opened from the URL, not from a Radix trigger, so Radix has
  // nothing to hand focus back to on close. Remember what had it - the card
  // that was clicked or pressed - and return it there, so a keyboard user is
  // back where they were in the list.
  const returnTo = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (open) returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }, [open]);

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        onCloseAutoFocus={(e) => {
          const el = returnTo.current;
          if (el && el.isConnected && el !== document.body) {
            e.preventDefault();
            el.focus({ preventScroll: true });
          }
        }}
        side="right"
        className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[36rem] [&>button:last-child]:rounded-full [&>button:last-child]:bg-background/85 [&>button:last-child]:p-1.5 [&>button:last-child]:opacity-100 [&>button:last-child]:shadow-sm [&>button:last-child:not(:focus-visible)]:ring-0 [&>button:last-child:not(:focus-visible)]:ring-offset-0"
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {media}
          <div className="px-6 pb-8 pt-6 sm:px-8">
            <div className="pr-8 text-[11.5px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">{eyebrow}</div>
            <SheetTitle className="mt-2 font-display text-[1.65rem] font-semibold leading-[1.12] tracking-[-0.025em] text-foreground sm:text-[1.9rem]">
              {title}
            </SheetTitle>
            {description ? (
              <SheetDescription className="mt-3 text-[15px] leading-relaxed text-foreground/80">{description}</SheetDescription>
            ) : (
              <SheetDescription className="sr-only">{title}</SheetDescription>
            )}
            <div className="mt-7 space-y-8">{children}</div>
          </div>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border bg-background px-6 py-4 sm:px-8">{actions}</div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function DetailSection({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Label over value, in a grid of two or three. */
export function Facts({ items }: { items: { label: string; value: ReactNode; hint?: string }[] }) {
  // The hairlines are the grid's own background showing through a 1px gap,
  // so a short last row needs blank cells or it shows a grey block. Two
  // columns on a phone and three from `sm` want different numbers of them.
  const phone = items.length % 2;
  const wide = (3 - (items.length % 3)) % 3;
  const fillers = Math.max(phone, wide);
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3">
      {items.map((it) => (
        <div key={it.label} className="bg-card px-4 py-3.5">
          <dt className="text-[12px] text-muted-foreground">{it.label}</dt>
          <dd className="mt-1 font-display text-[1.05rem] font-semibold tracking-[-0.01em] tabular-nums text-foreground">{it.value}</dd>
          {it.hint && <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground">{it.hint}</p>}
        </div>
      ))}
      {Array.from({ length: fillers }, (_, k) => (
        <div
          key={`filler-${k}`}
          className={cn("bg-card", k < phone ? "block" : "hidden", k < wide ? "sm:block" : "sm:hidden")}
          aria-hidden
        />
      ))}
    </dl>
  );
}

export function ActionLink({ href, to, children, primary = false }: { href?: string; to?: string; children: ReactNode; primary?: boolean }) {
  const cls = cn(
    "inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-[14px] font-medium transition-colors active:scale-[0.98]",
    primary ? "bg-primary text-primary-foreground hover:bg-primary/90" : "border border-border bg-card text-foreground hover:bg-muted",
  );
  if (to) {
    return (
      <Link to={to} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cls}>
      {children}
      <ArrowUpRight className="h-4 w-4 opacity-70" aria-hidden />
    </a>
  );
}

/** Opens the advisor with the question already asked. */
export function AskAdvisor({ prompt }: { prompt: string }) {
  return (
    <Link
      to={`/advisor?prompt=${encodeURIComponent(prompt)}`}
      className="aq-btn inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.98]"
    >
      <Sparkles className="h-4 w-4 text-primary" aria-hidden />
      Ask the advisor
    </Link>
  );
}

/** A chip that links somewhere in the app. */
export function LinkChip({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="aq-btn aq-gloss aq-white inline-flex h-8 items-center rounded-full px-3 text-[13px] font-medium text-foreground"
    >
      {children}
    </Link>
  );
}
