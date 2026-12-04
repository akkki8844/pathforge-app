import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { cn } from "@/lib/utils";
import { EASE_OUT_EXPO } from "@/lib/motion";

/**
 * Cluely primitives — shared across every route that uses the Cluely
 * design language ([data-cluely] in index.css): Inter at two weights, zinc
 * neutrals, one cyan-blue accent, a 10px radius, flat cards with a single
 * lifted lead. Figures are tabular — a number on these pages is always an
 * instrument reading, never decoration.
 *
 * Originally written for Outcomes; every other Cluely-scoped route
 * (Resume, Activities, ...) imports from here instead of duplicating it.
 * `src/components/outcomes/primitives.tsx` re-exports this module so
 * existing Outcomes imports keep working unchanged.
 */

// ─── Zones ───────────────────────────────────────────────────────────────

/**
 * Where a reading sits against its bar, in the four steps the readiness band
 * already uses. The thresholds are `bandOf`'s, applied to a percentage of the
 * bar, so a standings row and the headline index can never disagree about
 * what colour "below the bar" is. The tokens are `--zone-*` in `index.css`.
 */
export type Zone = "far" | "below" | "near" | "at";

export function zoneOf(pctOfBar: number): Zone {
  if (pctOfBar >= 100) return "at";
  if (pctOfBar >= 88) return "near";
  if (pctOfBar >= 68) return "below";
  return "far";
}

/** A solid zone fill, for bars, dots and the scale. */
export const ZONE_FILL: Record<Zone, string> = {
  far: "bg-[hsl(var(--zone-far))]",
  below: "bg-[hsl(var(--zone-below))]",
  near: "bg-[hsl(var(--zone-near))]",
  at: "bg-[hsl(var(--zone-at))]",
};

/** The faint track a zone occupies on a scale. */
export const ZONE_TRACK: Record<Zone, string> = {
  far: "bg-[hsl(var(--zone-far)/0.16)]",
  below: "bg-[hsl(var(--zone-below)/0.18)]",
  near: "bg-[hsl(var(--zone-near)/0.16)]",
  at: "bg-[hsl(var(--zone-at)/0.16)]",
};

/** Text and a tinted ground for a zone label. */
export const ZONE_CHIP: Record<Zone, string> = {
  far: "bg-[hsl(var(--zone-far)/0.12)] text-[hsl(var(--zone-far-ink))]",
  below: "bg-[hsl(var(--zone-below)/0.14)] text-[hsl(var(--zone-below-ink))]",
  near: "bg-[hsl(var(--zone-near)/0.12)] text-[hsl(var(--zone-near-ink))]",
  at: "bg-[hsl(var(--zone-at)/0.12)] text-[hsl(var(--zone-at-ink))]",
};

/** A small round marker in a zone's colour. Decorative; the words carry it. */
export function ZoneDot({ zone, className }: { zone: Zone; className?: string }) {
  return (
    <span
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full", ZONE_FILL[zone], className)}
      aria-hidden
    />
  );
}

// ─── Type ────────────────────────────────────────────────────────────────

/**
 * Section label. Muted, not blue.
 *
 * Blue is the accent this page uses to mean "this is the measured quantity" —
 * on the index, on a fill, on a points figure. Spending it on every heading as
 * well left the page with no way to point at anything.
 */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "block font-cluely text-[11px] font-semibold uppercase tracking-[0.11em] text-muted-foreground",
        className
      )}
    >
      {children}
    </span>
  );
}

/** Kept as a distinct name because it labels a column rather than a section. */
export function ColumnHead({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "font-cluely text-[11px] font-semibold uppercase tracking-[0.11em] text-muted-foreground",
        className
      )}
    >
      {children}
    </span>
  );
}

/** Every numeral that matters on a Cluely-scoped page. Tabular, tight. */
export function Figure({
  children,
  size = "md",
  className,
}: {
  children: ReactNode;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "font-cluely font-semibold leading-none tabular-nums tracking-[-0.02em]",
        size === "sm" && "text-[15px]",
        size === "md" && "text-[clamp(1.4rem,4vw,1.9rem)]",
        size === "lg" && "text-[clamp(3.4rem,13vw,5.75rem)] tracking-[-0.045em]",
        className
      )}
    >
      {children}
    </span>
  );
}

/** Panel headings. */
export function Title({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2
      className={cn(
        "font-cluely text-[17px] font-semibold leading-[1.25] tracking-[-0.012em] text-foreground",
        className
      )}
    >
      {children}
    </h2>
  );
}

export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.4, delay, ease: EASE_OUT_EXPO }}
    >
      {children}
    </motion.div>
  );
}

// ─── Surface ─────────────────────────────────────────────────────────────

/**
 * The card. One hairline, one radius, and the faintest material: a soft
 * ambient shadow in light, a one-pixel top highlight in dark. Both are defined
 * on `.cly-panel` in `index.css`.
 *
 * It carried no shadow at all before, on a page whose background was the same
 * white as the cards. Nine hairline rectangles on a ground they do not sit
 * above is the flattest a page can be, and flat is what reads as unfinished
 * rather than as restrained. The ground is a half step off white now and the
 * cards sit on it; the shadow is there to seat them, not to lift them.
 *
 * `lead` is still the page's single elevated surface and is defined in
 * `index.css` so it can carry a gradient and a dark-mode variant.
 */
