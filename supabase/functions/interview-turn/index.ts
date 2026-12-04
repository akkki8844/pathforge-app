// One exchange of the interview.
//
// Takes what the candidate just said, writes it to the transcript, and returns
// the interviewer's next line. Latency is the product requirement here: a real
// person answers in well under a second, and every extra beat before the voice
// starts reads as "this is a machine". That is why this is a single gateway
// call against a fast model with a bounded transcript, and not a chain of them.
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
  INTENTS,
  HOLDS,
  oneOf,
  sanitizeObservations,
  sanitizeFrame,
  candidateMessage,
} from "../_shared/interview.ts";
import { serverPersona, serverSchool } from "../_shared/interviewCatalog/resolve.ts";

const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
const MODELS = ["google/gemini-2.5-flash", "google/gemini-2.5-flash-lite"];

/**
 * Hard ceiling on a single sitting.
 *
 * Roughly 40 exchanges — well past the length of any real undergraduate
 * interview, and far enough above the model's own closing instinct (which fires
 * around 16-24) that hitting it means something has gone wrong rather than that
 * a conversation ran long. At that point the interviewer is told to wrap up on
 * this turn rather than being cut off mid-sentence.
 */
const MAX_TURNS = 80;

/**
 * How much transcript the interviewer carries.
 *
 * Newest-first within a character budget rather than a fixed turn count: a
 * candidate who gives four-word answers and one who monologues both get the
 * same amount of *conversation* remembered, instead of the second one losing
 * the start of the interview by turn six.
 */
const TRANSCRIPT_BUDGET_CHARS = 26_000;

