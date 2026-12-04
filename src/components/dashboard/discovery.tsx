import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion, useInView } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { loadAtlas } from "@/lib/universityAtlas";
import { preloadRoute } from "@/lib/routePreload";
import { DISCOVERY_SUMMARY } from "@/data/discoverySummary";
import { majorPhotoByName } from "@/lib/discovery/photos";
import { useRoutineTasks } from "@/hooks/routine/useRoutineData";
import { cycleLabel, shortDate, summarizeTasks } from "@/lib/aidPath";
import {
  DISCOVERY_ORDER,
  DISCOVERY_SURFACES,
  discoveryPhoto,
  figureFor,
  useDiscovery,
  useNearViewport,
  type DiscoveryCounts,
  type DiscoveryId,
  type DiscoverySample,
  type DiscoverySamples,
  type DiscoverySurface,
} from "@/lib/discovery/surfaces";

/**
 * Discover: the band of the dashboard that is about the world rather than
 * about this student's own file.
 *
 * Most cards are light, like the board above them: a photograph set into the
 * card with a hairline of card around it, then the figure and a few real rows
 * from the catalogue - the competitions themselves, the careers a major leads
 * to and what they pay, what a year of college costs at each income. Two cards
 * (Research and Universities) are the photograph edge to edge, which is what
 * keeps ten cards from reading as one component ten times.
 *
 * A card in a wide slot puts its photograph beside its content; in a narrow one
 * the photograph sits on top. Students can rearrange the band, so a card only
 * ever knows the width of the slot it is in, never which slot that is.
 */

const EASE = [0.16, 1, 0.3, 1] as const;

/** The two cards drawn as the photograph edge to edge. */
const IMMERSIVE = new Set<DiscoveryId>(["universities", "research"]);

/** The colour each photograph averages to, shown while it loads. */
const TINT: Record<string, string> = {
  programs: "#5f99a4",
  careers: "#635261",
  competitions: "#28714a",
  summer: "#747e77",
  internships: "#81807e",
  research: "#222431",
  essays: "#968f8b",
  aid: "#37241b",
  foryou: "#8c8382",
};

