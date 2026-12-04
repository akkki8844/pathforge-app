// Open an interview.
//
// Creates the session, freezes a snapshot of the student's real application
// onto it, and returns the interviewer's opening line — already spoken in
// character, already grounded in something on the page in front of them.
//
// The grounding is read HERE, server-side, through the caller's own RLS-scoped
// client, rather than being accepted from the request body. The school and the
// persona arrive from the client because they are public reference tables that
// live in `src/` where a Deno function cannot import them; the student's essays
// and activities do not, and a mock interview that grades you against an
// application you posted to yourself is worth nothing.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { callAIGatewayWithFallback } from "../_shared/aiGateway.ts";
import {
  CORS_HEADERS,
  json,
  clean,
  cleanLong,
  sanitizePersona,
  sanitizeSchool,
  sanitizeGrounding,
  buildInterviewerSystemPrompt,
  SPEAK_TOOL,
  readToolCall,
  speakable,
  sanitizeFrame,
  type Grounding,
} from "../_shared/interview.ts";
import { serverPersona, serverSchool } from "../_shared/interviewCatalog/resolve.ts";

const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");

// Flash rather than Pro across the whole feature. An interview turn is short,
// conversational and latency-critical — a two-second gap before the interviewer
// speaks destroys the illusion far more thoroughly than a slightly less
// sophisticated question does. The report, which nobody is waiting on in real
// time, is the one place a heavier model earns its latency.
const MODELS = ["google/gemini-2.5-flash", "google/gemini-2.5-flash-lite"];

/** `essay-personal` reads badly out loud; the real title doesn't. */
const SECTION_TITLES: Record<string, string> = {
  "essay-personal": "Personal Statement",
  "essay-additional-info": "Additional Information",
  "essay-coalition": "Coalition Essay",
  "essay-uc-piq": "UC Personal Insight Question",
  "essay-why-us": "Why This College",
  "essay-why-major": "Why This Major",
  "essay-mit-pleasure": "MIT — Pleasure Question",
  "essay-mit-contribution": "MIT — Contribution to Community",
  "essay-stanford-roommate": "Stanford — Letter to Roommate",
  "essay-stanford-meaningful": "Stanford — What Matters & Why",
  "essay-stanford-historical": "Stanford — Historical Moment",
  "essay-intellectual": "Intellectual Curiosity",
  "essay-community": "Community / Leadership",
  "essay-challenge": "Challenge / Failure",
  "essay-diversity": "Background / Identity",
  "essay-ucas-statement": "UCAS Personal Statement",
  "essay-oxbridge": "Oxbridge Academic Profile",
  extracurriculars: "Activity Description",
  "uc-activity": "UC Activity Entry",
  awards: "Honor / Award",
};

