import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowUpRight, CalendarCheck, Check, ChevronsUpDown, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { DURATION, EASE_OUT_EXPO } from "@/lib/motion";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AddUniversityDialog } from "@/components/dashboard/AddUniversityDialog";
import type { School } from "@/lib/discovery/catalogue";
import {
  STATE_NAMES,
  cycleLabel,
  daysUntil,
  dueKey,
  earliestStateDate,
  longDate,
  shortDate,
  stateIsAsap,
  stateName,
  type AidPathData,
  type CssRule,
  type FormStep,
  type Path,
  type Residency,
  type SchoolStep,
  type StateProgram,
} from "@/lib/aidPath";
import { CSS_URL, FAFSA_URL, type useAidPath } from "@/hooks/useAidPath";

/**
 * Aid Path, the top of the Financial aid page: every form the student's
 * colleges ask for, in the order they are due, each one a planner task.
 *
 * Read top to bottom it is a checklist: the two shared forms (the FAFSA and,
 * when any college asks for it, the CSS Profile), then one line per college
 * with what that college wants and the date the student found on its site.
 * The state's own dates sit beside it, in Federal Student Aid's words.
 */

type Aid = ReturnType<typeof useAidPath>;
type Ready = Extract<Aid["view"], { status: "ready" }>;

const STATE_CODES = Object.keys(STATE_NAMES).sort((a, b) => STATE_NAMES[a].localeCompare(STATE_NAMES[b]));

/* ================================================================ section */

export function AidPathSection({ aid }: { aid: Aid }) {
  const { view } = aid;
  return (
    <section aria-labelledby="aid-path-h" className="mt-4 overflow-hidden rounded-[22px] border border-border bg-card sm:mt-5">
      {view.status === "ready" ? (
        <PathBody aid={aid} ready={view} />
      ) : view.status === "error" ? (
        <div className="px-5 py-8 sm:px-8">
          <h2 id="aid-path-h" className="font-display text-[1.35rem] font-semibold tracking-[-0.02em] text-foreground">
            Your aid path did not load.
          </h2>
          <p className="mt-1 text-[14px] text-muted-foreground">Check your connection and try again.</p>
          <button
            type="button"
            onClick={view.retry}
            className="aq-btn aq-gloss aq-blue mt-4 inline-flex h-10 items-center rounded-full px-4 text-[14px] font-semibold"
          >
            Try again
          </button>
        </div>
      ) : (
        <Loading />
      )}
    </section>
  );
}