const money = (n: number) => (n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${n}`);
const growthText = (g: number) => `${g > 0 ? "+" : g < 0 ? "-" : ""}${Math.abs(g).toFixed(1).replace(/\.0$/, "")}%`;

/* ------------------------------------------------------------------ pieces */

/**
 * True once a chart has scrolled into view. Read from the chart's own box
 * rather than from each bar: a bar starts at zero size, and a zero-size
 * element never counts as being in view, so it would never grow.
 */
function useSeen() {
  const ref = useRef<HTMLDivElement | null>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  return [ref, seen] as const;
}

function Photo({
  surface,
  sizes,
  className,
}: {
  surface: DiscoverySurface;
  sizes: string;
  className?: string;
}) {
  const pic = discoveryPhoto(surface);
  return (
    <div
      className={cn("relative overflow-hidden", className)}
      style={{ backgroundColor: (surface.photo && TINT[surface.photo]) || "#1b2233" }}
    >
      {pic && (
        <img
          src={pic.src}
          srcSet={pic.srcSet}
          sizes={sizes}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-900 ease-entrance group-hover:scale-[1.035] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      )}
    </div>
  );
}

/** The card's name and the arrow that says it is a link. */
function Head({ surface, light }: { surface: DiscoverySurface; light?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3
        className={cn(
          "truncate text-[15px] font-semibold tracking-[-0.01em]",
          light ? "text-white" : "text-foreground",
        )}
      >
        {surface.title}
      </h3>
      <span
        aria-hidden
        className={cn(
          "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5",
          light
            ? "bg-white/15 text-white backdrop-blur-sm group-hover:bg-white group-hover:text-black"
            : "bg-muted text-muted-foreground group-hover:bg-foreground group-hover:text-background",
        )}
      >
        <ArrowUpRight className="h-3.5 w-3.5" />
      </span>
    </div>
  );
}

/**
 * The figure and what it counts, on one line. `null` is a count still on its
 * way, drawn as a short rule rather than a number that is about to change.
 */
function Figure({ value, label, light, size = "md" }: { value: string | null; label: string; light?: boolean; size?: "md" | "lg" }) {
  return (
    <p className={cn("flex flex-wrap items-baseline gap-x-2 gap-y-1", light ? "text-white" : "text-foreground")}>
      {value === null ? (
        <span
          aria-hidden
          className={cn(
            "inline-block animate-pulse rounded-md",
            size === "lg" ? "h-9 w-24" : "h-7 w-16",
            light ? "bg-white/20" : "bg-muted",
          )}
        />
      ) : (
        <span
          className={cn(
            "font-semibold leading-none tracking-[-0.035em] tabular-nums",
            size === "lg" ? "text-[clamp(2.25rem,3.6vw,3rem)]" : "text-[30px]",
          )}
        >
          {value}
        </span>
      )}
      <span className={cn("text-[13px] leading-snug", light ? "text-white/80" : "text-muted-foreground")}>{label}</span>
    </p>
  );
}

/** Named rows out of the catalogue. Placeholder bars until they land. */
function Rows({ rows, light, max = 3 }: { rows: DiscoverySample[]; light?: boolean; max?: number }) {
  const line = light ? "border-white/20" : "border-border";
  if (rows.length === 0) {
    return (
      <ul aria-hidden className="space-y-3 pt-1">
        {Array.from({ length: max }, (_, i) => (
          <li key={i} className={cn("h-3.5 animate-pulse rounded", light ? "bg-white/15" : "bg-muted")} style={{ width: `${82 - i * 14}%` }} />
        ))}
      </ul>
    );
  }
  return (
    <ul>
      {rows.slice(0, max).map((r) => (
        <li key={r.name} className={cn("flex items-baseline justify-between gap-4 border-t py-2.5 first:border-t-0 first:pt-0 last:pb-0", line)}>
          <span className={cn("min-w-0 truncate text-[13.5px]", light ? "text-white" : "text-foreground")}>{r.name}</span>
          <span className={cn("shrink-0 text-[12px]", light ? "text-white/70" : "text-muted-foreground")}>{r.note}</span>
        </li>
      ))}
    </ul>
  );
}

/** Small print at the foot of a card: where the figures come from. */
function Source({ children }: { children: ReactNode }) {
  return <p className="text-[11.5px] leading-snug text-muted-foreground/80">{children}</p>;
}

/* ------------------------------------------------------------------ shells */

function useWarm(surface: DiscoverySurface, onWarm?: () => void) {
  return () => {
    preloadRoute(surface.route);
    onWarm?.();
  };
}

const linkBase =
  "group relative flex h-full w-full overflow-hidden rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * The light card: the photograph set into the card, the content beside it in
 * a wide slot or under it in a narrow one.
 */
function PhotoCard({
  surface,
  wide,
  imageHeight = "h-40",
  children,
}: {
  surface: DiscoverySurface;
  wide: boolean;
  /** Height of the photograph when it sits on top. */
  imageHeight?: string;
  children: ReactNode;
}) {
  const warm = useWarm(surface);
  return (
    <Link
      to={surface.route}
      draggable={false}
      onMouseEnter={warm}
      onFocus={warm}
      onTouchStart={warm}
      aria-label={`${surface.title}: ${surface.action}`}
      className={cn(
        linkBase,
        "flex-col border border-border bg-card p-1.5 shadow-[0_1px_2px_hsl(var(--foreground)/0.04)] transition-[box-shadow,border-color] duration-300 hover:border-foreground/15 hover:shadow-[0_18px_40px_-24px_hsl(var(--foreground)/0.35)]",
        wide && "sm:flex-row",
      )}
    >
      <Photo
        surface={surface}
        sizes={wide ? "(min-width: 1024px) 26vw, (min-width: 640px) 45vw, 100vw" : "(min-width: 1024px) 34vw, 100vw"}
        className={cn("shrink-0 rounded-[11px]", imageHeight, wide && "sm:h-auto sm:w-[44%]")}
      />
      <div className={cn("flex min-w-0 flex-1 flex-col gap-4 px-3.5 pb-3.5 pt-4", wide && "sm:px-6 sm:py-5")}>
        <Head surface={surface} />
        {children}
      </div>
    </Link>
  );
}

/** The photograph edge to edge, with the type over its darker lower half. */
function ImmersiveCard({
  surface,
  onWarm,
  children,
}: {
  surface: DiscoverySurface;
  onWarm?: () => void;
  children: ReactNode;
}) {
  const warm = useWarm(surface, onWarm);
  return (
    <Link
      to={surface.route}
      draggable={false}
      onMouseEnter={warm}
      onFocus={warm}
      onTouchStart={warm}
      aria-label={`${surface.title}: ${surface.action}`}
      className={cn(linkBase, "isolate flex-col bg-[#11151f] text-white ring-1 ring-inset ring-white/10")}
    >
      <Photo surface={surface} sizes="(min-width: 1024px) 58vw, 100vw" className="absolute inset-0 -z-10" />
      <span
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(6,10,20,0.45)_0%,rgba(6,10,20,0)_32%,rgba(6,10,20,0.15)_52%,rgba(6,10,20,0.82)_100%)]"
      />
      <div className="flex h-full flex-col p-5 sm:p-6 [text-shadow:0_1px_2px_rgba(0,0,0,0.35)]">
        <Head surface={surface} light />
        <div className="mt-auto flex flex-col gap-4 pt-10">{children}</div>
      </div>
    </Link>
  );
}

/* ---------------------------------------------------------------- contents */

/** Programs: how the fields of study divide, and the ones next to yours. */
function ProgramsBody({ counts, samples, major }: { counts: DiscoveryCounts; samples: DiscoverySamples; major?: string }) {
  const areas = samples.programAreas;
  const total = areas.reduce((n, a) => n + a.count, 0);
  const [ref, seen] = useSeen();
  return (
    <>
      <Figure value={figureFor("programs", counts)} label={DISCOVERY_SURFACES.programs.blurb} size="lg" />
      <div ref={ref} className="mt-auto space-y-3">
        {total > 0 ? (
          <>
            <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {areas.map((a, i) => (
                <motion.span
                  key={a.name}
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(a.count / total) * 100}%`, opacity: 1 - i * 0.12, originX: 0 }}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: seen ? 1 : 0 }}
                  transition={{ duration: 0.8, ease: EASE, delay: 0.1 + i * 0.05 }}
                />
              ))}
            </div>
            <ul className="grid grid-cols-2 gap-x-5 gap-y-1.5">
              {areas.slice(0, 6).map((a, i) => (
                <li key={a.name} className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
                  <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" style={{ opacity: 1 - i * 0.12 }} />
                  <span className="truncate text-foreground">{a.name}</span>
                  <span className="ml-auto tabular-nums">{a.count}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div aria-hidden className="h-[74px] animate-pulse rounded-lg bg-muted" />
        )}
        {major && samples.related.length > 0 && (
          <div className="border-t border-border pt-3">
            <p className="mb-2 text-[12px] text-muted-foreground">Next to {major}</p>
            <ul className="grid grid-cols-3 gap-2.5">
              {samples.related.slice(0, 3).map((name) => {
                const photo = majorPhotoByName(name);
                return (
                  <li key={name} className="min-w-0">
                    <div className="aspect-[5/3] overflow-hidden rounded-lg bg-muted" aria-hidden>
                      {photo && (
                        <img src={photo.src} alt="" loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" />
                      )}
                    </div>
                    <span className="mt-1.5 block truncate text-[12px] text-foreground">{name}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}

/** Careers: what the student's major leads to, and what it pays. */
function CareersBody({ counts, major }: { counts: DiscoveryCounts; major?: string }) {
  const S = DISCOVERY_SUMMARY.careers;
  const mine = major ? S.byMajor[major] : undefined;
  const list = mine?.length ? mine : S.growing;
  // The bar draws whatever the list is ordered by: pay for a major's best-paid
  // careers, growth for the fastest-growing ones.
  const byPay = !!mine?.length;
  const measure = (c: { wage: number; growth: number }) => (byPay ? c.wage : Math.max(c.growth, 0));
  const top = Math.max(...list.map(measure), 1);
  const [ref, seen] = useSeen();
  return (
    <>
      <Figure value={figureFor("careers", counts)} label={DISCOVERY_SURFACES.careers.blurb} />
      <div ref={ref} className="mt-auto">
        <p className="mb-2.5 text-[12px] font-medium text-muted-foreground">
          {byPay ? `Best paid with ${major}` : "Growing fastest"}
        </p>
        <ul className="space-y-3">
          {list.map((c, i) => (
            <li key={c.title}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-[13.5px] text-foreground">{c.title}</span>
                <span className="shrink-0 text-[12.5px] tabular-nums text-foreground">{money(c.wage)}</span>
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                <span className="relative block h-1 flex-1 overflow-hidden rounded-full bg-muted">
                  <motion.span
                    className="absolute inset-y-0 left-0 rounded-full bg-primary"
                    style={{ width: `${(measure(c) / top) * 100}%`, originX: 0 }}
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: seen ? 1 : 0 }}
                    transition={{ duration: 0.9, ease: EASE, delay: 0.15 + i * 0.08 }}
                  />
                </span>
                <span className="w-12 shrink-0 text-right text-[11.5px] tabular-nums text-muted-foreground">
                  {growthText(c.growth)}
                </span>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-3.5">
          <Source>
            Median pay and projected growth, {S.year}&ndash;{String(S.horizon).slice(2)}. US Bureau of Labor Statistics.
          </Source>
        </div>
      </div>
    </>
  );
}

/**
 * The student's own aid forms, from their planner: how many are done and the
 * next date. With nothing planned yet it says what the page will do. Plain
 * text, because the whole card is the link.
 */
function AidPathLine() {
  const { tasks, loading } = useRoutineTasks();
  const sum = useMemo(() => summarizeTasks(tasks), [tasks]);
  if (loading) return <div aria-hidden className="h-[42px] animate-pulse rounded-lg bg-muted" />;
  return (
    <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5">
      {sum ? (
        <p className="flex items-baseline justify-between gap-3 text-[12.5px]">
          <span className="min-w-0 truncate text-foreground">
            {sum.next ? (
              <>
                <span className="text-muted-foreground">Next </span>
                {sum.next.label}, {shortDate(sum.next.date)}
              </>
            ) : sum.done === sum.planned ? (
              `Your ${cycleLabel(sum.cycle)} aid forms are done`
            ) : (
              <span className="text-muted-foreground">Your {cycleLabel(sum.cycle)} aid path</span>
            )}
          </span>
          <span className="shrink-0 tabular-nums text-muted-foreground">
            {sum.late > 0 && <span className="text-destructive">{sum.late} past due &middot; </span>}
            {sum.done} done
          </span>
        </p>
      ) : (
        <p className="text-[12.5px] leading-snug text-muted-foreground">
          <span className="font-medium text-foreground">Aid Path</span>: every aid form your colleges ask for, with its
          date, in your planner.
        </p>
      )}
    </div>
  );
}

/** Financial aid: the median price of a year after grants, by family income. */
function AidBody({ counts }: { counts: DiscoveryCounts }) {
  const S = DISCOVERY_SUMMARY.aid;
  const values = S.medianByIncome.map((v) => v ?? 0);
  const ceiling = Math.max(S.medianSticker ?? 0, ...values, 1);
  const labels = ["<$30k", "$30-48k", "$48-75k", "$75-110k", "$110k+"];
  const [ref, seen] = useSeen();
  return (
    <>
      <Figure value={figureFor("aid", counts)} label={DISCOVERY_SURFACES.aid.blurb} />
      <AidPathLine />
      <div className="mt-auto">
        <p className="text-[12px] font-medium text-muted-foreground">Typical price of a year after grants</p>
        <div ref={ref} className="relative mt-7 h-24">
          {S.medianSticker !== null && (
            <div className="absolute inset-x-0 top-0" aria-hidden>
              <span className="block border-t border-dashed border-foreground/25" />
              <span className="absolute -top-[18px] right-0 text-[11px] tabular-nums text-muted-foreground">
                {money(S.medianSticker)} before aid
              </span>
            </div>
          )}
          <ol className="absolute inset-0 flex items-end gap-2" aria-label="Median net price by family income">
            {values.map((v, i) => {
              const pct = (v / ceiling) * 100;
              return (
                <li key={labels[i]} className="relative flex h-full flex-1 items-end">
                  <motion.span
                    className="block w-full rounded-t-[5px] bg-primary"
                    style={{ height: `${pct}%`, originY: 1, opacity: 0.55 + i * 0.1 }}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: seen ? 1 : 0 }}
                    transition={{ duration: 0.8, ease: EASE, delay: 0.1 + i * 0.06 }}
                  />
                  <span
                    className="absolute inset-x-0 text-center text-[11px] font-medium tabular-nums text-foreground"
                    style={{ bottom: `calc(${pct}% + 3px)` }}
                  >
                    <span className="sr-only">{labels[i]}: </span>
                    {money(v)}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
        <div className="mt-1.5 flex gap-2 border-t border-border pt-1.5" aria-hidden>
          {labels.map((l) => (
            <span key={l} className="flex-1 truncate text-center text-[10.5px] text-muted-foreground">
              {l}
            </span>
          ))}
        </div>
        <div className="mt-3">
          <Source>Family income per year. Medians across {S.count.toLocaleString("en-US")} colleges, College Scorecard.</Source>
        </div>
      </div>
    </>
  );
}

/** Essays: real prompts, from the student's own schools when they have any. */
function EssaysBody({ counts, samples }: { counts: DiscoveryCounts; samples: DiscoverySamples }) {
  return (
    <>
      <Figure value={figureFor("essays", counts)} label={DISCOVERY_SURFACES.essays.blurb} />
      <div className="mt-auto">
        {samples.essays.length > 0 && (
          <p className="mb-2.5 text-[12px] font-medium text-muted-foreground">
            {samples.essaysFromList ? "From your list" : "For example"}
          </p>
        )}
        <Rows
          rows={samples.essays.map((e) => ({ name: `${e.school}: ${e.label}`, note: e.words ? `${e.words}w` : "Open" }))}
          max={3}
        />
      </div>
    </>
  );
}

/** One of the four catalogue surfaces: the count and three named entries. */
function CatalogueBody({
  id,
  counts,
  rows,
  major,
  big,
}: {
  id: "competitions" | "research" | "summer" | "internships";
  counts: DiscoveryCounts;
  rows: DiscoverySample[];
  major?: string;
  big?: boolean;
}) {
  return (
    <>
      <Figure value={figureFor(id, counts)} label={DISCOVERY_SURFACES[id].blurb} size={big ? "lg" : "md"} />
      {big && (
        <p className="-mt-1 max-w-[46ch] text-[13.5px] leading-relaxed text-muted-foreground">
          {DISCOVERY_SURFACES[id].purpose}
        </p>
      )}
      <div className="mt-auto">
        {major && rows.length > 0 && (
          <p className="mb-2.5 text-[12px] font-medium text-muted-foreground">Picked for {major}</p>
        )}
        <Rows rows={rows} />
      </div>
    </>
  );
}

/** Research, over its photograph. */
function ResearchBody({ counts, rows, major }: { counts: DiscoveryCounts; rows: DiscoverySample[]; major?: string }) {
  return (
    <>
      <Figure value={figureFor("research", counts)} label={DISCOVERY_SURFACES.research.blurb} light size="lg" />
      <div className="max-w-xl">
        {major && rows.length > 0 && <p className="mb-2.5 text-[12px] font-medium text-white/70">Picked for {major}</p>}
        <Rows rows={rows} light />
      </div>
    </>
  );
}

/** Universities, as it was built: the atlas size and today's campus. */
function UniversitiesBody({ counts }: { counts: DiscoveryCounts }) {
  const pic = discoveryPhoto(DISCOVERY_SURFACES.universities);
  return (
    <>
      <Figure value={figureFor("universities", counts)} label={DISCOVERY_SURFACES.universities.blurb} light size="lg" />
      {pic?.name && <p className="truncate border-t border-white/20 pt-3 text-[12.5px] text-white/75">{pic.name}</p>}
    </>
  );
}

/**
 * The one card about this student: their profile read back, or, with nothing
 * on file, what to fill in for it to fill itself.
 */
function ForYouBody() {
  const { onboardingData: o } = useAuth();
  const major = o?.intended_major?.trim();
  const grade = o?.grade?.trim()?.replace(/^grade\s*/i, "");
  const schools = (o?.target_universities ?? []).filter(Boolean);
  const interests = (o?.areas_of_interest ?? []).filter(Boolean);
  const career = o?.career_direction?.trim();

  const lines: { label: string; value: string }[] = [];
  if (schools.length)
    lines.push({
      label: "Your list",
      value: schools.length > 3 ? `${schools.slice(0, 3).join(", ")} +${schools.length - 3}` : schools.join(", "),
    });
  if (interests.length) lines.push({ label: "Interests", value: interests.slice(0, 3).join(", ") });
  if (career) lines.push({ label: "Heading for", value: career });

  if (!major && lines.length === 0) {
    return (
      <div className="mt-auto space-y-2">
        <p className="text-[17px] font-semibold leading-snug tracking-[-0.015em] text-foreground">Nothing to pick from yet.</p>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Add your intended major and the schools on your list, and this fills with programs, competitions and prompts
          that fit them.
        </p>
      </div>
    );
  }

  return (
    <>
      <p className="text-[clamp(1.15rem,1.6vw,1.4rem)] font-semibold leading-[1.2] tracking-[-0.02em] text-foreground">
        {grade ? `Grade ${grade}` : "Your profile"}
        {major ? (
          <>
            <span className="text-muted-foreground">, </span>
            {major}
          </>
        ) : null}
      </p>
      <dl className="mt-auto divide-y divide-border">
        {lines.slice(0, 3).map((l) => (
          <div key={l.label} className="flex items-baseline gap-4 py-2 first:pt-0 last:pb-0">
            <dt className="w-[5.5rem] shrink-0 text-[12px] text-muted-foreground">{l.label}</dt>
            <dd className="min-w-0 truncate text-[13.5px] text-foreground">{l.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/* ----------------------------------------------------------------- layout */

/**
 * The composition: five rows, five heights, four column splits. Slots are
 * geometry only; which surface sits in which is the student's to change.
 */
interface Slot {
  span: 3 | 4 | 5 | 7 | 12;
  minH: string;
}

const SLOTS: Slot[] = [
  { span: 7, minH: "22rem" },
  { span: 5, minH: "22rem" },
  { span: 5, minH: "25rem" },
  { span: 7, minH: "25rem" },
  { span: 5, minH: "24rem" },
  { span: 4, minH: "24rem" },
  { span: 3, minH: "24rem" },
  { span: 7, minH: "22rem" },
  { span: 5, minH: "22rem" },
  { span: 12, minH: "17rem" },
];

/** Tailwind needs whole class names, so the spans are written out. */
const SPAN_CLASS: Record<Slot["span"], string> = {
  3: "lg:col-span-3",
  4: "lg:col-span-4",
  5: "lg:col-span-5",
  7: "lg:col-span-7",
  12: "lg:col-span-12",
};

interface CardContext {
  counts: DiscoveryCounts;
  samples: DiscoverySamples;
  major?: string;
}

function cardFor(id: DiscoveryId, slot: Slot, ctx: CardContext): ReactNode {
  const S = DISCOVERY_SURFACES;
  const { counts, samples, major } = ctx;
  const wide = slot.span >= 7;
  switch (id) {
    case "universities":
      return (
        <ImmersiveCard surface={S.universities} onWarm={() => void loadAtlas().catch(() => undefined)}>
          <UniversitiesBody counts={counts} />
        </ImmersiveCard>
      );
    case "research":
      return (
        <ImmersiveCard surface={S.research}>
          <ResearchBody counts={counts} rows={samples.research} major={major} />
        </ImmersiveCard>
      );
    case "programs":
      return (
        <PhotoCard surface={S.programs} wide={wide}>
          <ProgramsBody counts={counts} samples={samples} major={major} />
        </PhotoCard>
      );
    case "foryou":
      return (
        <PhotoCard surface={S.foryou} wide={wide} imageHeight="h-36">
          <ForYouBody />
        </PhotoCard>
      );
    case "careers":
      return (
        <PhotoCard surface={S.careers} wide={wide} imageHeight="h-32">
          <CareersBody counts={counts} major={major} />
        </PhotoCard>
      );
    case "aid":
      return (
        <PhotoCard surface={S.aid} wide={wide} imageHeight="h-24">
          <AidBody counts={counts} />
        </PhotoCard>
      );
    case "essays":
      return (
        <PhotoCard surface={S.essays} wide={wide} imageHeight="h-32">
          <EssaysBody counts={counts} samples={samples} />
        </PhotoCard>
      );
    case "competitions":
    case "summer":
    case "internships":
      return (
        <PhotoCard surface={S[id]} wide={wide} imageHeight="h-32">
          <CatalogueBody id={id} counts={counts} rows={samples[id]} major={major} big={wide} />
        </PhotoCard>
      );
  }
}

/* -------------------------------------------------------------- the order */

function orderKey(userId: string | undefined): string {
  return `pf_dash_discover_${userId ?? "anon"}`;
}

/**
 * The student's own arrangement, checked against the surfaces that exist: ids
 * that no longer exist are dropped and new ones are appended, so a release
 * that adds a surface cannot hide it from anyone who has dragged a card.
 */
function readOrder(userId: string | undefined): DiscoveryId[] {
  try {
    const raw = localStorage.getItem(orderKey(userId));
    if (!raw) return DISCOVERY_ORDER;
    const ids = JSON.parse(raw) as unknown;
    if (!Array.isArray(ids)) return DISCOVERY_ORDER;
    const kept = ids.filter(
      (id): id is DiscoveryId => typeof id === "string" && DISCOVERY_ORDER.includes(id as DiscoveryId),
    );
    const seen = new Set(kept);
    return [...new Set([...kept, ...DISCOVERY_ORDER.filter((id) => !seen.has(id))])];
  } catch {
    return DISCOVERY_ORDER;
  }
}

function saveOrder(userId: string | undefined, order: DiscoveryId[]): void {
  try {
    localStorage.setItem(orderKey(userId), JSON.stringify(order));
  } catch {
    // Storage blocked: the arrangement holds for this visit.
  }
}

/* ---------------------------------------------------------------- the band */

export function DiscoveryBand() {
  const root = useRef<HTMLElement | null>(null);
  const near = useNearViewport(root);
  const { onboardingData: o, user } = useAuth();
  const major = o?.intended_major?.trim() || undefined;
  const { counts, samples } = useDiscovery(near, { major, schools: o?.target_universities ?? [] });
  const reduce = useReducedMotion();

  const [order, setOrder] = useState<DiscoveryId[]>(() => readOrder(user?.id));
  // The source index lives in a ref: dragstart, dragover and drop can arrive
  // faster than React commits, and a drop that read a stale null would do
  // nothing. The state is only how the two cards look mid-drag.
  const from = useRef<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const move = useCallback(
    (a: number, b: number) => {
      setOrder((current) => {
        if (b < 0 || b >= current.length || a === b) return current;
        const next = current.slice();
        const [moved] = next.splice(a, 1);
        next.splice(b, 0, moved);
        saveOrder(user?.id, next);
        return next;
      });
    },
    [user?.id],
  );

  const ctx: CardContext = { counts, samples, major };

  return (
    <>
      <section ref={root} aria-labelledby="discovery-h" className="pt-4">
        <div className="pb-4">
          <h2 id="discovery-h" className="text-[clamp(1.5rem,2.6vw,2rem)] font-semibold leading-[1.1] tracking-[-0.03em]">
            Discover
          </h2>
          <p className="mt-1.5 max-w-[60ch] text-[14.5px] leading-[1.6] text-muted-foreground">
            Programs, careers and opportunities, with the ones that fit your profile first.
          </p>
        </div>

        <p id="discovery-hint" className="sr-only">
          Drag a card to rearrange this section, or use the move buttons on each card.
        </p>

        <div role="list" aria-describedby="discovery-hint" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {order.map((id, i) => {
            const slot = SLOTS[i] ?? SLOTS[SLOTS.length - 1];
            const surface = DISCOVERY_SURFACES[id];
            return (
              <div
                key={id}
                role="listitem"
                aria-posinset={i + 1}
                aria-setsize={order.length}
                draggable
                onDragStart={(e) => {
                  from.current = i;
                  setDragging(i);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", id);
                }}
                onDragEnd={() => {
                  from.current = null;
                  setDragging(null);
                  setOver(null);
                }}
                onDragOver={(e) => {
                  if (from.current === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (over !== i) setOver(i);
                }}
                onDragLeave={() => setOver((cur) => (cur === i ? null : cur))}
                onDrop={(e) => {
                  if (from.current === null) return;
                  e.preventDefault();
                  move(from.current, i);
                  from.current = null;
                  setDragging(null);
                  setOver(null);
                }}
                style={{ minHeight: slot.minH }}
                className={cn(
                  "group/slot relative flex min-w-0 rounded-2xl transition-opacity duration-150",
                  SPAN_CLASS[slot.span],
                  dragging === i && "opacity-40",
                  over === i && dragging !== null && dragging !== i
                    ? "ring-2 ring-primary/50 ring-offset-2 ring-offset-background"
                    : null,
                )}
              >
                <motion.div
                  className="flex w-full min-w-0"
                  initial={reduce ? false : { opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.7, ease: EASE, delay: (i % 2) * 0.06 }}
                >
                  <div className="flex w-full min-w-0">{cardFor(id, slot, ctx)}</div>
                </motion.div>

                {/* Dragging is a mouse gesture, so the same two moves are also
                    buttons, for a finger and a keyboard. They show on hover and
                    whenever one of them has focus. */}
                <div
                  className={cn(
                    "pointer-events-none absolute z-10 flex gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/slot:opacity-100",
                    IMMERSIVE.has(id) ? "right-[56px] top-5 sm:right-[60px] sm:top-6" : "left-3 top-3",
                  )}
                >
                  <MoveButton label={`Move ${surface.title} earlier`} disabled={i === 0} onClick={() => move(i, i - 1)}>
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
                  </MoveButton>
                  <MoveButton
                    label={`Move ${surface.title} later`}
                    disabled={i === order.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                  </MoveButton>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </>
  );
}

function MoveButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      className="aq-btn aq-gloss aq-white pointer-events-auto inline-flex h-7 w-7 items-center justify-center rounded-full text-foreground backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30"
    >
      {children}
    </button>
  );
}
