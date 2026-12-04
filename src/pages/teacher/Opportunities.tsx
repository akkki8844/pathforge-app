import { useMemo, useState } from "react";
import { Calendar, ExternalLink, Loader2, Send, Sparkles, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { TeacherLayout } from "@/components/teacher/TeacherLayout";
import { Seo } from "@/components/Seo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { counsellorDb } from "@/integrations/supabase/counsellor";
import { useAuth } from "@/contexts/AuthContext";
import { useTeacherRoster, type RosterStudent } from "@/hooks/useTeacherRoster";
import { useOpportunities, useOpportunityAssignments } from "@/hooks/useOpportunities";
import { TONE_BADGE } from "@/lib/teacher/status";
import { studentName } from "@/lib/teacher/format";
import {
  FIELD_LABEL, daysLeftLabel, daysUntil, digestMessage, matchesStudent,
  type Opportunity, type OpportunityField,
} from "@/lib/opportunities";

const DEFAULT_INTRO =
  "Here are opportunities closing soon. Pick one that fits what you already care about, then tell me so we can put the deadline on your Journey.";

/**
 * The opportunities digest.
 *
 * A curated list of competitions and programmes whose deadlines were checked
 * on the organiser's page, matched against the roster by intended major and
 * grade. From here a counsellor suggests an opportunity to the students it
 * fits (it appears on their Activities page) or sends a digest of several to
 * their notification bell through the same broadcast Announcements uses.
 */
export default function TeacherOpportunities() {
  const { user } = useAuth();
  const { students } = useTeacherRoster();
  const { data: opportunities = [], isLoading } = useOpportunities();
  const studentIds = useMemo(() => students.map((s) => s.user_id), [students]);
  const { data: assignments = [], refresh } = useOpportunityAssignments(studentIds);

  const [field, setField] = useState<OpportunityField | "all">("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [intro, setIntro] = useState(DEFAULT_INTRO);
  const [audience, setAudience] = useState<"matched" | "roster">("matched");
  const [busy, setBusy] = useState<string | null>(null);

  const matches = useMemo(() => {
    const m = new Map<string, RosterStudent[]>();
    for (const o of opportunities) m.set(o.id, students.filter((s) => matchesStudent(o, s)));
    return m;
  }, [opportunities, students]);

  const fieldsInUse = useMemo(
    () => [...new Set(opportunities.flatMap((o) => o.fields))].sort(),
    [opportunities],
  );
  const shown = opportunities.filter((o) => field === "all" || o.fields.includes(field));

  const closingSoon = opportunities.filter((o) => daysUntil(o.deadline) <= 14).length;
  const matchedStudents = new Set([...matches.values()].flat().map((s) => s.user_id)).size;
  const registered = assignments.filter((a) => a.status === "registered").length;

  const chosen = opportunities.filter((o) => selected.has(o.id));
  const recipients = useMemo(() => {
    if (audience === "roster") return studentIds;
    return [...new Set(chosen.flatMap((o) => (matches.get(o.id) ?? []).map((s) => s.user_id)))];
  }, [audience, chosen, matches, studentIds]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const suggest = async (o: Opportunity) => {
    if (!user) return;
    const already = new Set(assignments.filter((a) => a.opportunity_id === o.id).map((a) => a.student_id));
    const rows = (matches.get(o.id) ?? [])
      .filter((s) => !already.has(s.user_id))
      .map((s) => ({ opportunity_id: o.id, student_id: s.user_id, counsellor_id: user.id }));
    if (rows.length === 0) return;
    setBusy(o.id);
    const { error } = await counsellorDb
      .from("opportunity_assignments")
      .upsert(rows, { onConflict: "opportunity_id,student_id", ignoreDuplicates: true });
    setBusy(null);
    if (error) {
      toast.error("Not suggested", { description: error.message });
      return;
    }
    toast.success(`Suggested to ${rows.length} student${rows.length === 1 ? "" : "s"}`);
    refresh();
  };

  const sendDigest = async () => {
    if (chosen.length === 0 || recipients.length === 0) return;
    setBusy("digest");
    const { data, error } = await supabase.rpc("send_notification_broadcast", {
      _title: `Opportunities digest: ${chosen.length} closing soon`,
      _message: digestMessage(chosen, intro),
      _audience_type: "users",
      _audience_school_id: null,
      _audience_grade: null,
      _audience_user_ids: recipients,
    });
    setBusy(null);
    if (error) {
      toast.error("Digest not sent", { description: error.message });
      return;
    }
    const count = (data as { recipient_count?: number } | null)?.recipient_count ?? recipients.length;
    toast.success(`Digest sent to ${count} student${count === 1 ? "" : "s"}`);
    setSelected(new Set());
  };

  return (
    <TeacherLayout>
      <Seo
        title="Opportunities"
        description="Competitions and programmes closing soon, matched to your roster."
        path="/teacher/opportunities"
        noindex
      />
      <div className="space-y-6">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
              <Sparkles className="h-5 w-5 text-accent" /> Opportunities
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Competitions and programmes with deadlines checked on the organiser's page, matched to
              your students by intended major and grade. Suggest one to the students it fits, or tick
              several and send a digest.
            </p>
          </div>
          <Select value={field} onValueChange={(v) => setField(v as OpportunityField | "all")}>
            <SelectTrigger className="w-full sm:w-[200px]" aria-label="Filter by field">
              <SelectValue placeholder="Field" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All fields</SelectItem>
              {fieldsInUse.map((f) => (
                <SelectItem key={f} value={f}>{FIELD_LABEL[f]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </header>

        {/* Summary */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: "Open now", value: opportunities.length },
            { label: "Closing in 14 days", value: closingSoon },
            { label: "Students matched", value: matchedStudents },
            { label: "Registered", value: registered },
          ].map((t) => (
            <div key={t.label} className="card-elevated p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{t.label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">{isLoading ? "—" : t.value}</p>
            </div>
          ))}
        </div>

        {/* Digest composer */}
        <section className="card-elevated space-y-3 p-4" aria-labelledby="digest-h">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <h2 id="digest-h" className="text-sm font-semibold text-foreground">Digest</h2>
            <p className="text-xs text-muted-foreground">
              {chosen.length === 0
                ? "Tick opportunities below to include them."
                : `${chosen.length} selected · ${recipients.length} recipient${recipients.length === 1 ? "" : "s"}`}
            </p>
          </div>
          <Textarea
            id="digest-intro"
            value={intro}
            onChange={(e) => setIntro(e.target.value)}
            rows={2}
            aria-label="Digest introduction"
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Select value={audience} onValueChange={(v) => setAudience(v as "matched" | "roster")}>
              <SelectTrigger className="w-full sm:w-[300px]" aria-label="Who receives the digest">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="matched">Students who match a selected opportunity</SelectItem>
                <SelectItem value="roster">Everyone on my roster</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={sendDigest} disabled={busy !== null || chosen.length === 0 || recipients.length === 0}>
              {busy === "digest" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Send digest
            </Button>
          </div>
        </section>

        {/* List */}
        <div className="space-y-3">
          {isLoading ? (
            <div className="card-elevated flex items-center gap-2 p-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : shown.length === 0 ? (
            <div className="card-elevated p-6 text-sm text-muted-foreground">
              {opportunities.length === 0
                ? "No open, recently verified opportunities right now. New ones are added as their dates are confirmed."
                : "Nothing in this field is open right now. Pick another field."}
            </div>
          ) : (
            shown.map((o) => {
              const days = daysUntil(o.deadline);
              const fits = matches.get(o.id) ?? [];
              const mine = assignments.filter((a) => a.opportunity_id === o.id);
              const unassigned = fits.filter((s) => !mine.some((a) => a.student_id === s.user_id));
              const count = (st: string) => mine.filter((a) => a.status === st).length;
              return (
                <article key={o.id} className="card-elevated p-4">
                  <div className="flex flex-wrap items-start gap-3 sm:flex-nowrap">
                    <Checkbox
                      id={`pick-${o.id}`}
                      checked={selected.has(o.id)}
                      onCheckedChange={() => toggle(o.id)}
                      aria-label={`Include ${o.name} in the digest`}
                      className="mt-1"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-foreground">{o.name}</h3>
                        <Badge variant="outline" className={`text-[10px] ${days <= 14 ? TONE_BADGE.bad : ""}`}>
                          <Calendar className="mr-1 h-2.5 w-2.5" />
                          {o.deadline_label} {new Date(`${o.deadline}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {daysLeftLabel(days)}
                        </Badge>
                        {o.prestige === "flagship" && <Badge variant="secondary" className="text-[10px]">Flagship</Badge>}
                      </div>
                      <p className="text-xs text-muted-foreground">{o.organizer}</p>
                      <p className="text-sm text-foreground/90">{o.summary}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {o.fields.map((f) => (
                          <Badge key={f} variant="outline" className="text-[10px]">{FIELD_LABEL[f]}</Badge>
                        ))}
                        {o.cost && <span className="text-xs text-muted-foreground">· {o.cost}</span>}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {fits.length === 0
                          ? "No one on your roster matches by major and grade."
                          : `Matches ${fits.length}: ${fits.map(studentName).join(", ")}`}
                        {mine.length > 0 &&
                          ` · Suggested ${count("suggested")}, interested ${count("interested")}, registered ${count("registered")}`}
                      </p>
                    </div>
                    {/* Under the text on phones, a column on the right from sm up. */}
                    <div className="flex w-full shrink-0 gap-2 pl-7 sm:w-auto sm:flex-col sm:pl-0">
                      <a href={o.url} target="_blank" rel="noopener noreferrer">
                        <Button variant="outline" size="sm" className="h-8 w-full">
                          <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> View
                        </Button>
                      </a>
                      <Button
                        size="sm"
                        className="h-8"
                        disabled={busy !== null || unassigned.length === 0}
                        onClick={() => suggest(o)}
                        title={unassigned.length === 0 ? "Every matching student already has it" : undefined}
                      >
                        {busy === o.id ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <UserPlus className="mr-1.5 h-3.5 w-3.5" />}
                        Suggest{unassigned.length > 0 ? ` to ${unassigned.length}` : ""}
                      </Button>
                    </div>
                  </div>
                  <p className="mt-2 pl-7 text-[11px] text-muted-foreground">
                    Dates checked {new Date(`${o.last_verified_at}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}. Confirm on the organiser's page before registering.
                  </p>
                </article>
              );
            })
          )}
        </div>
      </div>
    </TeacherLayout>
  );
}
