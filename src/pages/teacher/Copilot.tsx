import { useMemo } from "react";
import { Link } from "react-router-dom";
import { RotateCcw } from "lucide-react";
import { TeacherLayout } from "@/components/teacher/TeacherLayout";
import { Seo } from "@/components/Seo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTeacherRoster } from "@/hooks/useTeacherRoster";
import { useCopilot } from "@/hooks/useCopilot";
import { CopilotOrb } from "@/components/teacher/copilot/CopilotOrb";
import { CopilotThread } from "@/components/teacher/copilot/CopilotThread";
import { copilotExamples } from "@/lib/teacher/copilot";

/** The copilot at full size. Same conversation as the panel on every other page. */
export default function TeacherCopilot() {
  const { students, loading } = useTeacherRoster();
  const { turns, sending, clear } = useCopilot();
  const examples = useMemo(() => copilotExamples(students), [students]);
  const behind = students.filter((s) => s.status === "behind").length;

  return (
    <TeacherLayout>
      <Seo title="Copilot" description="Your assistant for your own cohort." path="/teacher/copilot" noindex />

      <div className="mx-auto flex h-[calc(100svh-9rem)] max-w-2xl flex-col">
        <header className="mb-5 flex items-center gap-3">
          <CopilotOrb size={44} busy={sending} />
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Copilot</h1>
            {loading ? (
              <Skeleton className="mt-1.5 h-4 w-48" />
            ) : (
              <p className="text-sm text-muted-foreground">
                {students.length
                  ? `Reading ${students.length} ${students.length === 1 ? "student" : "students"}${behind ? `, ${behind} behind` : ""}.`
                  : "No students linked to you yet."}
              </p>
            )}
          </div>
          {turns.length > 0 && (
            <Button variant="ghost" size="sm" onClick={clear} className="shrink-0 text-muted-foreground">
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Start over
            </Button>
          )}
        </header>

        {!loading && students.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            There is nothing to work on yet. Students appear once they join one of your{" "}
            <Link to="/teacher/classes" className="underline underline-offset-2">
              cohorts
            </Link>
            .
          </p>
        ) : (
          <CopilotThread examples={examples} autoFocus className="flex-1" />
        )}

        <p className="mt-2 text-[11px] text-muted-foreground">
          Answers come from your workspace and can still be wrong. Messages and opportunity suggestions wait for your
          approval.
        </p>
      </div>
    </TeacherLayout>
  );
}
