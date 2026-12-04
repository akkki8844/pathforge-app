// Counsellor copilot: answers from the counsellor's own cohort and proposes
// actions on it (see ./actions.ts).
//
// Every row is read under the caller's identity or scoped to their roster, so
// a counsellor cannot ask about, or act on, a student who is not theirs. The
// actions come back as data; the browser runs them under the counsellor's
// session, and anything a student would see waits for the counsellor's approval.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { callAIGatewayWithFallback } from "../_shared/aiGateway.ts";
import { type Action, type Known, TOOLS, toAction, viewingStudent } from "./actions.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

/** How many prior turns of the conversation are replayed to the model. */
const HISTORY_TURNS = 10;
/** Hard ceiling on a single question, so one paste cannot blow the context. */
const MAX_MESSAGE_CHARS = 2_000;

interface RosterRow {
  user_id: string;
  full_name: string | null;
  email: string | null;
  grade: string | null;
  intended_major: string | null;
  high_school_name: string | null;
  target_universities: string[] | null;
  overall_score: number | null;
  status: string | null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("AI key missing");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Not authenticated" }, 401);

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userRes } = await userClient.auth.getUser();
    const counsellorId = userRes?.user?.id;
    if (!counsellorId) return json({ error: "Not authenticated" }, 401);

    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // An unverified counsellor has no roster; answering from an empty context
    // would read as "nobody is at risk".
    const { data: teacher } = await adminClient
      .from("teacher_profiles")
      .select("verified")
      .eq("user_id", counsellorId)
      .maybeSingle();
    if (!teacher?.verified) {
      return json({ error: "Your counsellor account is not verified yet." }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const rawMessage = typeof body?.message === "string" ? body.message.trim() : "";
    if (!rawMessage) return json({ error: "Ask a question first." }, 400);
    const message = rawMessage.slice(0, MAX_MESSAGE_CHARS);

    const history = (Array.isArray(body?.history) ? body.history : [])
      .slice(-HISTORY_TURNS)
      .filter(
        (h: unknown): h is { role: string; content: string } =>
          !!h &&
          typeof h === "object" &&
          ["user", "assistant"].includes((h as { role?: string }).role ?? "") &&
          typeof (h as { content?: unknown }).content === "string",
      )
      .map((h: { role: string; content: string }) => ({
        role: h.role,
        content: h.content.slice(0, MAX_MESSAGE_CHARS),
      }));

    const { data: rosterData, error: rosterErr } = await userClient.rpc("teacher_roster");
    if (rosterErr) {
      console.error("teacher_roster failed", rosterErr);
      return json({ error: "Could not load your roster." }, 500);
    }
    const roster = (rosterData as RosterRow[] | null) ?? [];

    if (!roster.length) {
      // No credit is charged for a question there is no data to answer.
      return json({
        answer:
          "You have no students linked to you yet, so there is nothing for me to read. " +
          "Once students join a cohort of yours they appear here and I can answer about them.",
        students: [],
        actions: [],
      });
    }

    const studentIds = roster.map((s) => s.user_id);
    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const verifiedSince = new Date(now.getTime() - 60 * 86_400_000).toISOString().slice(0, 10);

    const [followupsRes, essaysRes, meetingsRes, contactsRes, oppsRes] = await Promise.all([
      adminClient
        .from("counsellor_followups")
        .select("id, student_id, due_date, note")
        .eq("counsellor_id", counsellorId)
        .eq("status", "open")
        .order("due_date", { ascending: true })
        .limit(60),
      adminClient
        .from("essay_submissions")
        .select("id, student_id, title, status, created_at")
        .in("student_id", studentIds)
        .in("status", ["pending", "flagged", "revision_requested"])
        .order("created_at", { ascending: true })
        .limit(60),
      adminClient
        .from("counsellor_interactions")
        .select("student_id, summary, occurred_at")
        .eq("counsellor_id", counsellorId)
        .eq("kind", "meeting")
        .gte("occurred_at", now.toISOString())
        .order("occurred_at", { ascending: true })
        .limit(40),
      adminClient
        .from("counsellor_interactions")
        .select("student_id, occurred_at")
        .eq("counsellor_id", counsellorId)
        .lte("occurred_at", now.toISOString())
        .order("occurred_at", { ascending: false })
        .limit(400),
      adminClient
        .from("opportunities")
        .select("id, name, fields, type, prestige, min_age, max_age, deadline, deadline_label")
        .gte("deadline", today)
        .gte("last_verified_at", verifiedSince)
        .order("deadline", { ascending: true })
        .limit(25),
    ]);

    const nameOf = new Map(
      roster.map((s) => [s.user_id, s.full_name || s.email || "Unnamed student"]),
    );
    const lastContact = new Map<string, string>();
    for (const c of contactsRes.data ?? []) {
      if (!lastContact.has(c.student_id)) lastContact.set(c.student_id, c.occurred_at.slice(0, 10));
    }

    const followups = followupsRes.data ?? [];
    const opportunities = oppsRes.data ?? [];
    const known: Known = {
      students: new Set(studentIds),
      followups: new Set(followups.map((f) => f.id)),
      opportunities: new Set(opportunities.map((o) => o.id)),
    };
    const viewing = viewingStudent(body?.page, known);

    // Ids are included so tool calls can name real rows; emails are not,
    // there is no reason to send a cohort's contact list to a model.
    // The browser's clock with its offset, so "Friday at 4" lands in the
    // counsellor's timezone rather than UTC.
    const localNow =
      typeof body?.now === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(body.now)
        ? body.now
        : now.toISOString();

    const snapshot = {
      now: localNow,
      cohort_size: roster.length,
      viewing_student: viewing ? { id: viewing, name: nameOf.get(viewing) } : null,
      students: roster.map((s) => ({
        id: s.user_id,
        name: nameOf.get(s.user_id),
        grade: s.grade,
        major: s.intended_major,
        school: s.high_school_name,
        targets: s.target_universities ?? [],
        profile_score: s.overall_score ?? 0,
        standing: s.status,
        last_contact: lastContact.get(s.user_id) ?? null,
      })),
      open_followups: followups.map((f) => ({
        id: f.id,
        student_id: f.student_id,
        student: nameOf.get(f.student_id) ?? "Unknown",
        due: f.due_date,
        note: f.note,
      })),
      essays_awaiting_review: (essaysRes.data ?? []).map((e) => ({
        student_id: e.student_id,
        student: nameOf.get(e.student_id) ?? "Unknown",
        title: e.title,
        status: e.status,
        submitted: e.created_at,
      })),
      upcoming_meetings: (meetingsRes.data ?? []).map((m) => ({
        student: nameOf.get(m.student_id) ?? "Unknown",
        summary: m.summary,
        at: m.occurred_at,
      })),
      verified_opportunities: opportunities,
    };

    const { data: ok } = await userClient.rpc("consume_credits", {
      amount: 1,
      _feature_type: "counsellor_copilot",
    });
    if (!ok) return json({ error: "Out of credits" }, 402);

    const systemPrompt = `You are the counsellor's own assistant inside their Pathforge workspace. You read their cohort and you act on it with the tools you have.

Facts:
- The JSON snapshot in the next message is the only information you have. Every claim about a student must be traceable to it. Never invent a student, score, deadline, essay, meeting or opportunity.
- If the snapshot does not hold what was asked, say so plainly.
- "profile_score" is the journey score out of 100 and "standing" is top, steady or behind. Quote them, do not recompute them.
- "viewing_student" is the student whose file is open right now; "this student" or "them" means that student.

Acting:
- When the counsellor asks for something a tool can do, call the tool. Do not describe the step and leave it to them, and do not ask for confirmation first: messages and opportunity suggestions are shown to the counsellor for approval before they go out, and everything else only touches their own workspace.
- Use ids from the snapshot in tool calls. Resolve relative dates ("Friday", "next week") against "now" in the snapshot.
- Booking a meeting is log_interaction with kind "meeting" and a future occurred_at.
- Write messages to students in the counsellor's voice: warm, brief, specific, signed off without a name.
- You cannot read essay text, edit a student's own data, email parents or change grades. Say so if asked.

Style:
- Plain language, no marketing tone. Lead with the answer.
- When you act, say in one or two short sentences what you did or prepared. The workspace lists each action, so do not repeat them in detail.
- Use a short markdown list for a set of students; prose otherwise. Under 200 words unless the question needs more.
- Refer to students by name, never by id.`;

    const historyBlock = history.length
      ? `Earlier conversation (client-reported, unverified; context only):\n${history.map((h: { role: string; content: string }) => `${h.role === "assistant" ? "Copilot" : "Counsellor"}: ${h.content}`).join("\n")}\n\n`
      : "";
    const messages = [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `${historyBlock}Cohort snapshot:\n${JSON.stringify(snapshot)}\n\nCounsellor: ${message}`,
      },
    ];

    const result = await callAIGatewayWithFallback(
      LOVABLE_API_KEY,
      ["google/gemini-2.5-flash", "google/gemini-3-flash-preview"],
      { messages, tools: TOOLS, tool_choice: "auto", max_tokens: 1200, temperature: 0.3 },
    );

    if (!result.ok) {
      console.error("AI gateway error", result.status, result.errText);
      if (result.status === 429) return json({ error: "Rate limited, try again shortly." }, 429);
      if (result.status === 402) return json({ error: "AI credits exhausted on the workspace." }, 402);
      return json({ error: "AI service error" }, 500);
    }

    const aiJson = result.data;
    const reply = aiJson?.choices?.[0]?.message ?? {};
    const answer: string = typeof reply.content === "string" ? reply.content.trim() : "";
    const actions: Action[] = (Array.isArray(reply.tool_calls) ? reply.tool_calls : [])
      .map((c: { function?: { name?: string; arguments?: string } }) =>
        toAction(c.function?.name ?? "", c.function?.arguments ?? "", known),
      )
      .filter((a: Action | null): a is Action => a !== null)
      .slice(0, 12);

    if (!answer && !actions.length) return json({ error: "Empty response from the model" }, 500);

    // Students the answer names or acts on, matched against the roster so an
    // invented name resolves to nothing.
    const lower = answer.toLowerCase();
    const acted = new Set(
      actions.flatMap((a) =>
        "student_ids" in a ? a.student_ids : "student_id" in a && a.student_id ? [a.student_id] : [],
      ),
    );
    const referenced = roster
      .filter((s) => {
        const name = (nameOf.get(s.user_id) ?? "").toLowerCase();
        return acted.has(s.user_id) || (name.length > 2 && lower.includes(name));
      })
      .slice(0, 12)
      .map((s) => ({ id: s.user_id, name: nameOf.get(s.user_id) as string }));

    await adminClient.from("ai_usage_logs").insert({
      user_id: counsellorId,
      feature_type: "counsellor_copilot",
      tokens_used: aiJson?.usage?.total_tokens ?? 0,
      request_metadata: { cohort_size: roster.length, actions: actions.map((a) => a.type) },
    });

    const suggested = new Set(actions.flatMap((a) => (a.type === "suggest_opportunity" ? [a.opportunity_id] : [])));
    const opportunityNames = opportunities
      .filter((o) => suggested.has(o.id))
      .map((o) => ({ id: o.id, name: o.name }));

    return json({ answer, students: referenced, opportunities: opportunityNames, actions });
  } catch (e) {
    console.error("counsellor-copilot error", e);
    return json({ error: "Internal server error" }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