function sectionTitle(id: string): string {
  return SECTION_TITLES[id] ?? id.replace(/^essay-/, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Pull one activity out of an outcomes_data JSONB entry, whatever shape it is. */
function activityFrom(raw: unknown): { title: string; role?: string; detail?: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = clean(r.title ?? r.name ?? r.activity ?? r.role, 110);
  if (!title) return null;
  const rawRole = clean(r.role ?? r.position ?? r.organization ?? r.org, 80);
  // When an entry carries only a role, `title` has already fallen back to it —
  // keeping it in both fields renders as "President — President" in the prompt
  // and in the transcript's "on your …" attribution.
  const role = rawRole && rawRole.toLowerCase() !== title.toLowerCase() ? rawRole : "";
  const detail = clean(r.detail ?? r.description ?? r.impact ?? r.result ?? r.summary, 260);
  return { title, role: role || undefined, detail: detail || undefined };
}

/**
 * The caller's own RLS-scoped client, built in one place.
 *
 * `ReturnType<typeof createClient>` is NOT this type: called bare it resolves
 * its schema generics to `never`, so every `.from()` downstream collapses and
 * the file stops type-checking. Deriving the alias from the actual call keeps
 * the inferred generics.
 */
function anonClient(authHeader: string) {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
}
type AnonClient = ReturnType<typeof anonClient>;

async function loadGrounding(db: AnonClient, userId: string): Promise<Grounding> {
  const essays: Grounding["essays"] = [];
  const activities: Grounding["activities"] = [];
  let firstName = "there";
  let grade = "";
  let major = "";
  let school = "";
  let country = "";
  let targets: string[] = [];

  // Each source is best-effort and independent. A student with no essays yet
  // still gets a real interview about their activities; one with no activities
  // still gets asked about their writing. Failing the whole session because one
  // optional table is empty would be the wrong call.
  // The name lives on `profiles` and everything else on `onboarding_data`.
  // Two queries rather than one join, and two try blocks rather than one,
  // because these are independent failures: an account with no onboarding row
  // should still be greeted by name, and an account with no profile row should
  // still have its major and targets read.
  try {
    const { data, error } = await db
      .from("profiles")
      .select("full_name")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) console.warn("interview-start: profile load failed", error);
    const name = clean((data as Record<string, unknown> | null)?.full_name, 60);
    // "there" rather than "student": the opening line is spoken out loud, and
    // "Hi there" is what a person says when they haven't caught your name.
    firstName = name.split(/\s+/)[0] || "there";
  } catch (e) {
    console.warn("interview-start: profile load failed", e);
  }

  try {
    const { data, error } = await db
      .from("onboarding_data")
      .select("grade, intended_major, high_school_name, country, target_universities")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) console.warn("interview-start: onboarding load failed", error);
    if (data) {
      const d = data as Record<string, unknown>;
      grade = clean(d.grade, 20);
      major = clean(d.intended_major, 60);
      school = clean(d.high_school_name, 90);
      country = clean(d.country, 60);
      targets = Array.isArray(d.target_universities)
        ? (d.target_universities as unknown[]).slice(0, 12).map((t) => clean(t, 90)).filter(Boolean)
        : [];
    }
  } catch (e) {
    console.warn("interview-start: onboarding load failed", e);
  }

  try {
    const { data } = await db
      .from("application_entries")
      .select("section_id, input_text, refined_text")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(24);
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      const id = clean(row.section_id, 60);
      // The refined draft is the one the school would actually read.
      const text = cleanLong(row.refined_text || row.input_text, 2600);
      if (!id || text.length < 60) continue;
      if (id.startsWith("essay-")) {
        if (essays.length < 6) essays.push({ label: sectionTitle(id), text });
      } else {
        const title = clean(text, 110);
        if (title && activities.length < 12) {
          activities.push({ title, role: sectionTitle(id), detail: clean(text.slice(110), 260) || undefined });
        }
      }
    }
  } catch (e) {
    console.warn("interview-start: application entries load failed", e);
  }

  try {
    const { data } = await db
      .from("outcomes_data")
      .select("projects, leadership_roles, competitions")
      .eq("user_id", userId)
      .maybeSingle();
    if (data) {
      const d = data as Record<string, unknown>;
      for (const key of ["leadership_roles", "projects", "competitions"] as const) {
        const list = Array.isArray(d[key]) ? (d[key] as unknown[]) : [];
        for (const entry of list) {
          if (activities.length >= 12) break;
          const parsed = activityFrom(entry);
          if (parsed && !activities.some((a) => a.title === parsed.title)) activities.push(parsed);
        }
      }
    }
  } catch (e) {
    console.warn("interview-start: outcomes load failed", e);
  }

  return sanitizeGrounding({
    firstName, grade, major, school, country, essays, activities, targets,
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });

  let creditConsumed = false;
  // Held so the outermost catch can refund a credit that was taken at the gate
  // but never paid for an interview. The client itself is a `const` inside the
  // try, where its generics survive.
  let refundWith: AnonClient | null = null;
  const refund = async () => {
    if (!creditConsumed || !refundWith) return;
    try { await refundWith.rpc("refund_credit"); creditConsumed = false; } catch { /* bookkeeping only */ }
  };

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const db = anonClient(authHeader);
    refundWith = db;
    const { data: { user }, error: authErr } = await db.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authErr || !user || user.is_anonymous === true) return json({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const schoolId = clean(body?.schoolId, 60) || "generic";
    const interviewerKey = clean(body?.interviewerKey, 60);
    const studentNote = clean(body?.studentNote, 400);
    // What the interviewer sees as the call connects. Optional.
    const frame = sanitizeFrame(body?.frame);
    if (!interviewerKey) return json({ error: "interviewerKey is required" }, 400);
    // Persona and school come from the server-owned catalog, never the request.
    const persona = serverPersona(interviewerKey);
    if (!persona) return json({ error: "Unknown interviewer" }, 400);
    const school = serverSchool(schoolId);

    // One credit for the sitting, charged once at the top. Individual turns are
    // deliberately free after that: metering per utterance would make a student
    // ration their own answers, which is the opposite of what a mock interview
    // is for.
    try {
      const { data: hasCredit, error } = await db.rpc("consume_credit", { _feature_type: "interview" });
      if (error) console.error("interview credit gate error, failing open", error);
      else if (!hasCredit) {
        return json({
          error: "OUT_OF_CREDITS",
          message: "You've used 100% of your allowance. Upgrade for a larger pool, or wait for the reset.",
        }, 402);
      } else creditConsumed = true;
    } catch (e) {
      console.error("interview credit gate failed, failing open", e);
    }

    const grounding = await loadGrounding(db, user.id);
    if (studentNote) grounding.studentNote = studentNote;

    const { data: session, error: sessionErr } = await db
      .from("interview_sessions")
      .insert({
        user_id: user.id,
        school_id: schoolId,
        school_name: school.name,
        format: school.format === "none" ? "alumni" : school.format,
        interviewer_key: interviewerKey,
        status: "live",
        grounding,
        started_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (sessionErr || !session) {
      console.error("interview-start: session insert failed", sessionErr);
      await refund();
      return json({ error: "Could not start the interview. Try again." }, 500);
    }

    // Fire-and-forget moderation on the one field the student typed freehand.
    if (studentNote) {
      try {
        const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        if (service) {
          fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/moderate-prompt`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${service}`, apikey: service },
            body: JSON.stringify({ user_id: user.id, feature: "interview", prompt: studentNote }),
          }).catch(() => {});
        }
      } catch { /* never blocks the interview */ }
    }

    const systemPrompt = buildInterviewerSystemPrompt(persona, school, grounding);
    const outcome = await callAIGatewayWithFallback(
      LOVABLE_API_KEY!,
      MODELS,
      {
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              {
                type: "text",
                text:
                  "The candidate has just joined the call and can see and hear you. Say your opening line — greet them by first name, say who you are in one clause, and ask something low-stakes and human. Do not mention their application yet. Do not comment on how they look.",
              },
              ...(frame
                ? [
                    { type: "text", text: "[CALL NOTE: this is their camera, on your screen right now.]" },
                    { type: "image_url", image_url: { url: frame } },
                  ]
                : []),
            ],
          },
        ],
        temperature: 0.9,
        max_tokens: 300,
        tools: [SPEAK_TOOL],
        tool_choice: { type: "function", function: { name: "speak" } },
      },
      (data) => readToolCall(data) !== null,
    );

    // A failed opening is recoverable in a way a failed mid-interview turn is
    // not: nothing has been said yet, so a written fallback greeting is
    // indistinguishable from a model-written one to anyone joining the call.
    const call = outcome.ok ? readToolCall(outcome.data) : null;
    const opening = speakable(call?.say)
      || `Hi ${grounding.firstName} — I'm ${persona.name}. Thanks for making the time. Before we get into anything, how's your week been?`;

    await db.from("interview_turns").insert({
      session_id: session.id,
      user_id: user.id,
      idx: 0,
      speaker: "interviewer",
      text: opening,
      intent: "open",
      source_ref: null,
    });
    await db.from("interview_sessions").update({ turn_count: 1 }).eq("id", session.id);

    return json({
      sessionId: session.id,
      opening,
      behavior: clean(call?.behavior, 20) || "smile",
      grounding: {
        essayCount: grounding.essays.length,
        activityCount: grounding.activities.length,
        firstName: grounding.firstName,
      },
    });
  } catch (e) {
    console.error("interview-start failed", e);
    await refund();
    return json({ error: "Could not start the interview. Try again." }, 500);
  }
});
