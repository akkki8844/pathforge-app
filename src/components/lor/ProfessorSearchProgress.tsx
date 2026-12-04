import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Check, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * What the professor search is doing, while it does it.
 *
 * A real search takes thirty seconds to a minute and a half (web search,
 * reading faculty pages, checking every address against them). Four grey
 * blocks for that long read as a page that has stalled, and below the lg
 * breakpoint they sat under the form, off screen, so a student saw nothing
 * at all. This says what is happening, moves the whole time, and counts up.
 *
 * The steps advance on a clock, not on server events: the function returns
 * one response at the end, so the timings are the typical ones, and the last
 * step simply stays active until the answer arrives.
 */
const STEPS: Array<{ label: string; at: number }> = [
  { label: "Searching faculty directories", at: 0 },
  { label: "Reading university pages", at: 7 },
  { label: "Checking each email is on the page", at: 18 },
  { label: "Reading profiles and papers", at: 34 },
];

export function ProfessorSearchProgress({ field }: { field: string }) {
  const reduced = useReducedMotion();
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const t = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(t);
  }, []);

  const current = STEPS.reduce((acc, s, i) => (seconds >= s.at ? i : acc), 0);

  return (
    <div role="status" aria-live="polite" aria-label={`Searching for ${field} professors`} className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-border/70 bg-card">
        <div className="flex flex-col items-center px-6 pb-6 pt-8 text-center sm:px-10">
          {/* The scanner: a lens with rings going out from it and a sweep
              turning around it. */}
          <div className="relative grid h-24 w-24 place-items-center" aria-hidden="true">
            {!reduced &&
              [0, 1, 2].map((i) => (
                <motion.span
                  key={i}
                  className="absolute inset-0 rounded-full border border-primary/40"
                  initial={{ scale: 0.45, opacity: 0.7 }}
                  animate={{ scale: 1.15, opacity: 0 }}
                  transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.8, ease: "easeOut" }}
                />
              ))}
            <motion.span
              className="absolute inset-2 rounded-full"
              style={{
                background:
                  "conic-gradient(from 0deg, transparent 0deg, hsl(var(--primary) / 0.28) 70deg, transparent 72deg)",
              }}
              animate={reduced ? undefined : { rotate: 360 }}
              transition={{ duration: 1.8, repeat: Infinity, ease: "linear" }}
            />
            <span className="relative grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_6px_18px_-6px_hsl(var(--primary)/0.7)]">
              <motion.span
                animate={reduced ? undefined : { x: [0, 3, 0, -3, 0], y: [0, -2, 0, 2, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                className="grid place-items-center"
              >
                <Search className="h-5 w-5" strokeWidth={2.25} />
              </motion.span>
            </span>
          </div>

          <h3 className="mt-5 text-[17px] font-semibold tracking-[-0.015em]">
            Finding {field} professors
          </h3>
          <p className="mt-1 text-[13px] text-muted-foreground">
            This usually takes 30 to 90 seconds &middot;{" "}
            <span className="tabular-nums">{seconds}s</span>
          </p>

          <ol className="mt-5 w-full max-w-xs space-y-2 text-left">
            {STEPS.map((s, i) => {
              const done = i < current;
              const active = i === current;
              return (
                <li
                  key={s.label}
                  className={cn(
                    "flex items-center gap-2.5 text-[13px] transition-colors duration-300",
                    done ? "text-foreground" : active ? "font-medium text-foreground" : "text-muted-foreground/70",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-5 w-5 shrink-0 place-items-center rounded-full border transition-colors duration-300",
                      done
                        ? "border-primary bg-primary text-primary-foreground"
                        : active
                          ? "border-primary/60"
                          : "border-border",
                    )}
                    aria-hidden="true"
                  >
                    {done ? (
                      <Check className="h-3 w-3" strokeWidth={3} />
                    ) : active ? (
                      <motion.span
                        className="h-1.5 w-1.5 rounded-full bg-primary"
                        animate={reduced ? undefined : { opacity: [1, 0.25, 1] }}
                        transition={{ duration: 1, repeat: Infinity }}
                      />
                    ) : null}
                  </span>
                  {s.label}
                </li>
              );
            })}
          </ol>
        </div>

        {/* Indeterminate bar along the foot of the card. */}
        <div className="relative h-1 w-full overflow-hidden bg-primary/10" aria-hidden="true">
          <motion.span
            className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-primary"
            initial={{ x: "-100%" }}
            animate={reduced ? { x: "100%" } : { x: ["-100%", "300%"] }}
            transition={reduced ? { duration: 0 } : { duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
          />
        </div>
      </div>

      {/* The shape of what is coming, so the column does not jump when the
          cards land. */}
      <div className="grid gap-3 sm:grid-cols-2" aria-hidden="true">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-2xl border border-border/70 bg-card p-5">
            <div className="flex items-start gap-3">
              <Skeleton className="h-11 w-11 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-44" />
                <Skeleton className="h-3 w-36" />
              </div>
            </div>
            <div className="mt-4 flex gap-1.5">
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
