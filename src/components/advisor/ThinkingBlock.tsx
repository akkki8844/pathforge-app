import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { TypingDot } from "@/components/landing/motionKit";

/**
 * The advisor's thinking, above its answer.
 *
 * While the model works it is the landing page's thinking bubble - three
 * blue dots, a word or whatever the server says it is doing, and the seconds
 * once they matter - over a short window of the reasoning scrolling past,
 * faded at the top so it never reads as a wall. The window is a fixed height,
 * so the page does not grow under the reader while the answer is still to
 * come.
 *
 * Once the answer starts, it folds to one line, "Thought for 12s", which opens
 * into the whole trace on a thin rail. The trace's paragraphs are the model's
 * own; nothing is summarised or relabelled on the way through.
 */

const THINKING_KEYWORDS = [
  "Thinking",
  "Considering",
  "Weighing it up",
  "Working it through",
  "Pulling it together",
  "Checking the details",
] as const;

/** Round-robin from a random start: no repeats back-to-back, no first-item bias. */
let keywordCursor = Math.floor(Math.random() * THINKING_KEYWORDS.length);
export function nextThinkingKeyword(): string {
  const word = THINKING_KEYWORDS[keywordCursor % THINKING_KEYWORDS.length];
  keywordCursor += 1;
  return word;
}

export interface ThinkingBlockProps {
  /** Reasoning streamed so far. */
  reasoning: string;
  /** True while the model is still working on this turn. */
  streaming: boolean;
  /** Seconds elapsed for this turn. */
  seconds: number;
  /** The word held for this turn. */
  keyword: string;
  /** Server status line, e.g. "Searching the web". */
  status?: string | null;
  /** Whether any of the answer has arrived. */
  hasAnswer: boolean;
}

export function ThinkingBlock({ reasoning, streaming, seconds, keyword, status, hasAnswer }: ThinkingBlockProps) {
  const reduce = useReducedMotion();
  const panelId = useId();
  const hasReasoning = reasoning.trim().length > 0;
  const [open, setOpen] = useState(false);

  const steps = useMemo(
    () =>
      reasoning
        .split(/\n{2,}/)
        .map((s) => s.trim())
        .filter(Boolean),
    [reasoning],
  );

  // The live window follows the newest line.
  const liveRef = useRef<HTMLDivElement>(null);
  const live = streaming && !hasAnswer;
  useLayoutEffect(() => {
    if (!live) return;
    const el = liveRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [reasoning, live]);

  if (live) {
    // The landing page's "thinking" bubble: three blue dots and a word. What
    // the server says it is doing ("Searching the web") replaces the word, and
    // the seconds sit beside it once the wait is long enough to notice.
    return (
      <div aria-live="polite">
        <div className="adv-b adv-b-ai inline-flex items-center gap-2.5 !py-2.5">
          <span aria-hidden className="flex items-center gap-[3px]">
            {[0, 1, 2].map((d) => (
              <TypingDot key={d} index={d} className="h-[7px] w-[7px] rounded-full bg-[hsl(var(--adv-accent))]" />
            ))}
          </span>
          <span className="text-[14px] text-[hsl(var(--adv-ink-3))]">{status || keyword}</span>
          {seconds >= 3 && (
            <span className="text-[13px] tabular-nums text-[hsl(var(--adv-ink-3))]">{seconds}s</span>
          )}
        </div>
        {hasReasoning && (
          <div
            ref={liveRef}
            className="mt-2.5 ml-[6px] max-h-[7.5rem] overflow-hidden border-l border-[hsl(var(--adv-line-strong))] pl-[14px] [mask-image:linear-gradient(to_bottom,transparent,#000_45%)]"
          >
            <p className="whitespace-pre-wrap pb-0.5 text-[13.5px] leading-[1.65] text-[hsl(var(--adv-ink-3))]">
              {reasoning}
            </p>
          </div>
        )}
      </div>
    );
  }

  // Nothing to open and nothing in flight: the answer speaks for itself.
  if (!hasReasoning) return null;

  return (
    <div className="mb-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="group -ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[13.5px] text-[hsl(var(--adv-ink-3))] transition-colors hover:text-[hsl(var(--adv-ink))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
      >
        <span>{`Thought for ${Math.max(1, seconds)}s`}</span>
        <ChevronRight
          size={15}
          strokeWidth={1.75}
          className={cn("transition-transform duration-200", open && "rotate-90")}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            key="trace"
            initial={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            animate={reduce ? { opacity: 1 } : { height: "auto", opacity: 1 }}
            exit={reduce ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-1.5 ml-[6px] space-y-2.5 border-l border-[hsl(var(--adv-line-strong))] pb-1 pl-[18px]">
              {steps.map((step, i) => (
                <p key={i} className="whitespace-pre-wrap text-[13.5px] leading-[1.65] text-[hsl(var(--adv-ink-3))]">
                  {step}
                </p>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