function Loading() {
  return (
    <div className="px-5 py-6 sm:px-8 sm:py-7" aria-busy>
      <h2 id="aid-path-h" className="sr-only">
        Your aid path
      </h2>
      <div className="h-3 w-32 animate-pulse rounded bg-muted" />
      <div className="mt-3 h-7 w-2/3 max-w-md animate-pulse rounded-md bg-muted" />
      <div className="mt-2 h-4 w-1/2 max-w-sm animate-pulse rounded bg-muted/70" />
      <div className="mt-7 space-y-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex gap-4">
            <div className="h-[22px] w-[22px] animate-pulse rounded-[7px] bg-muted" />
            <div className="flex-1">
              <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
              <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-muted/70" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================================================================== ready */

function PathBody({ aid, ready }: { aid: Aid; ready: Ready }) {
  const { path, data, list, state, rows } = ready;
  const { residency } = aid;
  const us = residency === "us";
  const start = Number(path.cycle.slice(0, 4));

  // A tick waits on the server only when it creates the task; the box shows
  // the new state at once and lets go when the planner agrees, or the write fails.
  const [held, setHeld] = useState<Record<string, boolean>>({});
  const doneOf = (step: FormStep | SchoolStep) => held[step.ref] ?? step.task?.status === "done";
  useEffect(() => {
    setHeld((h) => {
      const steps = [...path.forms, ...path.schools];
      const next = { ...h };
      let changed = false;
      for (const ref of Object.keys(h)) {
        const step = steps.find((s) => s.ref === ref);
        if (!step || (step.task?.status === "done") === h[ref]) {
          delete next[ref];
          changed = true;
        }
      }
      return changed ? next : h;
    });
  }, [path]);
  const flip = async (step: FormStep | SchoolStep) => {
    const target = !doneOf(step);
    setHeld((h) => ({ ...h, [step.ref]: target }));
    const ok = await aid.toggle(step);
    if (!ok) {
      setHeld((h) => {
        const next = { ...h };
        delete next[step.ref];
        return next;
      });
    }
  };

  const done = [...path.forms, ...path.schools].filter(doneOf).length;
  const total = path.total;
  const programs = (state && data.states[state]) || [];

  return (
    <>
      <header className="flex flex-col gap-5 px-5 pb-5 pt-6 sm:px-8 sm:pt-7 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
            Your aid path <span aria-hidden>&middot;</span> {cycleLabel(path.cycle)}
          </p>
          <h2
            id="aid-path-h"
            className="mt-2 font-display text-[1.5rem] font-semibold leading-[1.12] tracking-[-0.025em] text-foreground sm:text-[1.75rem]"
          >
            Every aid form your colleges ask for
          </h2>
          <p className="mt-2 max-w-[62ch] text-[14.5px] leading-relaxed text-muted-foreground">
            <Summary path={path} done={done} />
          </p>
        </div>
        <Controls aid={aid} state={state} />
      </header>

      <Progress done={done} total={total} />

      {path.future && (
        <p className="border-b border-border bg-muted/40 px-5 py-3 text-[13px] leading-relaxed text-foreground/80 sm:px-8">
          You start college in fall {start}, so you file the {cycleLabel(path.cycle)} forms. Their dates come out around
          October {start - 1}; until then the forms each college asks for are from College Board&rsquo;s{" "}
          {cycleLabel(data.cycle)} list.
        </p>
      )}

      <div className="grid lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 px-5 pb-6 pt-2 sm:px-8 sm:pb-8">
          <ol className="divide-y divide-border" aria-label="Forms">
            {path.forms.map((f, i) => (
              <Enter key={f.ref} i={i}>
                <FormRow step={f} path={path} done={doneOf(f)} busy={aid.busy.has(f.ref)} onTick={() => void flip(f)} onPlan={(d) => aid.plan(f, d)} />
              </Enter>
            ))}
          </ol>

          <div className="mt-7 flex items-baseline justify-between gap-3">
            <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">Your colleges</h3>
            {path.schools.length > 0 && (
              <span className="hidden text-[12px] text-muted-foreground sm:inline">Dates from each college&rsquo;s aid website</span>
            )}
          </div>

          {path.schools.length === 0 ? (
            <NoSchools />
          ) : (
            <ol className="mt-1 divide-y divide-border" aria-label="Your colleges">
              <AnimatePresence initial={false}>
                {path.schools.map((s, i) => (
                  <Enter key={s.ref} i={path.forms.length + i} presence>
                    <SchoolRow
                      step={s}
                      residency={residency}
                      start={start}
                      done={doneOf(s)}
                      busy={aid.busy.has(s.ref)}
                      onTick={() => void flip(s)}
                      onPlan={(d) => aid.plan(s, d)}
                      onRemove={() => void aid.removeSchool(s)}
                    />
                  </Enter>
                ))}
              </AnimatePresence>
            </ol>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <AddCollege rows={rows} path={path} onAdd={aid.addSchool} />
            <AddUniversityDialog
              trigger={
                <button
                  type="button"
                  className="aq-btn inline-flex h-9 items-center rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  Edit your college list
                </button>
              }
            />
          </div>
          <ListNotes abroad={list.abroad} unknown={list.unknown} />
        </div>

        <aside className="border-t border-border bg-muted/30 px-5 py-6 sm:px-8 lg:border-l lg:border-t-0 lg:px-6 lg:py-7">
          {us ? (
            <StatePanel data={data} state={state} programs={programs} future={path.future} cycle={path.cycle} />
          ) : (
            <IntlPanel />
          )}
          <p className="mt-6 text-[11.5px] leading-relaxed text-muted-foreground">
            Forms from{" "}
            <a href={data.sources.css} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
              College Board&rsquo;s CSS Profile list
            </a>{" "}
            and{" "}
            <a href={data.sources.fafsa} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
              Federal Student Aid
            </a>
            , {cycleLabel(data.cycle)}, read {longDate(data.fetched)}. Each college sets its own aid deadline; it is on
            its financial aid website.
          </p>
        </aside>
      </div>
    </>
  );
}

function Summary({ path, done }: { path: Path; done: number }) {
  const colleges = path.schools.length;
  if (colleges === 0) {
    return (
      <>
        Add the colleges you are applying to and this lists what each one asks for, the date it is due, and puts it in
        your planner.
      </>
    );
  }
  const left = path.total - done;
  const next = path.next;
  return (
    <>
      {left === 0
        ? `All ${path.total} done for ${colleges === 1 ? "your college" : `your ${colleges} colleges`}.`
        : `${path.total} ${path.total === 1 ? "step" : "steps"} for ${colleges === 1 ? "1 college" : `${colleges} colleges`}, ${done} done.`}
      {left > 0 && next && (
        <>
          {" "}
          Next: <span className="font-medium text-foreground">{next.label}</span> by {shortDate(next.date)}.
        </>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- controls */

function Controls({ aid, state }: { aid: Aid; state: string | null }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:shrink-0">
      <div role="radiogroup" aria-label="You are applying as" className="inline-flex h-9 w-fit rounded-lg border border-border bg-muted/50 p-0.5">
        {(
          [
            ["us", "U.S. student"],
            ["intl", "International"],
          ] as [Residency, string][]
        ).map(([key, label]) => {
          const on = aid.residency === key;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => aid.setResidency(key)}
              className={cn(
                "relative rounded-md px-3 text-[13px] font-medium transition-colors",
                on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {on && (
                <motion.span
                  layoutId={`${id}-residency`}
                  className="absolute inset-0 rounded-md bg-card shadow-[0_1px_2px_rgba(15,23,42,0.08)] ring-1 ring-border"
                  transition={{ duration: DURATION.base, ease: EASE_OUT_EXPO }}
                />
              )}
              <span className="relative">{label}</span>
            </button>
          );
        })}
      </div>
      {aid.residency === "us" && (
        <Select value={state ?? undefined} onValueChange={(v) => aid.setState(v)}>
          <SelectTrigger aria-label="The state you live in" className="h-9 w-full rounded-lg text-[13px] sm:w-[12.5rem]">
            <SelectValue placeholder="Pick your state" />
          </SelectTrigger>
          <SelectContent className="max-h-[18rem]">
            {STATE_CODES.map((c) => (
              <SelectItem key={c} value={c} className="text-[13px]">
                {STATE_NAMES[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

function Progress({ done, total }: { done: number; total: number }) {
  const share = total ? done / total : 0;
  return (
    <div
      className="h-[3px] w-full bg-foreground/[0.06]"
      role="progressbar"
      aria-label="Aid forms done"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      <motion.div
        className="h-full origin-left bg-primary"
        initial={false}
        animate={{ scaleX: share }}
        transition={{ duration: DURATION.slow, ease: EASE_OUT_EXPO }}
      />
    </div>
  );
}

/* -------------------------------------------------------------------- rows */

/** A row arriving: the first screenful in a short cascade, later ones at once. */
function Enter({ i, presence, children }: { i: number; presence?: boolean; children: ReactNode }) {
  return (
    <motion.li
      layout={presence ? "position" : undefined}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={presence ? { opacity: 0, transition: { duration: DURATION.fast, ease: [0.4, 0, 1, 1] } } : undefined}
      transition={{ duration: DURATION.base, ease: EASE_OUT_EXPO, delay: Math.min(i, 8) * 0.03 }}
      className="list-none"
    >
      {children}
    </motion.li>
  );
}

function Tick({ on, busy, label, onClick }: { on: boolean; busy: boolean; label: string; onClick: () => void }) {
  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      aria-busy={busy || undefined}
      disabled={busy}
      onClick={onClick}
      whileTap={{ scale: 0.88 }}
      transition={{ duration: DURATION.fast, ease: EASE_OUT_EXPO }}
      className={cn(
        "mt-[1px] inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px] border transition-colors duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
        on ? "border-primary bg-primary text-primary-foreground" : "border-foreground/25 bg-card hover:border-foreground/50",
        busy && "cursor-wait",
      )}
    >
      <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden>
        <motion.path
          d="M3.5 8.4 6.6 11.4 12.5 4.8"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: on ? 1 : 0, opacity: on ? 1 : 0 }}
          transition={{ duration: DURATION.base, ease: EASE_OUT_EXPO }}
        />
      </svg>
    </motion.button>
  );
}

/** "in 91 days", "tomorrow", "today", "3 days ago". */
function relative(key: string): string {
  const n = daysUntil(key);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

function Due({ date, done, note }: { date: string; done: boolean; note?: string }) {
  const late = !done && daysUntil(date) < 0;
  return (
    <span className="block text-[12.5px] leading-snug">
      <span className={cn("font-medium tabular-nums", late ? "text-destructive" : done ? "text-muted-foreground" : "text-foreground")}>
        {shortDate(date)}
      </span>
      <span className="text-muted-foreground">
        {" "}
        {done ? "" : late ? "past due" : relative(date)}
        {note ? ` · ${note}` : ""}
      </span>
    </span>
  );
}

function FormRow({
  step,
  path,
  done,
  busy,
  onTick,
  onPlan,
}: {
  step: FormStep;
  path: Path;
  done: boolean;
  busy: boolean;
  onTick: () => void;
  onPlan: (date: string | null) => Promise<boolean>;
}) {
  const fafsa = step.kind === "fafsa";
  const name = fafsa ? "FAFSA" : "CSS Profile";
  const title = `${cycleLabel(path.cycle)} ${name}`;
  const planned = dueKey(step.task);
  const suggested = step.due?.date ?? null;
  // The task's date is later than one the student now has to meet: offer the
  // earlier one, never move it unasked.
  const earlier = step.task && suggested && (!planned || suggested < planned) && !done ? suggested : null;

  const who =
    step.schools.length === 0
      ? null
      : step.schools.length <= 3
        ? step.schools.map((s) => s.name).join(", ")
        : `${step.schools
            .slice(0, 2)
            .map((s) => s.name)
            .join(", ")} and ${step.schools.length - 2} more`;

  return (
    <div className="flex gap-4 py-5">
      <Tick on={done} busy={busy} label={`${title} done`} onClick={onTick} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className={cn("text-[15px] font-semibold tracking-[-0.01em] transition-colors", done ? "text-muted-foreground" : "text-foreground")}>
              {title}
            </p>
            <p className="mt-1 max-w-[52ch] text-[13px] leading-relaxed text-muted-foreground">
              {fafsa
                ? path.schools.length
                  ? "Federal grants, loans and work-study, and most state aid. Every college on your path reads it."
                  : "Federal grants, loans and work-study, and most state aid."
                : `Asked for by ${who}.`}{" "}
              <a
                href={fafsa ? FAFSA_URL : CSS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-foreground underline-offset-2 hover:underline"
              >
                {fafsa ? "studentaid.gov" : "College Board"}
                <ArrowUpRight className="h-3 w-3" aria-hidden />
              </a>
            </p>
          </div>

          <div className="flex shrink-0 flex-col gap-1.5 sm:items-end sm:text-right">
            {planned ? (
              <Due date={planned} done={done} />
            ) : suggested ? (
              <Due date={suggested} done={done} note={step.due!.last ? "the last day it is accepted" : step.due!.because} />
            ) : (
              <span className="text-[12.5px] text-muted-foreground">
                {path.future ? "Date not out yet" : fafsa ? "Set your state for its date" : "Add a college's aid deadline"}
              </span>
            )}
            {!planned && step.due?.last && (
              <span className="max-w-[16rem] text-[12px] leading-snug text-muted-foreground">
                {path.residency === "us" && fafsa ? "States and colleges set earlier dates." : ""}
              </span>
            )}
            <PlanAction
              step={step}
              busy={busy}
              onAdd={() => onPlan(suggested)}
              earlier={earlier}
              onEarlier={() => earlier && onPlan(earlier)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function PlanAction({
  step,
  busy,
  onAdd,
  earlier,
  onEarlier,
}: {
  step: FormStep | SchoolStep;
  busy: boolean;
  onAdd: () => void;
  earlier?: string | null;
  onEarlier?: () => void;
}) {
  if (!step.task) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={onAdd}
        className="aq-btn aq-gloss aq-white inline-flex h-8 w-fit items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium text-foreground disabled:opacity-60"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden />
        Add to planner
      </button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:justify-end">
      {earlier && onEarlier && (
        <button
          type="button"
          disabled={busy}
          onClick={onEarlier}
          className="text-[12.5px] font-medium text-primary underline-offset-2 hover:underline disabled:opacity-60"
        >
          Move to {shortDate(earlier)}
        </button>
      )}
      <Link
        to="/routine/calendar"
        className="inline-flex items-center gap-1 text-[12.5px] text-muted-foreground transition-colors hover:text-foreground"
      >
        <CalendarCheck className="h-3.5 w-3.5" aria-hidden />
        In your planner
      </Link>
    </span>
  );
}

function formsFor(rule: CssRule | null, residency: Residency, needsCss: boolean): string[] {
  const out: string[] = [];
  if (residency === "us") out.push("FAFSA");
  if (needsCss) {
    out.push("CSS Profile");
    if (rule?.noncustodial) out.push("Noncustodial parent Profile");
    if (rule?.idoc) out.push("IDOC tax documents");
  }
  return out;
}

function SchoolRow({
  step,
  residency,
  start,
  done,
  busy,
  onTick,
  onPlan,
  onRemove,
}: {
  step: SchoolStep;
  residency: Residency;
  start: number;
  done: boolean;
  busy: boolean;
  onTick: () => void;
  onPlan: (date: string | null) => Promise<boolean>;
  onRemove: () => void;
}) {
  const { school, rule, needsCss } = step;
  const forms = formsFor(rule, residency, needsCss);
  const planned = dueKey(step.task);
  const search = `https://www.google.com/search?q=${encodeURIComponent(
    `site:${school.domain} financial aid priority deadline ${cycleLabel(`${start}-${String((start + 1) % 100).padStart(2, "0")}`)}`,
  )}`;

  return (
    <div className="group/row flex gap-4 py-5">
      <Tick on={done} busy={busy} label={`${school.name} aid forms done`} onClick={onTick} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className={cn("text-[15px] font-semibold tracking-[-0.01em] transition-colors", done ? "text-muted-foreground" : "text-foreground")}>
              {school.name}
            </p>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              {school.city}, {stateName(school.state)}
              {!step.listed && " · added here"}
            </p>
            <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Forms it asks for">
              {forms.map((f) => (
                <li
                  key={f}
                  className={cn(
                    "inline-flex h-6 items-center rounded-md px-2 text-[11.5px] font-medium",
                    f === "CSS Profile" ? "bg-primary/10 text-primary" : "bg-muted text-foreground/80",
                  )}
                >
                  {f}
                </li>
              ))}
              {residency === "intl" && !needsCss && (
                <li className="text-[12px] leading-6 text-muted-foreground">
                  Not on College Board&rsquo;s list for international students: ask which form it uses.
                </li>
              )}
            </ul>
          </div>

          <div className="flex shrink-0 flex-col gap-1.5 sm:items-end">
            <DeadlineInput
              label={`${school.name} financial aid deadline`}
              value={planned}
              start={start}
              disabled={busy}
              onCommit={onPlan}
            />
            <span className="flex items-center gap-3 sm:justify-end">
              {planned && !done && (
                <span className="text-[12px] text-muted-foreground">
                  {daysUntil(planned) < 0 ? <span className="text-destructive">past due</span> : relative(planned)}
                </span>
              )}
              {!planned && (
                <a
                  href={search}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  Find it on {school.domain}
                  <ArrowUpRight className="h-3 w-3" aria-hidden />
                </a>
              )}
              {!step.listed && (
                <button
                  type="button"
                  onClick={onRemove}
                  disabled={busy}
                  aria-label={`Remove ${school.name} from your aid path`}
                  className="aq-btn inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              )}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * A college's aid deadline. A date field reports every keystroke as a date
 * (typing the year passes through 0002, 0020 and 0202), so nothing is written
 * until the student leaves the field or presses Enter, and only a date inside
 * the application year counts.
 */
function DeadlineInput({
  label,
  value,
  start,
  disabled,
  onCommit,
}: {
  label: string;
  value: string | null;
  start: number;
  disabled: boolean;
  onCommit: (date: string | null) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const [saved, setSaved] = useState(false);
  useEffect(() => setDraft(value ?? ""), [value]);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 1600);
    return () => clearTimeout(t);
  }, [saved]);

  const min = `${start - 1}-08-01`;
  const max = `${start + 1}-06-30`;

  const commit = async () => {
    const next = draft || null;
    if (next === (value ?? null)) return;
    if (next && !(/^\d{4}-\d{2}-\d{2}$/.test(next) && next >= min && next <= max)) {
      toast.error(`Pick a date between ${longDate(min)} and ${longDate(max)}.`);
      setDraft(value ?? "");
      return;
    }
    const ok = await onCommit(next);
    if (ok) setSaved(true);
    else setDraft(value ?? "");
  };

  return (
    <label className="flex items-center gap-2">
      <span className="text-[12px] text-muted-foreground">Aid deadline</span>
      <span className="relative">
        <input
          type="date"
          aria-label={label}
          value={draft}
          min={min}
          max={max}
          disabled={disabled}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              const el = e.currentTarget;
              setDraft(value ?? "");
              requestAnimationFrame(() => el.blur());
            }
          }}
          className="h-8 w-[9.5rem] rounded-lg border border-border bg-card px-2.5 text-[13px] tabular-nums text-foreground transition-colors hover:border-foreground/30 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-60 [color-scheme:light] dark:[color-scheme:dark]"
        />
        <AnimatePresence>
          {saved && (
            <motion.span
              className="pointer-events-none absolute -right-6 top-1/2 inline-flex -translate-y-1/2 text-primary"
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: DURATION.base, ease: EASE_OUT_EXPO }}
              aria-hidden
            >
              <Check className="h-4 w-4" />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </label>
  );
}

/* ---------------------------------------------------------------- empties */

function NoSchools() {
  return (
    <div className="mt-3 rounded-xl border border-dashed border-border px-5 py-6">
      <p className="text-[14.5px] font-medium text-foreground">No colleges yet.</p>
      <p className="mt-1 max-w-[56ch] text-[13px] leading-relaxed text-muted-foreground">
        Add the colleges you are applying to, here or on your college list, to see the forms each one asks for. You can
        also open any college below and add it from there.
      </p>
    </div>
  );
}

function ListNotes({ abroad, unknown }: { abroad: string[]; unknown: string[] }) {
  if (!abroad.length && !unknown.length) return null;
  const names = (xs: string[]) => (xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  return (
    <div className="mt-4 space-y-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
      {abroad.length > 0 && (
        <p>
          {names(abroad)} {abroad.length === 1 ? "is" : "are"} outside the U.S., where aid works differently: check{" "}
          {abroad.length === 1 ? "its" : "each one's"} own website.
        </p>
      )}
      {unknown.length > 0 && (
        <p>
          {names(unknown)} {unknown.length === 1 ? "is" : "are"} not in the federal four-year college data, so{" "}
          {unknown.length === 1 ? "it is" : "they are"} not listed here. Add {unknown.length === 1 ? "it" : "them"} by the
          name the federal data uses.
        </p>
      )}
    </div>
  );
}

/* --------------------------------------------------------- add a college */

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function AddCollege({ rows, path, onAdd }: { rows: School[]; path: Path; onAdd: (s: School) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const on = useMemo(() => new Set(path.schools.map((s) => s.school.id)), [path.schools]);
  const results = useMemo(() => {
    const q = norm(query);
    if (q.length < 2) return [];
    const words = q.split(" ");
    return rows
      .filter((s) => !on.has(s.id))
      .map((s) => ({ s, n: norm(`${s.name} ${s.city} ${s.state}`) }))
      .filter(({ n }) => words.every((w) => n.includes(w)))
      .sort((a, b) => Number(!a.n.startsWith(q)) - Number(!b.n.startsWith(q)) || (b.s.undergrads ?? 0) - (a.s.undergrads ?? 0))
      .slice(0, 30)
      .map(({ s }) => s);
  }, [rows, on, query]);

  const pick = async (s: School) => {
    setOpen(false);
    setQuery("");
    const ok = await onAdd(s);
    if (ok) toast.success(`${s.name} is on your aid path.`);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label="Add a college"
          className="aq-btn aq-gloss aq-white inline-flex h-9 items-center gap-2 rounded-full px-3 text-[13px] font-medium text-foreground"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          Add a college
          <ChevronsUpDown className="h-3.5 w-3.5 opacity-50" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(24rem,calc(100vw-2rem))] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search four-year colleges" value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty className="px-3 py-5 text-center text-[13px] text-muted-foreground">
              {norm(query).length < 2 ? "Type a college's name." : "No four-year college by that name."}
            </CommandEmpty>
            {results.length > 0 && (
              <CommandGroup>
                {results.map((s) => (
                  <CommandItem key={s.id} value={s.id} onSelect={() => void pick(s)} className="cursor-pointer flex-col items-start gap-0">
                    <span className="text-[13.5px] text-foreground">{s.name}</span>
                    <span className="text-[12px] text-muted-foreground">
                      {s.city}, {stateName(s.state)}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------ side panels */

function StatePanel({
  data,
  state,
  programs,
  future,
  cycle,
}: {
  data: AidPathData;
  state: string | null;
  programs: StateProgram[];
  future: boolean;
  cycle: string;
}) {
  if (!state) {
    return (
      <div>
        <h3 className="text-[14.5px] font-semibold text-foreground">Your state&rsquo;s aid</h3>
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          Most states give grants to students who file the FAFSA by the state&rsquo;s own date, often months before the
          federal one. Pick the state you live in to see it.
        </p>
      </div>
    );
  }
  const first = earliestStateDate(programs);
  const asap = stateIsAsap(programs);
  return (
    <div>
      <h3 className="text-[14.5px] font-semibold text-foreground">
        {stateName(state)} aid, {cycleLabel(future ? cycle : data.cycle)}
      </h3>
      {future ? (
        <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
          {stateName(state)}&rsquo;s dates for your year are not out yet. Federal Student Aid publishes them when the
          FAFSA opens.
        </p>
      ) : (
        <>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
            {first
              ? `File the FAFSA by ${longDate(first.date)} to keep every ${stateName(state)} program open to you.`
              : asap
                ? `${stateName(state)} gives aid until it runs out: file the FAFSA as soon as you can.`
                : `${stateName(state)} has no state date of its own. Your colleges' dates are the ones to meet.`}
            {first && asap ? " Some aid goes first come, first served, so sooner is better." : ""}
          </p>
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {programs.map((p, i) => (
              <li key={i} className="py-3">
                <p className="text-[13px] font-medium text-foreground">{p.title ?? (p.office ? "Colleges set the date" : "State deadline")}</p>
                <p className="mt-1 whitespace-pre-line text-[12.5px] leading-relaxed text-muted-foreground">{p.text}</p>
                {p.links.length > 0 && (
                  <p className="mt-1 flex flex-wrap gap-x-3">
                    {p.links.map((l) => (
                      <a
                        key={l.href}
                        href={l.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 text-[12.5px] font-medium text-foreground underline-offset-2 hover:underline"
                      >
                        {l.text}
                        <ArrowUpRight className="h-3 w-3" aria-hidden />
                      </a>
                    ))}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[12.5px] text-muted-foreground">
            Federal deadline: <span className="font-medium text-foreground">{longDate(data.federalDeadline)}</span>
          </p>
        </>
      )}
    </div>
  );
}

function IntlPanel() {
  return (
    <div>
      <h3 className="text-[14.5px] font-semibold text-foreground">Applying from outside the U.S.</h3>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
        The FAFSA and state aid are for U.S. citizens and eligible noncitizens. Colleges that give international
        students aid ask for the CSS Profile or a form of their own, and many ask for it with the application.
      </p>
      <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
        A U.S. citizen living abroad files the FAFSA: switch to U.S. student.
      </p>
    </div>
  );
}

/* ====================================================== in a college sheet */

/**
 * The forms one college asks for, inside its sheet on the Financial aid page,
 * with the button that puts it on the student's path.
 */
export function AidFormsSection({ aid, school }: { aid: Aid; school: School }) {
  const { view, residency } = aid;
  if (view.status !== "ready") return null;
  const rule = view.data.css.get(`${school.name}|${school.state}`) ?? null;
  const us = residency === "us";
  const needsCss = !!rule && (us ? rule.domestic : rule.international);
  const onPath = view.path.schools.find((s) => s.school.id === school.id);
  const lines: { name: string; text: string }[] = [];
  if (us) lines.push({ name: "FAFSA", text: "For federal and state aid. The college reads it too." });
  if (needsCss) {
    lines.push({ name: "CSS Profile", text: `College Board's form, for ${school.name}'s own grants.` });
    if (rule?.noncustodial) lines.push({ name: "Noncustodial parent Profile", text: "If your parents live apart, the other parent fills in a Profile too." });
    if (rule?.idoc) lines.push({ name: "IDOC", text: "Tax returns and other documents, uploaded to College Board after the Profile." });
  } else if (rule && us && rule.international) {
    lines.push({ name: "CSS Profile", text: "Only international applicants file it here." });
  } else if (rule && !us && rule.domestic) {
    lines.push({ name: "CSS Profile", text: "U.S. applicants file it here; ask which form international students use." });
  }

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
          Aid forms it asks for{us ? "" : ", international"}
        </h3>
        <span className="text-[11.5px] text-muted-foreground">{cycleLabel(view.data.cycle)}</span>
      </div>
      {lines.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {lines.map((l) => (
            <li key={l.name} className="px-4 py-3">
              <p className="text-[13.5px] font-medium text-foreground">{l.name}</p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">{l.text}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-border px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
          Not on College Board&rsquo;s CSS Profile list. Ask its aid office which form international applicants use.
        </p>
      )}
      <div className="mt-3">
        {onPath ? (
          <p className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
            <Check className="h-4 w-4 text-primary" aria-hidden />
            On your aid path{onPath.listed ? ", from your college list" : ""}.
          </p>
        ) : (
          <button
            type="button"
            disabled={aid.busy.size > 0}
            onClick={() =>
              void aid.addSchool(school).then((ok) => {
                if (ok) toast.success(`${school.name} is on your aid path.`);
              })
            }
            className="aq-btn aq-gloss aq-white inline-flex h-9 items-center gap-1.5 px-3 text-[13px] font-medium disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            Add to your aid path
          </button>
        )}
      </div>
    </section>
  );
}
