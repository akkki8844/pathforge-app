import { useMemo } from "react";
import { ArrowRight, CalendarPlus, CircleAlert, GraduationCap, ListPlus, Puzzle, SquareCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ToolCallsSection, type ToolCallEntry } from "@/components/ui/tool-calls-section";
import { describeCall, TOOL_SPECS, type AdvisorToolCall, type ToolName } from "@/lib/advisorTools";

/**
 * What the advisor did in one answer, folded into a single line: "Used 2
 * tools", with each tool's icon stacked beside it. Opening it lists every
 * call in order, and each one opens again to show what was sent and what
 * came back.
 *
 * Only settled calls come here. A call still waiting for the student's click,
 * or still running, keeps its full ToolActionCard, because that card is where
 * the decision is made.
 */

const CATEGORY: Record<ToolName, { id: string; name: string; icon: typeof ArrowRight }> = {
  navigate: { id: "navigate", name: "Pathforge", icon: ArrowRight },
  add_task: { id: "tasks", name: "Tasks", icon: SquareCheck },
  schedule_event: { id: "calendar", name: "Calendar", icon: CalendarPlus },
  add_application: { id: "colleges", name: "College list", icon: GraduationCap },
  add_outcome_item: { id: "outcomes", name: "Outcomes", icon: ListPlus },
  install_skill: { id: "skills", name: "Skills", icon: Puzzle },
  remove_skill: { id: "skills", name: "Skills", icon: Puzzle },
};

const ISO = /^\d{4}-\d{2}-\d{2}T/;

/** "dueAt" becomes "Due at"; ISO instants are shown in the reader's own time. */
function readableArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === "" || v == null) continue;
    const label = k
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
      .toLowerCase();
    const key = label.charAt(0).toUpperCase() + label.slice(1);
    out[key] =
      typeof v === "string" && ISO.test(v) && Number.isFinite(new Date(v).getTime())
        ? new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
        : typeof v === "string"
          ? v.replace(/_/g, " ")
          : v;
  }
  return out;
}

function headline(t: AdvisorToolCall): string {
  const spec = TOOL_SPECS[t.name];
  const what = describeCall(t.call);
  if (t.status === "rejected") return `Not allowed: ${what}`;
  if (t.status === "failed") return `That didn't work: ${what}`;
  if (t.status === "dismissed") return `Not added: ${what}`;
  return `${spec.doneLabel}: ${what}`;
}

export function AdvisorToolLog({ calls, className }: { calls: AdvisorToolCall[]; className?: string }) {
  const byId = useMemo(() => new Map(calls.map((c) => [c.id, c])), [calls]);

  const entries = useMemo<ToolCallEntry[]>(
    () =>
      calls.map((t) => ({
        tool_call_id: t.id,
        tool_name: t.name,
        tool_category: CATEGORY[t.name].id,
        integration_name: CATEGORY[t.name].name,
        message: headline(t),
        // A rejected call never ran, so its arguments are the placeholder it
        // was given, not what the model asked for. Only its reason is shown.
        inputs: t.status === "rejected" ? undefined : readableArgs(t.call.args as unknown as Record<string, unknown>),
        output: t.error || t.summary || undefined,
      })),
    [calls],
  );

  if (entries.length === 0) return null;

  return (
    <ToolCallsSection
      toolCalls={entries}
      className={cn("adv-tool-log", className)}
      iconSize={16}
      renderIcon={(entry, size) => {
        const call = entry.tool_call_id ? byId.get(entry.tool_call_id) : undefined;
        const bad = call?.status === "failed" || call?.status === "rejected";
        const skipped = call?.status === "dismissed";
        const Icon = bad ? CircleAlert : skipped ? X : CATEGORY[(call?.name ?? "navigate") as ToolName].icon;
        return (
          <span
            className={cn(
              "flex size-8 items-center justify-center rounded-full border border-[hsl(var(--adv-canvas))]",
              bad
                ? "bg-destructive/15 text-destructive"
                : skipped
                  ? "bg-[hsl(var(--adv-active))] text-[hsl(var(--adv-ink-3))]"
                  : "bg-[hsl(var(--adv-ok-soft))] text-[hsl(var(--adv-ok-ink))]",
            )}
          >
            <Icon aria-hidden="true" width={size} height={size} strokeWidth={2.2} />
          </span>
        );
      }}
    />
  );
}
