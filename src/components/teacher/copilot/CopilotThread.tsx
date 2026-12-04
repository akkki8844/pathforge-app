import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertCircle, ArrowUpRight, Check, Circle, Loader2, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCopilot } from "@/hooks/useCopilot";
import { STARTERS, describe, needsApproval, type Step, type Turn } from "@/lib/teacher/copilot";
import { CopilotOrb } from "./CopilotOrb";
import { CopilotComposer } from "./CopilotComposer";

const fade = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const },
};

/** The conversation: answers, the actions each one took or proposes, and the input. */
export function CopilotThread({ examples, autoFocus, className }: { examples: string[]; autoFocus?: boolean; className?: string }) {
  const { turns, sending, ask, approve, dismiss } = useCopilot();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [turns, sending]);

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="min-h-0 flex-1 overflow-y-auto px-1">
        {turns.length === 0 && !sending && (
          <div className="py-2">
            <p className="text-[13px] text-muted-foreground">
              Ask about your students, or tell me what to do. I can add follow-ups, book meetings, keep notes, message
              students and suggest opportunities. Anything a student would see waits for your OK.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {STARTERS.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => ask(s.prompt)}
                  className="aq-btn aq-gloss aq-white rounded-full px-3 py-1.5 text-[13px] font-medium text-foreground"
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-4 pb-3">
          <AnimatePresence initial={false}>
            {turns.map((t, i) =>
              t.role === "user" ? (
                <motion.div key={i} {...fade} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-[hsl(var(--chat-out))] px-3.5 py-2 text-sm text-[hsl(var(--chat-out-ink))]">
                    {t.content}
                  </p>
                </motion.div>
              ) : (
                <motion.div key={i} {...fade} className="flex gap-2.5">
                  <CopilotOrb size={24} className="mt-0.5" />
                  <Answer
                    turn={t}
                    onApprove={(j) => approve(i, j)}
                    onDismiss={(j) => dismiss(i, j)}
                  />
                </motion.div>
              ),
            )}
          </AnimatePresence>

          {sending && (
            <div className="flex items-center gap-2.5">
              <CopilotOrb size={24} busy />
              <span className="cp-shimmer text-sm">Working through your cohort</span>
            </div>
          )}
          <div ref={end} />
        </div>
      </div>

      <div className="pt-2">
        <CopilotComposer onSubmit={ask} busy={sending} examples={examples} autoFocus={autoFocus} />
      </div>
    </div>
  );
}

function Answer({ turn, onApprove, onDismiss }: { turn: Turn; onApprove: (step: number) => void; onDismiss: (step: number) => void }) {
  const steps = turn.steps ?? [];
  const waiting = steps.map((s, j) => ({ s, j })).filter(({ s }) => s.status === "pending" && needsApproval(s.action));

  return (
    <div className="min-w-0 flex-1 text-sm">
      {turn.content && (
        <div className="prose prose-sm max-w-none text-foreground dark:prose-invert [&_li]:my-0.5 [&_ol]:my-1 [&_p]:my-1 [&_ul]:my-1">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{turn.content}</ReactMarkdown>
        </div>
      )}

      {steps.length > 0 && (
        <ol className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {steps.map((s, j) => (
            <StepRow key={j} step={s} turn={turn} onApprove={() => onApprove(j)} onDismiss={() => onDismiss(j)} />
          ))}
        </ol>
      )}

      {waiting.length > 1 && (
        <Button size="sm" className="mt-2 rounded-full" onClick={() => waiting.forEach(({ j }) => onApprove(j))}>
          Approve all {waiting.length}
        </Button>
      )}

      {!!turn.students?.length && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {turn.students.map((s) => (
            <Link
              key={s.id}
              to={`/teacher/students/${s.id}`}
              className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[12px] text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
            >
              {s.name}
              <ArrowUpRight className="h-3 w-3" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

const ICON = {
  pending: <Circle className="h-3.5 w-3.5 text-muted-foreground" />,
  running: <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />,
  done: <Check className="h-3.5 w-3.5 text-primary" strokeWidth={3} />,
  failed: <AlertCircle className="h-3.5 w-3.5 text-destructive" />,
  dismissed: <Minus className="h-3.5 w-3.5 text-muted-foreground" />,
};

function StepRow({ step, turn, onApprove, onDismiss }: { step: Step; turn: Turn; onApprove: () => void; onDismiss: () => void }) {
  const { title, detail } = describe(step.action, turn);
  const asking = step.status === "pending" && needsApproval(step.action);
  const isMessage = step.action.type === "message_students";

  return (
    <li className="px-3 py-2.5">
      <div className="flex items-start gap-2.5">
        <span className="mt-[3px] flex h-3.5 w-3.5 items-center justify-center">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={step.status}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.4, opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              {ICON[step.status]}
            </motion.span>
          </AnimatePresence>
        </span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-[13px] font-medium text-foreground", step.status === "dismissed" && "text-muted-foreground line-through")}>
            {title}
          </p>
          {detail && (
            <p
              className={cn(
                "mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-muted-foreground",
                isMessage && "rounded-lg bg-muted/60 px-2.5 py-2 text-foreground",
              )}
            >
              {detail}
            </p>
          )}
          {step.status === "failed" && <p className="mt-1 text-[12px] text-destructive">{step.error}</p>}
          {asking && (
            <div className="mt-2 flex gap-2">
              <Button size="sm" className="h-8 rounded-full px-3.5" onClick={onApprove}>
                {isMessage ? "Send" : "Approve"}
              </Button>
              <Button size="sm" variant="ghost" className="h-8 rounded-full px-3" onClick={onDismiss}>
                Skip
              </Button>
            </div>
          )}
          {step.status === "failed" && (
            <Button size="sm" variant="outline" className="mt-2 h-8 rounded-full px-3" onClick={onApprove}>
              Try again
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
