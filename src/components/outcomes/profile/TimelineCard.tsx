import { useState } from "react";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { EASE_OUT_EXPO } from "@/lib/motion";
import { datelineOf, str } from "@/lib/outcomesRecord";
import type { Timeline } from "@/lib/outcomesProfile";
import { CardHeading, ProfileCard } from "./parts";

/**
 * Every dated entry as a bar across the years it ran.
 *
 * Read left to right, top to bottom: the oldest start sits at the top.
 * A bar is solid blue while the entry is still running (it ends at this month
 * with an open ring) and grey once finished. Choosing a row scrolls to that
 * entry above.
 */

const PREVIEW = 10;

export function TimelineCard({
  timeline,
  onJump,
}: {
  timeline: Timeline;
  onJump: (id: string) => void;
}) {
  const reduced = useReducedMotion();
  const [all, setAll] = useState(false);
  const { spans, startYear, endYear, undated, now } = timeline;

  const first = startYear * 12;
  const total = (endYear - startYear + 1) * 12;
  const pct = (ordinal: number) => ((ordinal - first) / total) * 100;
  const years = Array.from({ length: endYear - startYear + 1 }, (_, i) => startYear + i);
  const day = new Date();
  const nowAt = pct(now + (day.getDate() - 0.5) / 31);

  const shown = all ? spans : spans.slice(0, PREVIEW);
  const hidden = spans.length - PREVIEW;

  const grid = "grid grid-cols-1 sm:grid-cols-[13.5rem_minmax(0,1fr)] sm:gap-x-6";

  const gridlines = (
    <>
      {years.map((y) => (
        <span
          key={y}
          aria-hidden
          className="absolute inset-y-0 w-px bg-border"
          style={{ left: `${pct(y * 12)}%` }}
        />
      ))}
      {nowAt <= 100 && (
        <span aria-hidden className="absolute inset-y-0 w-px bg-foreground/35" style={{ left: `${nowAt}%` }} />
      )}
    </>
  );

  return (
    <ProfileCard labelledBy="record-timeline" className="px-4 py-5 sm:px-6">
      <CardHeading
        id="record-timeline"
        title="Timeline"
        sub={startYear === endYear ? String(startYear) : `${startYear} \u2013 ${endYear}`}
      />

      <div className={cn(grid, "mt-5")}>
        <span className="hidden sm:block" />
        <div className="relative h-5">
          {years.map((y) => (
            <span
              key={y}
              className="absolute top-0 pl-1.5 text-[12px] leading-5 tabular-nums text-muted-foreground"
              style={{ left: `${pct(y * 12)}%` }}
            >
              {y}
            </span>
          ))}
        </div>
      </div>

      <ol className="mt-1">
        {shown.map((span, i) => {
          const { entry } = span;
          const tone = span.ongoing ? "hsl(var(--primary))" : "hsl(var(--muted-foreground) / 0.38)";
          const title = str(entry.row, entry.spec.titleKey).trim() || entry.spec.label;
          // A role alone ("Captain") says little; the organisation beside it says where.
          const org = str(entry.row, "organization").trim();
          const left = pct(span.from);
          const right = pct(span.to + 1);
          return (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => onJump(entry.id)}
                aria-label={`${title}${org ? `, ${org}` : ""}, ${datelineOf(entry.row)}. Go to entry`}
                className={cn(
                  grid,
                  "group relative -mx-2 w-[calc(100%+1rem)] items-center gap-y-1.5 rounded-md px-2 py-1.5 text-left transition-colors",
                  "hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                )}
              >
                {/* Year lines run the full height of the row, so they read as
                    one ruled grid down the chart rather than a dash per bar. */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-y-0 left-2 right-2 sm:left-[15.5rem]"
                >
                  {gridlines}
                </span>
                {/* On a phone the label sits above its bar, across the year
                    lines; its own ground keeps the text clear of them. */}
                <span className="relative w-fit min-w-0 max-w-full truncate bg-card pr-2 text-[14px] leading-5 text-foreground/80 group-hover:text-foreground sm:w-auto sm:bg-transparent sm:pr-0">
                  {title}
                  {org && <span className="text-muted-foreground">, {org}</span>}
                </span>
                <span className="relative block h-5">
                  <motion.span
                    aria-hidden
                    className={cn(
                      "absolute top-1/2 h-2 origin-left -translate-y-1/2 rounded-full",
                      span.clipped && "rounded-l-[2px]"
                    )}
                    style={{
                      left: `${left}%`,
                      width: `${right - left}%`,
                      minWidth: 6,
                      backgroundColor: tone,
                    }}
                    initial={reduced ? false : { scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.6, delay: reduced ? 0 : 0.1 + Math.min(i, 12) * 0.035, ease: EASE_OUT_EXPO }}
                  />
                  {span.ongoing && (
                    <motion.span
                      aria-hidden
                      className="absolute top-1/2 h-3.5 w-3.5 rounded-full border-[2.5px] bg-card"
                      style={{ left: `${Math.min(nowAt, 100)}%`, borderColor: tone, x: "-50%", y: "-50%" }}
                      initial={reduced ? false : { scale: 0 }}
                      animate={{ scale: 1 }}
                      transition={{ duration: 0.3, delay: reduced ? 0 : 0.55 + Math.min(i, 12) * 0.035, ease: EASE_OUT_EXPO }}
                    />
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {(hidden > 0 || undated > 0) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border pt-4">
          {undated > 0 ? (
            <p className="text-[14px] text-muted-foreground">
              {undated} undated {undated === 1 ? "entry is" : "entries are"} not on the timeline.
            </p>
          ) : (
            <span />
          )}
          {hidden > 0 && (
            <button
              type="button"
              onClick={() => setAll((a) => !a)}
              aria-expanded={all}
              className="flex items-center gap-1 rounded-sm text-[14px] font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {all ? "Show fewer" : `Show all ${spans.length}`}
              <ChevronDown className={cn("h-4 w-4 transition-transform", all && "rotate-180")} />
            </button>
          )}
        </div>
      )}
    </ProfileCard>
  );
}