/** Per-instance burst guard, same shape as voice-advisor's. */
const MAX_TURNS_PER_MINUTE = 40;
const recentTurns = new Map<string, number[]>();
setInterval(() => {
  const cutoff = Date.now() - 60_000;
  for (const [id, times] of recentTurns) {
    const live = times.filter((t) => t > cutoff);
    if (live.length) recentTurns.set(id, live);
    else recentTurns.delete(id);
  }
}, 60_000);

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await db.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authErr || !user || user.is_anonymous === true) return json({ error: "Unauthorized" }, 401);

    const now = Date.now();
    const burst = (recentTurns.get(user.id) ?? []).filter((t) => now - t < 60_000);
    if (burst.length >= MAX_TURNS_PER_MINUTE) {
      return json({ error: "RATE_LIMITED", message: "Slow down a moment." }, 429);
    }
    burst.push(now);
    recentTurns.set(user.id, burst);

    const body = await req.json().catch(() => ({}));
    const sessionId = clean(body?.sessionId, 40);
    const studentText = cleanLong(body?.studentText, 4000);
    // What the room noticed since the last turn, and what is on the
    // interviewer's screen right now. Both optional: a turn with neither is
    // the plain audio-only exchange this function started as.
    const observations = sanitizeObservations(body?.observations);
    const frame = sanitizeFrame(body?.frame);
    const cameraOff = body?.cameraOff === true;
    if (!sessionId) return json({ error: "sessionId is required" }, 400);

    // RLS does the authorisation: a session belonging to anyone else simply
    // isn't here, so there is no ownership check to forget to write.
    const { data: session } = await db
      .from("interview_sessions")
      .select("id, status, grounding, turn_count, school_name, school_id, interviewer_key")
      .eq("id", sessionId)
      .maybeSingle();
    if (!session) return json({ error: "Interview not found" }, 404);
    if ((session as Record<string, unknown>).status !== "live") {
      return json({ error: "This interview has already ended." }, 409);
    }

    const sessRow = session as Record<string, unknown>;
    const school = serverSchool(sessRow.school_id as string);
    const persona = serverPersona(sessRow.interviewer_key as string);
    if (!persona) return json({ error: "Unknown interviewer" }, 400);
    const grounding = sanitizeGrounding((session as Record<string, unknown>).grounding);

    const { data: priorRows } = await db
      .from("interview_turns")
      .select("idx, speaker, text")
      .eq("session_id", sessionId)
      .order("idx", { ascending: true });
    const prior = (priorRows ?? []) as { idx: number; speaker: string; text: string }[];

    const nextIdx = prior.length ? prior[prior.length - 1].idx + 1 : 0;

    // The candidate's turn goes in first and unconditionally. If the gateway
    // call below fails, what they said is still on the record — losing a real
    // answer because a model call timed out would be the worst failure this
    // function has, because it silently changes what the report grades.
    let studentIdx = nextIdx;
    let studentStored = false;
    if (studentText) {
      const { error } = await db.from("interview_turns").insert({
        session_id: sessionId,
        user_id: user.id,
        idx: studentIdx,
        speaker: "student",
        text: studentText,
      });
      if (error) {
        console.error("interview-turn: student turn insert failed", error);
        studentIdx = nextIdx - 1;
      } else {
        studentStored = true;
        prior.push({ idx: studentIdx, speaker: "student", text: studentText });
      }
    }

    const overLength = prior.length >= MAX_TURNS;

    // The candidate's current turn is sent separately below, as one message
    // with the call notes and the camera still, so it is left out of the
    // history here rather than appearing twice.
    const history = studentText && prior[prior.length - 1]?.idx === studentIdx && prior[prior.length - 1]?.speaker === "student"
      ? prior.slice(0, -1)
      : prior;

    // Newest-first inside the budget, then flipped back into reading order.
    const kept: { speaker: string; text: string }[] = [];
    let spent = 0;
    for (let i = history.length - 1; i >= 0; i--) {
      const text = history[i].text.slice(0, 4000);
      if (spent + text.length > TRANSCRIPT_BUDGET_CHARS && kept.length > 0) break;
      kept.unshift({ speaker: history[i].speaker, text });
      spent += text.length;
    }

    const messages: Record<string, unknown>[] = [
      { role: "system", content: buildInterviewerSystemPrompt(persona, school, grounding) },
    ];
    for (const turn of kept) {
      messages.push({
        role: turn.speaker === "interviewer" ? "assistant" : "user",
        content: turn.text,
      });
    }

    messages.push(candidateMessage(studentText, observations, frame, cameraOff));

    // Two nudges, and only when they apply. A steer on every single turn would
    // be a second voice in the prompt competing with the persona.
    if (overLength) {
      messages.push({
        role: "system",
        content:
          "You have been talking for a long time. Wrap up on this turn: thank them, say one specific thing you'll remember, tell them what happens next, and say goodbye. Set should_close to true.",
      });
    } else if (!studentText && observations.length === 0) {
      // The candidate went quiet rather than answering — the browser sends an
      // empty turn when the silence runs past the persona's patience.
      messages.push({
        role: "system",
        content:
          "They have gone quiet without answering. Respond the way your temperament says: offer a way in, rephrase once, or simply wait with a short prompt. Do not repeat the question word for word.",
      });
    }

    const outcome = await callAIGatewayWithFallback(
      LOVABLE_API_KEY!,
      MODELS,
      {
        messages,
        // High, deliberately. A predictable interviewer is a quiz. This is the
        // one place in the codebase where variance is the product.
        temperature: 0.95,
        max_tokens: 400,
        tools: [SPEAK_TOOL],
        tool_choice: { type: "function", function: { name: "speak" } },
      },
      (data) => readToolCall(data) !== null,
    );

    if (!outcome.ok) {
      const status = outcome.status === 429 ? 429 : outcome.status === 402 ? 402 : 502;
      return json({
        error: status === 429 ? "RATE_LIMITED" : "INTERVIEWER_UNAVAILABLE",
        message: "The connection dropped for a second. Try saying that again.",
        studentTurnSaved: Boolean(studentText),
      }, status);
    }

    const call = readToolCall(outcome.data) ?? {};
    const say = speakable(call.say);
    if (!say) {
      return json({
        error: "INTERVIEWER_UNAVAILABLE",
        message: "The connection dropped for a second. Try saying that again.",
        studentTurnSaved: Boolean(studentText),
      }, 502);
    }

    const intent = oneOf(call.intent, INTENTS, "question");
    const sourceRef = clean(call.source_ref, 120) || null;
    const behavior = oneOf(
      call.behavior,
      ["neutral", "nod", "lean-in", "smile", "note"] as const,
      "neutral",
    );
    const shouldClose = call.should_close === true || overLength;
    const hold = shouldClose ? "none" : oneOf(call.hold, HOLDS, "none");

    // Only step past the student's slot if a row was actually written there, so
    // empty turns (silence, nudges) do not leave gaps in idx.
    const interviewerIdx = studentStored ? studentIdx + 1 : nextIdx;
    const { error: interviewerError } = await db.from("interview_turns").insert({
      session_id: sessionId,
      user_id: user.id,
      idx: interviewerIdx,
      speaker: "interviewer",
      text: say,
      intent: shouldClose ? "closing" : intent,
      source_ref: sourceRef,
    });
    if (interviewerError) {
      console.error("interview-turn: interviewer turn insert failed", interviewerError);
    }
    await db
      .from("interview_sessions")
      .update({ turn_count: interviewerIdx + 1 })
      .eq("id", sessionId);

    return json({
      say,
      intent: shouldClose ? "closing" : intent,
      sourceRef,
      behavior,
      shouldClose,
      hold,
      turnIndex: interviewerIdx,
    });
  } catch (e) {
    console.error("interview-turn failed", e);
    return json({
      error: "INTERVIEWER_UNAVAILABLE",
      message: "The connection dropped for a second. Try saying that again.",
    }, 500);
  }
});
