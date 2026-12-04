// The actions the copilot can take, and the check every model-proposed call
// passes before it reaches the browser. The browser runs them under the
// counsellor's own session, so RLS still applies; this check just drops calls
// that name a student, follow-up or opportunity outside the snapshot.

export const PAGES = [
  "today", "students", "student", "essays", "meetings", "messages",
  "opportunities", "applications", "analytics", "announcements",
] as const;

const KINDS = ["call", "email", "meeting", "chat", "other"] as const;

export type Action =
  | { type: "open_page"; page: (typeof PAGES)[number]; student_id?: string }
  | { type: "add_followup"; student_id: string; due_date: string; note: string }
  | { type: "complete_followup"; followup_id: string }
  | { type: "log_interaction"; student_id: string; kind: (typeof KINDS)[number]; summary: string; occurred_at: string }
  | { type: "add_note"; student_id: string; body: string }
  | { type: "message_students"; student_ids: string[]; body: string }
  | { type: "suggest_opportunity"; opportunity_id: string; student_ids: string[] };

export interface Known {
  students: Set<string>;
  followups: Set<string>;
  opportunities: Set<string>;
}

const str = { type: "string" } as const;
const ids = { type: "array", items: str } as const;
const fn = (name: string, description: string, properties: Record<string, unknown>, required: string[]) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required } },
});

export const TOOLS = [
  fn("open_page", "Take the counsellor to a page. Use page 'student' with student_id for one student's file.",
    { page: { type: "string", enum: PAGES }, student_id: str }, ["page"]),
  fn("add_followup", "Add a follow-up reminder for one student on the counsellor's list.",
    { student_id: str, due_date: { type: "string", description: "YYYY-MM-DD" }, note: str }, ["student_id", "due_date", "note"]),
  fn("complete_followup", "Mark one of the counsellor's open follow-ups done.",
    { followup_id: str }, ["followup_id"]),
  fn("log_interaction", "Log a contact with a student, or book a meeting by logging kind 'meeting' at a future time.",
    { student_id: str, kind: { type: "string", enum: KINDS }, summary: str, occurred_at: { type: "string", description: "ISO 8601 date-time" } },
    ["student_id", "kind", "summary", "occurred_at"]),
  fn("add_note", "Save a private note on a student's file. Students never see these.",
    { student_id: str, body: str }, ["student_id", "body"]),
  fn("message_students", "Send a direct message to one or more students. The counsellor approves it before it is sent.",
    { student_ids: ids, body: str }, ["student_ids", "body"]),
  fn("suggest_opportunity", "Put a verified opportunity in front of students. The counsellor approves it first.",
    { opportunity_id: str, student_ids: ids }, ["opportunity_id", "student_ids"]),
];

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isDateTime = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v));

/** One model tool call -> a checked action, or null when it does not hold up. */
export function toAction(name: string, rawArgs: string, known: Known): Action | null {
  let a: Record<string, unknown>;
  try {
    a = JSON.parse(rawArgs || "{}");
  } catch {
    return null;
  }
  const student = (v: unknown) => (typeof v === "string" && known.students.has(v) ? v : null);
  const students = (v: unknown) =>
    Array.isArray(v) ? [...new Set(v.filter((s): s is string => student(s) !== null))].slice(0, 40) : [];

  switch (name) {
    case "open_page": {
      const page = PAGES.find((p) => p === a.page);
      if (!page) return null;
      if (page !== "student") return { type: "open_page", page };
      const id = student(a.student_id);
      return id ? { type: "open_page", page, student_id: id } : null;
    }
    case "add_followup": {
      const id = student(a.student_id), note = text(a.note, 500);
      return id && note && isDate(a.due_date)
        ? { type: "add_followup", student_id: id, due_date: a.due_date as string, note }
        : null;
    }
    case "complete_followup":
      return typeof a.followup_id === "string" && known.followups.has(a.followup_id)
        ? { type: "complete_followup", followup_id: a.followup_id }
        : null;
    case "log_interaction": {
      const id = student(a.student_id), summary = text(a.summary, 1000);
      const kind = KINDS.find((k) => k === a.kind);
      return id && summary && kind && isDateTime(a.occurred_at)
        ? { type: "log_interaction", student_id: id, kind, summary, occurred_at: a.occurred_at as string }
        : null;
    }
    case "add_note": {
      const id = student(a.student_id), body = text(a.body, 4000);
      return id && body ? { type: "add_note", student_id: id, body } : null;
    }
    case "message_students": {
      const list = students(a.student_ids), body = text(a.body, 2000);
      return list.length && body ? { type: "message_students", student_ids: list, body } : null;
    }
    case "suggest_opportunity": {
      const list = students(a.student_ids);
      return typeof a.opportunity_id === "string" && known.opportunities.has(a.opportunity_id) && list.length
        ? { type: "suggest_opportunity", opportunity_id: a.opportunity_id, student_ids: list }
        : null;
    }
    default:
      return null;
  }
}

/** The student whose file the counsellor has open, if the path names one of theirs. */
export function viewingStudent(page: unknown, known: Known): string | null {
  const m = typeof page === "string" ? page.match(/^\/teacher\/students\/([0-9a-f-]{36})/i) : null;
  return m && known.students.has(m[1]) ? m[1] : null;
}
