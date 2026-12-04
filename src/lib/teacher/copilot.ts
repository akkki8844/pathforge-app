import { supabase } from "@/integrations/supabase/client";
import { counsellorDb } from "@/integrations/supabase/counsellor";
import { commsDb } from "@/integrations/supabase/communications";
import { tidyName } from "@/lib/teacher/format";
import { functionErrorMessage } from "@/lib/functionError";
import type { Action } from "../../../supabase/functions/counsellor-copilot/actions";

export type { Action };

/**
 * The counsellor's copilot: one conversation that lives above the pages, so it
 * keeps going while the counsellor (or the copilot) moves between them.
 *
 * Replies carry actions. Ones that only touch the counsellor's workspace run
 * straight away; ones a student would see (messages, opportunity suggestions)
 * wait for an Approve.
 */

export type StepStatus = "pending" | "running" | "done" | "failed" | "dismissed";
export interface Step { action: Action; status: StepStatus; error?: string }
export interface Named { id: string; name: string }
export interface Turn {
  role: "user" | "assistant";
  content: string;
  students?: Named[];
  opportunities?: Named[];
  steps?: Step[];
}
interface State { open: boolean; sending: boolean; turns: Turn[] }

/** Fired after the copilot changes data, so mounted lists reload. */
export const COUNSELLOR_CHANGED = "pathforge:counsellor-changed";

let state: State = { open: false, sending: false, turns: [] };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const copilotStore = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export const STARTERS = [
  { label: "Plan my week", prompt: "Plan my week. Rank what needs me, add follow-ups where I've gone quiet on someone, and book meetings that are overdue." },
  { label: "Who is falling behind", prompt: "Who is behind or has the lowest profile score? For each, say what you'd look at first." },
  { label: "Clear my follow-ups", prompt: "Go through my open follow-ups. Close the ones that are clearly done and tell me which to chase." },
  { label: "Match opportunities", prompt: "Which verified opportunities fit my students? Suggest each one to the students it fits." },
];

/** Placeholder examples, using the counsellor's own students where there are some. */
export function copilotExamples(students: { full_name: string | null }[]): string[] {
  const first = students.flatMap((s) => {
    const n = s.full_name?.trim().split(/\s+/)[0];
    return n ? [tidyName(n)] : [];
  });
  const [a, b = a] = first;
  return [
    a ? `Book a check-in with ${a} on Friday at 4` : "Book a check-in for Friday at 4",
    "Who hasn't heard from me in two weeks?",
    b ? `Add a follow-up to look at ${b}'s college list next Monday` : "Add a follow-up for next Monday",
    "Message everyone marked behind about this week's deadlines",
    "Which opportunities fit my students, and who should get each?",
  ];
}

export const needsApproval = (a: Action) =>
  a.type === "message_students" || a.type === "suggest_opportunity";

const PAGE_PATH: Record<string, string> = {
  today: "/teacher",
  students: "/teacher/students",
  essays: "/teacher/essays",
  meetings: "/teacher/meetings",
  messages: "/teacher/messages",
  opportunities: "/teacher/opportunities",
  applications: "/teacher/applications",
  analytics: "/teacher/analytics",
  announcements: "/teacher/announcements",
};

export interface Env {
  page: string;
  go: (path: string) => void;
  /** Lets react-query lists refetch after a change. */
  refresh: () => void;
}

async function runAction(a: Action, me: string, env: Env): Promise<void> {
  const check = ({ error }: { error: unknown }) => {
    if (error) throw error;
  };
  switch (a.type) {
    case "open_page":
      env.go(a.page === "student" ? `/teacher/students/${a.student_id}` : PAGE_PATH[a.page]);
      return;
    case "add_followup":
      return check(await counsellorDb.from("counsellor_followups").insert({
        counsellor_id: me, student_id: a.student_id, due_date: a.due_date, note: a.note,
      }));
    case "complete_followup":
      return check(await counsellorDb.from("counsellor_followups")
        .update({ status: "done", completed_at: new Date().toISOString() })
        .eq("id", a.followup_id));
    case "log_interaction":
      return check(await counsellorDb.from("counsellor_interactions").insert({
        counsellor_id: me, student_id: a.student_id, kind: a.kind, summary: a.summary, occurred_at: a.occurred_at,
      }));
    case "add_note":
      return check(await counsellorDb.from("counsellor_student_notes").insert({
        counsellor_id: me, student_id: a.student_id, body: a.body,
      }));
    case "message_students":
      for (const id of a.student_ids) {
        const { data: cid, error } = await supabase.rpc("start_dm" as never, { _other_user_id: id } as never);
        if (error) throw error;
        check(await commsDb.from("messages").insert({
          conversation_id: cid as unknown as string, sender_id: me, body: a.body,
          reply_to_id: null, mentions: [], edited_at: null, deleted_at: null,
        }));
      }
      return;
    case "suggest_opportunity":
      return check(await counsellorDb.from("opportunity_assignments").upsert(
        a.student_ids.map((student_id) => ({ opportunity_id: a.opportunity_id, student_id, counsellor_id: me })),
        { onConflict: "opportunity_id,student_id", ignoreDuplicates: true },
      ));
  }
}

