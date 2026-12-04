import { useMemo, useState } from "react";
import { Check, ExternalLink, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { counsellorDb, type OpportunityAssignmentRow } from "@/integrations/supabase/counsellor";
import { useOpportunities, useOpportunityAssignments } from "@/hooks/useOpportunities";
import { ALL_COUNTRIES, canonicalCountry } from "@/lib/countries";
import { FIELD_LABEL, daysLeftLabel, daysUntil, matchesStudent, type Opportunity } from "@/lib/opportunities";

type Status = OpportunityAssignmentRow["status"];

function countryCode(name: string | null | undefined): string | null {
  if (!name) return null;
  const canon = canonicalCountry(name);
  return ALL_COUNTRIES.find((c) => c.name === canon)?.code ?? null;
}

/**
 * Verified opportunities for the signed-in student: what their counsellor
 * suggested first, then what matches their major and grade, then a few
 * flagship ones from outside it so an undecided student still sees range.
 */
export function VerifiedOpportunities({
  major,
  grade,
  country,
}: {
  major: string | null;
  grade: string | null;
  country: string | null;
}) {
  const { user } = useAuth();
  const { data: opportunities = [] } = useOpportunities();
  const { data: assignments = [], refresh } = useOpportunityAssignments();
  const [busy, setBusy] = useState<string | null>(null);

  const groups = useMemo(() => {
    const code = countryCode(country);
    const open = opportunities.filter(
      (o) => o.countries.includes("ALL") || (code !== null && o.countries.includes(code)),
    );
    const byId = new Map(assignments.map((a) => [a.opportunity_id, a]));
    const live = (o: Opportunity) => byId.get(o.id)?.status !== "dismissed";
    const student = { intended_major: major, grade };
    const suggested = open.filter((o) => byId.get(o.id)?.counsellor_id && live(o));
    const matched = open.filter(
      (o) => !suggested.includes(o) && live(o) && matchesStudent(o, student),
    );
    const wider = open
      .filter((o) => !suggested.includes(o) && !matched.includes(o) && live(o) && o.prestige === "flagship")
      .slice(0, 3);
    return { suggested, matched, wider, byId };
  }, [opportunities, assignments, major, grade, country]);

  const setStatus = async (o: Opportunity, status: Status) => {
    if (!user) return;
    setBusy(o.id);
    const existing = groups.byId.get(o.id);
    const { error } = existing
      ? await counsellorDb.from("opportunity_assignments").update({ status }).eq("id", existing.id)
      : await counsellorDb
          .from("opportunity_assignments")
          .insert({ opportunity_id: o.id, student_id: user.id, status, counsellor_id: null });
    setBusy(null);
    if (error) {
      toast.error("Not saved", { description: error.message });
      return;
    }
    if (status === "registered") toast.success("Marked as registered. Your counsellor can see it.");
    refresh();
  };

  if (groups.suggested.length + groups.matched.length + groups.wider.length === 0) return null;

  const row = (o: Opportunity) => {
    const status = groups.byId.get(o.id)?.status;
    const days = daysUntil(o.deadline);
    return (
      <section key={o.id} aria-labelledby={`opp-${o.id}`} className="rounded-[0.625rem] border border-border bg-card p-3.5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <h3 id={`opp-${o.id}`} className="font-cluely text-[14px] font-semibold text-foreground">{o.name}</h3>
            <p className="text-[12px] text-muted-foreground">
              {o.deadline_label} {new Date(`${o.deadline}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
              {" · "}
              <span className={days <= 14 ? "font-medium text-destructive" : ""}>
                {daysLeftLabel(days)}
              </span>
              {o.cost ? ` · ${o.cost}` : ""}
            </p>
            <p className="text-[13px] text-foreground/90">{o.summary}</p>
            <p className="text-[11.5px] text-muted-foreground">
              {o.fields.map((f) => FIELD_LABEL[f]).join(" · ")}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <a href={o.url} target="_blank" rel="noopener noreferrer">
              <Button variant="outline" size="sm" className="h-8 gap-1.5">
                <ExternalLink className="h-3.5 w-3.5" /> Details
              </Button>
            </a>
            {status === "registered" ? (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium text-foreground">
                <Check className="h-3.5 w-3.5" /> Registered
              </span>
            ) : (
              <>
                <Button
                  size="sm"
                  variant={status === "interested" ? "secondary" : "outline"}
                  className="h-8 gap-1.5"
                  disabled={busy === o.id}
                  onClick={() => setStatus(o, status === "interested" ? "registered" : "interested")}
                >
                  {status === "interested" ? <Check className="h-3.5 w-3.5" /> : <Star className="h-3.5 w-3.5" />}
                  {status === "interested" ? "I registered" : "Interested"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0"
                  disabled={busy === o.id}
                  onClick={() => setStatus(o, "dismissed")}
                  aria-label={`Hide ${o.name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>
        </div>
      </section>
    );
  };

  return (
    <section className="mb-8 flex flex-col gap-3" aria-label="Verified deadlines">
      {groups.suggested.map(row)}
      {groups.matched.map(row)}
      {groups.wider.map(row)}
    </section>
  );
}
