import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import {
  ArrowRight,
  Check,
  CircleAlert,
  Loader2,
  CalendarPlus,
  GraduationCap,
  ListPlus,
  Puzzle,
  SquareCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { EASE, SPRING_POP } from "@/components/landing/motion";
import {
  describeCall,
  TOOL_SPECS,
  type AdvisorToolCall,
} from "@/lib/advisorTools";

/**
 * The card for anything the advisor offers to do in the app, drawn like the
 * quest and deadline cards in the landing page's chat: a small capitals line
 * saying what it is, the thing itself in bold, and the choice as a black pill
 * beside a quiet "Not now".
 *
 * Every tool call renders one of these, including the ones that were
 * rejected: a silent side effect and a silently dropped action are both worse
 * than a small card saying what happened. Calls that need confirmation sit
 * here with their buttons until the student decides; nothing runs behind the
 * card. Once decided, the card stays as the receipt.
 */

const ICONS = {
  navigate: ArrowRight,
  add_outcome_item: ListPlus,
  add_task: SquareCheck,
  schedule_event: CalendarPlus,
  add_application: GraduationCap,
  install_skill: Puzzle,
  remove_skill: Puzzle,
} as const;

/** The confirming verb, saying exactly what the click does. */
const CONFIRM_LABEL: Partial<Record<AdvisorToolCall["name"], string>> = {
  add_outcome_item: "Add to outcomes",
  add_task: "Add task",
  schedule_event: "Add to calendar",
  add_application: "Add to my list",
  install_skill: "Install it",
  remove_skill: "Remove it",
};

export interface ToolActionCardProps {
  call: AdvisorToolCall;
  onConfirm: (id: string) => void;
  onDismiss: (id: string) => void;
}

export function ToolActionCard({ call, onConfirm, onDismiss }: ToolActionCardProps) {
  const reduce = useReducedMotion();
  const spec = TOOL_SPECS[call.name];
  const Icon = ICONS[call.name] ?? ArrowRight;
  const detail = describeCall(call.call);

  const isFailed = call.status === "failed";
  const isRejected = call.status === "rejected";
  const isDismissed = call.status === "dismissed";
  const isPending = call.status === "pending";
  const isRunning = call.status === "running";
  const isDone = call.status === "done";
  const asking = isPending && spec.requiresConfirmation;

  const kicker = isRejected
    ? "Not allowed"
    : isFailed
      ? "That didn't work"
      : isDismissed
        ? "Not added"
        : isDone
          ? spec.doneLabel
          : isRunning
            ? `${spec.pendingLabel}...`
            : spec.pendingLabel;

  // While it is waiting on the student, the buttons say what happens next; a
  // line repeating "waiting for you" under them is noise.
  const note = call.error || (asking ? "" : call.summary);

  return (
    <motion.div
      layout={reduce ? false : "position"}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SPRING_POP, opacity: { duration: 0.22 } }}
      style={{ transformOrigin: "0% 0%" }}
      role={asking ? "group" : undefined}
      aria-label={asking ? `${spec.pendingLabel}: ${detail}` : undefined}
      className={cn(
        "w-full max-w-[24rem] overflow-hidden rounded-[18px] border p-3.5",
        isFailed || isRejected
          ? "border-destructive/25 bg-destructive/[0.04]"
          : asking
            ? "border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-field))] shadow-[0_8px_24px_-14px_hsl(var(--adv-shadow)/0.35)]"
            : "border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-card))]",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
            isFailed || isRejected
              ? "bg-destructive/10 text-destructive"
              : isDone
                ? "bg-[hsl(var(--adv-ok-soft))] text-[hsl(var(--adv-ok-ink))]"
                : isRunning
                  ? "bg-[hsl(var(--adv-accent-soft))] text-[hsl(var(--adv-accent))]"
                  : "bg-[hsl(var(--adv-active))] text-[hsl(var(--adv-ink-2))]",
          )}
        >
          {isRunning ? (
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
          ) : isFailed || isRejected ? (
            <CircleAlert className="h-4 w-4" />
          ) : isDone ? (
            <Check className="h-4 w-4" strokeWidth={2.4} />
          ) : (
            <Icon className="h-4 w-4" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[hsl(var(--adv-ink-3))]">{kicker}</p>
          <p
            className={cn(
              "mt-0.5 break-words text-[14.5px] font-semibold leading-[1.3] text-[hsl(var(--adv-ink))]",
              isDismissed && "text-[hsl(var(--adv-ink-3))] line-through decoration-[hsl(var(--adv-ink-3)/0.5)]",
            )}
          >
            {detail}
          </p>
          {note && <p className="mt-1 text-[13px] leading-[1.45] text-[hsl(var(--adv-ink-3))]">{note}</p>}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {asking && (
          <motion.div
            key="ask"
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.4, delay: 0.18, ease: EASE }}
            className="mt-3 flex items-center gap-2 pl-11"
          >
            <button
              type="button"
              onClick={() => onConfirm(call.id)}
              className="aq-btn aq-gloss aq-raise inline-flex h-8 items-center rounded-full bg-[hsl(var(--adv-ink))] px-3.5 text-[13px] font-semibold text-[hsl(var(--adv-canvas))] transition-opacity hover:opacity-90 active:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))] focus-visible:ring-offset-2"
            >
              {CONFIRM_LABEL[call.name] ?? "Continue"}
            </button>
            <button
              type="button"
              onClick={() => onDismiss(call.id)}
              className="inline-flex h-8 items-center rounded-full px-3 text-[13px] font-medium text-[hsl(var(--adv-ink-2))] transition-colors hover:bg-[hsl(var(--adv-hover))] hover:text-[hsl(var(--adv-ink))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
            >
              Not now
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