export function Panel({
  children,
  className,
  tone = "default",
  flush = false,
}: {
  children: ReactNode;
  className?: string;
  tone?: "default" | "lead";
  flush?: boolean;
}) {
  return (
    <section
      className={cn(
        "rounded-[0.875rem] border",
        flush ? "overflow-hidden p-0" : "p-5 sm:p-6",
        tone === "lead" ? "cly-lead" : "cly-panel border-border bg-card",
        className
      )}
    >
      {children}
    </section>
  );
}

/** Panel header: a title, and an optional right-hand note. */
export function PanelHead({
  eyebrow,
  title,
  note,
  className,
}: {
  eyebrow?: string;
  title?: string;
  note?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        {title && <Title className={cn(eyebrow && "mt-1.5")}>{title}</Title>}
      </div>
      {note && <div className="shrink-0 text-right">{note}</div>}
    </div>
  );
}

/**
 * A labelled quantity — a number or short value with a caption under it,
 * used wherever a full card would be overkill for stating one fact.
 */
export function Stat({
  label,
  value,
  hint,
  marker,
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  /** Drawn before the value - a zone dot, where the value is a reading. */
  marker?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <ColumnHead>{label}</ColumnHead>
      <div className="mt-1.5 flex items-start gap-2 font-cluely text-[15px] font-semibold leading-snug tracking-[-0.005em] text-foreground">
        {/* One line tall, so the marker sits on the first line of a value
            that wraps instead of floating between two. */}
        {marker && <span className="flex h-[1.375em] shrink-0 items-center">{marker}</span>}
        <span className="min-w-0">{value}</span>
      </div>
      {hint && (
        <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

/**
 * A flat status tag. Replaces the rainbow of green/yellow/orange/red badges
 * that make a page feel machine-generated — every tag on a Cluely-scoped
 * page is zinc by default, and the one accent color is spent only on the
 * thing that is actually the point (see {@link Eyebrow}'s note on blue).
 */
export function Tag({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "positive" | "muted";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-cluely text-[10.5px] font-semibold uppercase tracking-[0.06em]",
        tone === "neutral" && "border-border text-foreground",
        tone === "accent" && "border-primary/40 bg-primary/10 text-primary",
        tone === "positive" && "border-foreground/25 text-foreground",
        tone === "muted" && "border-border text-muted-foreground",
        className
      )}
    >
      {children}
    </span>
  );
}

/**
 * A flat, numbered step rail — replaces the multicolor "wizard stepper"
 * pattern (a filled circle per icon color, a pill for the active step) with
 * plain tabular numerals and one accent underline. Used by any multi-step
 * flow on a Cluely-scoped page.
 */
export function StepRail({
  steps,
  current,
  className,
}: {
  steps: readonly string[];
  current: number;
  className?: string;
}) {
  return (
    <div className={cn("flex items-stretch gap-0 overflow-x-auto", className)}>
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <div
            key={label}
            className={cn(
              "flex min-w-[6.5rem] flex-1 flex-col gap-2 border-t-2 pb-2 pr-4 pt-3",
              active ? "border-primary" : done ? "border-foreground/30" : "border-border"
            )}
          >
            <span
              className={cn(
                "font-cluely text-[11px] font-semibold tabular-nums",
                active ? "text-primary" : done ? "text-foreground/75" : "text-muted-foreground"
              )}
            >
              {String(i + 1).padStart(2, "0")}
            </span>
            <span
              className={cn(
                "truncate font-cluely text-[12.5px] font-medium leading-tight",
                active ? "text-foreground" : "text-muted-foreground"
              )}
            >
              {label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ─── The scale ───────────────────────────────────────────────────────────

/** The index runs to 115 because the overshoot cap lets a profile pass the bar. */
const SCALE_MAX = 115;

/** Where each zone starts on the 0-115 index, from `bandOf`. */
const ZONE_SPANS: { zone: Zone; from: number; to: number }[] = [
  { zone: "far", from: 0, to: 68 },
  { zone: "below", from: 68, to: 88 },
  { zone: "near", from: 88, to: 100 },
  { zone: "at", from: 100, to: SCALE_MAX },
];

/**
 * A reading against a fixed bar.
 *
 * A readiness figure only means something next to the thing it is measured
 * against, so this draws the bar as a fixed notch at 100 and puts the
 * reading on the same rule. A profile at 62 reads as "well short of the mark",
 * which a 62% progress bar never does.
 *
 * The track is the four zones laid end to end in their own faint tints, so
 * the scale says where "within reach" starts before the student has to ask,
 * and the fill takes the colour of the zone the reading lands in. A knob
 * marks the reading itself; the notch is the bar.
 */
export function IndexScale({ value, barLabel }: { value: number; barLabel: string }) {
  const reduced = useReducedMotion();
  const pct = Math.max(0, Math.min(100, (value / SCALE_MAX) * 100));
  const barPct = (100 / SCALE_MAX) * 100;
  const zone = zoneOf(value);
  const move = { duration: reduced ? 0 : 0.9, ease: EASE_OUT_EXPO };

  return (
    <div className="w-full">
      <div className="relative h-[10px] w-full">
        <div className="absolute inset-0 flex gap-[2px] overflow-hidden rounded-full">
          {ZONE_SPANS.map((z) => (
            <span
              key={z.zone}
              className={cn("h-full", ZONE_TRACK[z.zone])}
              style={{ width: `${((z.to - z.from) / SCALE_MAX) * 100}%` }}
            />
          ))}
        </div>
        <motion.div
          className={cn("absolute inset-y-0 left-0 rounded-full", ZONE_FILL[zone])}
          initial={reduced ? false : { width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={move}
        />
        {/* The bar, standing proud of the track so passing it stays visible. */}
        <span
          className="absolute -top-[4px] h-[18px] w-[2px] -translate-x-1/2 rounded-full bg-foreground"
          style={{ left: `${barPct}%` }}
          aria-hidden
        />
        <motion.span
          className={cn(
            "absolute top-1/2 h-[16px] w-[16px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-card shadow-[0_1px_3px_hsl(240_11%_4%/0.25)]",
            ZONE_FILL[zone]
          )}
          initial={reduced ? false : { left: "0%" }}
          animate={{ left: `${pct}%` }}
          transition={move}
          aria-hidden
        />
      </div>

      <div className="relative mt-2.5 h-4">
        <span className="absolute left-0 font-cluely text-[11px] font-medium tabular-nums text-muted-foreground">
          0
        </span>
        {/* Ends at the notch rather than centring on it: the notch sits
            near the right end, and a long tier name centred there ran off
            the end of the scale. */}
        <span
          className="absolute whitespace-nowrap font-cluely text-[11px] font-semibold uppercase tracking-[0.08em] text-foreground/70"
          style={{ right: `calc(${100 - barPct}% - 1px)` }}
        >
          {barLabel}
        </span>
      </div>
    </div>
  );
}

// ─── Ledger row ──────────────────────────────────────────────────────────

/**
 * One measured line against its bar.
 *
 * The notch is the scale above shrunk to a row: the fill is the student's
 * score, the hairline is what the bar expects. No per-row explanatory note —
 * ten rows each carrying a sentence is a page of prose pretending to be a
 * table.
 */
export function MeasuredRow({
  label,
  score,
  bar,
  attainment,
  index = 0,
  muted = false,
}: {
  label: string;
  score: number;
  bar: number;
  attainment: number;
  index?: number;
  muted?: boolean;
}) {
  const reduced = useReducedMotion();
  const at = score >= bar;
  // Both fill and notch are drawn on a track running to 115% of the bar, so
  // "past the bar" has somewhere to go and the notch is never at the edge.
  const track = bar * 1.15;
  const fillPct = Math.max(0, Math.min(100, (score / track) * 100));
  const barPct = (bar / track) * 100;

  return (
    /*
     * Three columns from sm up, two on a phone with the bar wrapped onto its
     * own line beneath them. The fixed 16rem name column does not fit beside
     * a bar and a figure at 390px: it squeezed the track to nothing, so the
     * measurement - the entire point of the row - was the one thing a phone
     * could not see.
     */
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-2 px-5 py-3",
        "sm:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_3rem] sm:gap-x-4 sm:gap-y-0 sm:px-6 sm:py-2.5",
        muted && "opacity-50"
      )}
    >
      <span className="order-1 min-w-0 truncate font-cluely text-[14px] font-medium tracking-[-0.005em]">
        {label}
      </span>

      <div className="relative order-3 col-span-2 h-[6px] w-full overflow-hidden rounded-full bg-muted sm:order-2 sm:col-span-1">
        <motion.div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full",
            score > 0 ? ZONE_FILL[zoneOf(attainment)] : "bg-transparent"
          )}
          initial={reduced ? false : { width: 0 }}
          animate={{ width: `${fillPct}%` }}
          transition={{
            duration: reduced ? 0 : 0.55,
            delay: reduced ? 0 : Math.min(0.2, index * 0.025),
            ease: EASE_OUT_EXPO,
          }}
        />
        <span
          className="absolute inset-y-0 w-px bg-foreground/45"
          style={{ left: `${barPct}%` }}
          aria-hidden
        />
      </div>

      <span
        className={cn(
          "order-2 text-right font-cluely text-[13px] font-semibold tabular-nums tracking-[-0.01em] sm:order-3",
          at ? "text-foreground" : "text-muted-foreground"
        )}
      >
        {attainment}%
      </span>
    </div>
  );
}

/** A ruled stack. The hairlines are the grid's own gap showing through. */
export function Ledger({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid grid-cols-1 gap-px bg-border", className)}>{children}</div>;
}

export function LedgerCell({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("bg-card", className)}>{children}</div>;
}
