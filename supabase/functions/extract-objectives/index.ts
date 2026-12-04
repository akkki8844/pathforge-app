import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { callAIGatewayWithFallback } from "../_shared/aiGateway.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const CONFIDENCE_FLOOR = 0.55;
const RATE_WINDOW_SECONDS = 60;
const RATE_MAX = 15;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // User-scoped client: every read below goes through this, so RLS itself
    // is the membership check. If the caller isn't in the conversation, the
    // select simply returns no row and we exit — no separate is_conversation_member
    // call needed.
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return json({ error: "Unauthorized" }, 401);

    const rawBody = await req.text();
    if (rawBody.length > 5_000) return json({ error: "Request payload too large" }, 413);
    let body: any;
    try { body = JSON.parse(rawBody); } catch { return json({ error: "Invalid JSON" }, 400); }

    const messageId = typeof body?.messageId === "string" ? body.messageId : "";
    if (!messageId) return json({ error: "messageId is required" }, 400);

    const serviceClient = createClient(SUPABASE_URL, SERVICE_KEY);
    const { data: limitOk } = await serviceClient.rpc("check_rate_limit", {
      _key: `extract-objectives:${user.id}`,
      _window_seconds: RATE_WINDOW_SECONDS,
      _max_requests: RATE_MAX,
    });
    if (limitOk === false) return json({ error: "Rate limit exceeded" }, 429);

    // Re-read the message under the caller's own session rather than trusting
    // any client-supplied text — this is what stops a caller from invoking
    // the extractor over a message they can't actually see, and from getting
    // the model to analyze arbitrary injected text instead of a real message.
    const { data: message, error: msgErr } = await userClient
      .from("messages")
      .select("id, conversation_id, sender_id, body, deleted_at")
      .eq("id", messageId)
      .maybeSingle();
    if (msgErr || !message || message.deleted_at) return json({ error: "Message not found" }, 404);
    if (!message.body || !message.body.trim()) return json({ suggestion: null });

    const { data: conversation, error: convErr } = await userClient
      .from("conversations")
      .select("id, kind, team_id")
      .eq("id", message.conversation_id)
      .maybeSingle();
    if (convErr || !conversation) return json({ error: "Conversation not found" }, 404);
    // DMs are structurally out of scope — objective detection only runs on
    // team/group traffic, matching the plan's counsellor-visibility boundary.
    if (conversation.kind === "dm") return json({ suggestion: null });

    // Existing suggestion for this message already exists (objectives_one_suggestion_per_source).
    const { data: existing } = await serviceClient
      .from("objectives")
      .select("id")
      .eq("source_type", "message")
      .eq("source_id", messageId)
      .eq("status", "suggested")
      .maybeSingle();
    if (existing) return json({ suggestion: null });

    // Team member display names, so an assignee hint like "Govind" can resolve
    // to a real user id instead of staying a guess. Only pulled when there's a
    // team on this conversation, and only names/ids — never email.
    let memberDirectory: { id: string; name: string }[] = [];
    if (conversation.team_id) {
      const { data: members } = await serviceClient
        .from("team_members")
        .select("user_id")
        .eq("team_id", conversation.team_id);
      const ids = (members ?? []).map((m: any) => m.user_id);
      if (ids.length) {
        const { data: profiles } = await serviceClient
          .from("profiles")
          .select("id, full_name")
          .in("id", ids);
        memberDirectory = (profiles ?? []).map((p: any) => ({
          id: p.id,
          name: (p.full_name || "").trim(),
        })).filter((p) => p.name);
      }
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    // Fire-and-forget moderation, matching refine-text's pattern.
    try {
      fetch(`${SUPABASE_URL}/functions/v1/moderate-prompt`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY },
        body: JSON.stringify({ user_id: user.id, feature: "extract-objectives", prompt: message.body.slice(0, 2000) }),
      }).catch(() => {});
    } catch { /* ignore */ }

    const nowIso = new Date().toISOString();
    const CONTROL_CHARS_RE = new RegExp("[" + String.fromCharCode(13, 10, 9) + "]+", "g");
    const truncBody = message.body.replace(CONTROL_CHARS_RE, " ").trim().slice(0, 2000);

    const result = await callAIGatewayWithFallback(
      LOVABLE_API_KEY,
      ["google/gemini-2.5-flash", "google/gemini-2.5-flash-lite"],
      {
        messages: [
          {
            role: "system",
            content:
              "You detect whether a single chat message is an actionable commitment or task " +
              "someone made — e.g. 'I'll finish the prototype by Friday' or 'Govind, can you send " +
              "the deck by tomorrow 6pm?'. You are NOT a summarizer and you do not paraphrase the " +
              "whole conversation. Only flag messages that state a concrete deliverable with intent " +
              "to do it. A vague wish ('that would be cool to do sometime'), a question with no " +
              "commitment, small talk, or a reaction is NOT actionable. When you are not confident, " +
              "set is_actionable to false rather than guessing — a missed detection is far cheaper " +
              "than a false one. Never invent an assignee name that isn't in the message or the " +
              "roster provided; if none is named, leave assignee_hint empty. due_at must be an ISO " +
              `8601 timestamp or null — resolve relative dates ("tomorrow", "Friday") against the ` +
              `current time ${nowIso}.`,
          },
          {
            role: "user",
            content:
              `Message: "${truncBody}"\n\n` +
              (memberDirectory.length
                ? `Team roster (for resolving an assignee hint only, do not invent names not here): ${memberDirectory.map((m) => m.name).join(", ")}`
                : "No team roster available."),
          },
        ],
        tools: [{
          type: "function",
          function: {
            name: "extract_objective",
            description: "Report whether the message contains an actionable commitment.",
            parameters: {
              type: "object",
              properties: {
                is_actionable: { type: "boolean" },
                action: { type: "string", description: "Short title for the commitment, empty if not actionable." },
                assignee_hint: { type: "string", description: "Name mentioned as responsible, empty if none." },
                due_at: { type: ["string", "null"], description: "ISO 8601 timestamp, or null if no deadline stated." },
                priority: { type: "string", enum: ["low", "medium", "high"] },
                confidence: { type: "number", description: "0 to 1." },
              },
              required: ["is_actionable", "action", "assignee_hint", "due_at", "priority", "confidence"],
              additionalProperties: false,
            },
          },
        }],
        tool_choice: { type: "function", function: { name: "extract_objective" } },
      },
    );

    if (!result.ok) {
      if (result.status === 429) return json({ error: "Rate limit exceeded. Please try again in a moment." }, 429);
      if (result.status === 402) return json({ error: "AI credits exhausted." }, 402);
      console.error("AI gateway error:", result.status, result.errText);
      return json({ error: "Failed to analyze message" }, 500);
    }

    const toolCall = result.data.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall) return json({ suggestion: null });

    let parsed: any;
    try {
      parsed = typeof toolCall.function.arguments === "string"
        ? JSON.parse(toolCall.function.arguments)
        : toolCall.function.arguments;
    } catch {
      return json({ suggestion: null });
    }

    if (!parsed.is_actionable || !parsed.action?.trim()) return json({ suggestion: null });
    const confidence = typeof parsed.confidence === "number" ? Math.max(0, Math.min(1, parsed.confidence)) : 0;
    if (confidence < CONFIDENCE_FLOOR) return json({ suggestion: null });

    // Resolve the hint to a real user id via exact case-insensitive match only —
    // a fuzzy match risks assigning the wrong person, which is worse than
    // leaving it unassigned.
    let assigneeId: string | null = null;
    const hint = (parsed.assignee_hint || "").trim().toLowerCase();
    if (hint) {
      const matches = memberDirectory.filter((m) => m.name.toLowerCase() === hint);
      if (matches.length === 1) assigneeId = matches[0].id;
    }

    const dueAt = (() => {
      if (!parsed.due_at) return null;
      const d = new Date(parsed.due_at);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    })();

    const priority = ["low", "medium", "high"].includes(parsed.priority) ? parsed.priority : "medium";

    const { data: inserted, error: insertErr } = await serviceClient
      .from("objectives")
      .insert({
        title: String(parsed.action).slice(0, 300),
        status: "suggested",
        priority,
        assignee_id: assigneeId,
        assigned_by: assigneeId ? message.sender_id : null,
        team_id: conversation.team_id,
        due_at: dueAt,
        source_type: "message",
        source_id: messageId,
        confidence,
        created_by: message.sender_id,
      })
      .select("*")
      .single();

    // The unique partial index (one suggestion per source message) means a
    // concurrent duplicate call lands here as a conflict, not an error worth
    // surfacing — treat it the same as "nothing new to suggest".
    if (insertErr) {
      if ((insertErr as any).code === "23505") return json({ suggestion: null });
      console.error("Failed to insert suggested objective:", insertErr);
      return json({ error: "Failed to save suggestion" }, 500);
    }

    await serviceClient.from("objective_activity").insert({
      objective_id: inserted.id,
      actor_id: null,
      kind: "detected",
      detail: `Detected from a message in ${conversation.kind === "team" ? "team chat" : "group chat"}.`,
    });

    return json({ suggestion: inserted });
  } catch (e) {
    console.error("extract-objectives error:", e);
    return json({ error: "Internal server error" }, 500);
  }
});
