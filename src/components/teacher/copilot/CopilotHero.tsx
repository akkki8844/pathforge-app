import { useMemo } from "react";
import { useCopilot } from "@/hooks/useCopilot";
import type { RosterStudent } from "@/hooks/useTeacherRoster";
import type { Followup } from "@/hooks/useCounselorFollowups";
import type { InactiveStudent } from "@/hooks/useCounselorActivity";
import type { PendingEssay } from "@/hooks/useCounsellorQueue";
import { todayValue } from "@/lib/teacher/followups";
import { CopilotOrb } from "./CopilotOrb";
import { STARTERS, copilotExamples } from "@/lib/teacher/copilot";
import { CopilotComposer } from "./CopilotComposer";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The top of the counsellor home: hand the copilot the day, starting from what the data says needs doing. */
export function CopilotHero({
  students,
  followups,
  inactive,
  essays,
}: {
  students: RosterStudent[];
  followups: Followup[];
  inactive: InactiveStudent[];
  essays: PendingEssay[];
}) {
  const { ask, sending } = useCopilot();
  const examples = useMemo(() => copilotExamples(students), [students]);

  const suggestions = useMemo(() => {
    const out: { label: string; prompt: string }[] = [];
    const quiet = [...inactive].sort((a, b) => b.daysInactive - a.daysInactive)[0];
    if (quiet) {
      const first = quiet.display_name.includes("@") ? quiet.display_name.split("@")[0] : quiet.display_name.split(/\s+/)[0];
      const how = quiet.daysInactive >= 999 ? "has never been active" : `has been quiet for ${quiet.daysInactive} days`;
      out.push({
        label: `Check in with ${first}`,
        prompt: `${quiet.display_name} ${how}. Draft a short check-in message to them and add a follow-up for three days from now.`,
      });
    }
    const today = todayValue();
    const overdue = followups.filter((f) => f.status === "open" && f.due_date < today).length;
    if (overdue) {
      out.push({
        label: `Clear ${plural(overdue, "overdue follow-up")}`,
        prompt: "Go through my overdue follow-ups. Close the ones that are clearly done and tell me which to chase.",
      });
    }
    if (essays.length) {
      out.push({
        label: `${plural(essays.length, "essay")} waiting`,
        prompt: "List the essays waiting on my review, oldest first, and open the essay queue.",
      });
    }
    const behind = students.filter((s) => s.status === "behind").length;
    if (behind) {
      out.push({
        label: `${plural(behind, "student")} behind`,
        prompt: "Who is behind? For each, say what you would do first and add a follow-up for this week.",
      });
    }
    return [...out, ...STARTERS].slice(0, 4);
  }, [inactive, followups, essays, students]);

  return (
    <section aria-label="Copilot" className="rounded-[1.5rem] border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <CopilotOrb size={40} busy={sending} />
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">What should I take care of?</h2>
          <p className="text-[13px] text-muted-foreground">
            I handle your workspace and ask before anything reaches a student.
          </p>
        </div>
      </div>
      <div className="mt-4">
        <CopilotComposer onSubmit={ask} busy={sending} examples={examples} large />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <button
            key={s.label}
            type="button"
            disabled={sending}
            onClick={() => ask(s.prompt)}
            className="aq-btn aq-gloss aq-white rounded-full px-3 py-1.5 text-[13px] font-medium text-foreground disabled:opacity-50"
          >
            {s.label}
          </button>
        ))}
      </div>
    </section>
  );
}
