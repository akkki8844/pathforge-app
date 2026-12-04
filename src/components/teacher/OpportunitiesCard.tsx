import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardHead, Rise } from "@/components/dashboard/deck";
import type { RosterStudent } from "@/hooks/useTeacherRoster";
import { useOpportunities } from "@/hooks/useOpportunities";
import { daysLeftLabel, daysUntil, matchesStudent } from "@/lib/opportunities";

const T = {
  row: "text-[15px] font-medium leading-[1.35] tracking-[-0.012em]",
  body: "text-[14.5px] font-normal leading-[1.6] tracking-[-0.006em]",
  note: "text-[12.5px] font-normal leading-[1.5] tracking-[-0.003em]",
} as const;

/**
 * The next few verified opportunities that fit someone on the roster.
 *
 * "Shortlist 1–2 competitions" was the most common next step on student
 * profiles with nothing behind it. This puts the shortlist on the home page.
 */
export function OpportunitiesCard({ students }: { students: RosterStudent[] }) {
  const { data: opportunities = [], isLoading } = useOpportunities();

  const rows = useMemo(
    () =>
      opportunities
        .map((o) => ({ o, fits: students.filter((s) => matchesStudent(o, s)).length }))
        .filter((r) => r.fits > 0)
        .slice(0, 4),
    [opportunities, students],
  );

  return (
    <Rise delay={0.05}>
      <Card>
        <CardHead
          title="Opportunities closing soon"
          sub={
            rows.length === 0
              ? "Verified competitions and programmes that match your students appear here."
              : "Matched to your roster by intended major and grade."
          }
          to="/teacher/opportunities"
          action="All opportunities"
        />
        <div className="mt-6">
          {isLoading ? (
            <p className={cn("text-muted-foreground", T.body)}>Loading…</p>
          ) : rows.length === 0 ? (
            <p className={cn("max-w-[60ch] text-muted-foreground", T.body)}>
              Nothing open right now matches a student's major and grade.
            </p>
          ) : (
            <ul className="-mx-3 grid gap-px sm:grid-cols-2">
              {rows.map(({ o, fits }) => {
                const days = daysUntil(o.deadline);
                return (
                  <li key={o.id}>
                    <Link
                      to="/teacher/opportunities"
                      className="group flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-muted"
                    >
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-foreground", T.row)}>{o.name}</span>
                        <span className={cn("mt-0.5 block text-muted-foreground", T.note)}>
                          {o.deadline_label}{" "}
                          {new Date(`${o.deadline}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                          {" · "}
                          {daysLeftLabel(days)} · matches {fits} student{fits === 1 ? "" : "s"}
                        </span>
                      </span>
                      <ArrowUpRight className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>
    </Rise>
  );
}