const day = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(undefined, {
    weekday: "short", day: "numeric", month: "short",
  });
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** A one-line title for a step, plus the text a counsellor approves when there is some. */
export function describe(a: Action, turn: Turn): { title: string; detail?: string } {
  const name = (id: string) => turn.students?.find((s) => s.id === id)?.name ?? "a student";
  const names = (ids: string[]) =>
    ids.length > 3 ? `${ids.slice(0, 2).map(name).join(", ")} and ${ids.length - 2} more` : ids.map(name).join(", ");
  switch (a.type) {
    case "open_page":
      return { title: a.page === "student" ? `Opened ${name(a.student_id!)}'s file` : `Opened ${a.page[0].toUpperCase()}${a.page.slice(1)}` };
    case "add_followup":
      return { title: `Follow-up for ${name(a.student_id)}, due ${day(a.due_date)}`, detail: a.note };
    case "complete_followup":
      return { title: "Marked a follow-up done" };
    case "log_interaction":
      return new Date(a.occurred_at) > new Date()
        ? { title: `Meeting with ${name(a.student_id)}, ${day(a.occurred_at)} at ${time(a.occurred_at)}`, detail: a.summary }
        : { title: `Logged a ${a.kind} with ${name(a.student_id)}`, detail: a.summary };
    case "add_note":
      return { title: `Private note on ${name(a.student_id)}'s file`, detail: a.body };
    case "message_students":
      return { title: `Message to ${names(a.student_ids)}`, detail: a.body };
    case "suggest_opportunity": {
      const opp = turn.opportunities?.find((o) => o.id === a.opportunity_id)?.name ?? "an opportunity";
      return { title: `Suggest ${opp} to ${names(a.student_ids)}` };
    }
  }
}

function patchStep(turnIndex: number, stepIndex: number, patch: Partial<Step>) {
  set({
    turns: state.turns.map((t, i) =>
      i !== turnIndex ? t : { ...t, steps: t.steps?.map((s, j) => (j === stepIndex ? { ...s, ...patch } : s)) },
    ),
  });
}

export async function runStep(turnIndex: number, stepIndex: number, env: Env) {
  const step = state.turns[turnIndex]?.steps?.[stepIndex];
  if (!step || step.status === "running" || step.status === "done") return;
  patchStep(turnIndex, stepIndex, { status: "running", error: undefined });
  try {
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user.id;
    if (!me) throw new Error("You are signed out.");
    await runAction(step.action, me, env);
    patchStep(turnIndex, stepIndex, { status: "done" });
    if (step.action.type !== "open_page") {
      window.dispatchEvent(new Event(COUNSELLOR_CHANGED));
      env.refresh();
    }
  } catch (e) {
    const message = (e as { message?: string })?.message ?? "Could not do that.";
    patchStep(turnIndex, stepIndex, { status: "failed", error: message });
  }
}

export const dismissStep = (turnIndex: number, stepIndex: number) =>
  patchStep(turnIndex, stepIndex, { status: "dismissed" });

/** What the server is told about an earlier turn: its text and what came of its actions. */
function historyLine(t: Turn): string {
  const steps = (t.steps ?? []).map((s) => `${describe(s.action, t).title} (${s.status})`);
  return steps.length ? `${t.content}\n[Actions: ${steps.join("; ")}]`.trim() : t.content;
}

/** The browser clock as an ISO string with its UTC offset. */
function localNow(): string {
  const d = new Date();
  const off = -d.getTimezoneOffset();
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const local = new Date(d.getTime() + off * 60_000).toISOString().slice(0, 19);
  return `${local}${off >= 0 ? "+" : "-"}${pad(off / 60)}:${pad(off % 60)}`;
}

export const openCopilot = () => set({ open: true });
export const closeCopilot = () => set({ open: false });
export const clearCopilot = () => set({ turns: [] });

export async function ask(text: string, env: Env): Promise<string | null> {
  const question = text.trim();
  if (!question || state.sending) return null;
  const history = state.turns.map((t) => ({ role: t.role, content: historyLine(t) }));
  set({ open: true, sending: true, turns: [...state.turns, { role: "user", content: question }] });

  const { data, error } = await supabase.functions.invoke("counsellor-copilot", {
    body: { message: question, history, page: env.page, now: localNow() },
  });
  const payload = data as
    | { answer?: string; students?: Named[]; opportunities?: Named[]; actions?: Action[]; error?: string }
    | null;

  if (error || payload?.error) {
    set({ sending: false, turns: state.turns.slice(0, -1) });
    return payload?.error ?? (await functionErrorMessage(error, "The copilot could not answer that. Try again in a moment."));
  }

  const steps: Step[] = (payload?.actions ?? []).map((action) => ({ action, status: "pending" }));
  set({
    sending: false,
    turns: [
      ...state.turns,
      { role: "assistant", content: payload?.answer ?? "", students: payload?.students, opportunities: payload?.opportunities, steps },
    ],
  });

  // Workspace-only steps run now, navigation last so the writes land first.
  const turnIndex = state.turns.length - 1;
  const order = steps
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !needsApproval(s.action))
    .sort((x, y) => Number(x.s.action.type === "open_page") - Number(y.s.action.type === "open_page"));
  for (const { i } of order) await runStep(turnIndex, i, env);
  return null;
}
