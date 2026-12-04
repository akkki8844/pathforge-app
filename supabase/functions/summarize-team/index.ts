import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { callAIGatewayWithFallback } from "../_shared/aiGateway.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const RATE_WINDOW_SECONDS = 300;
const RATE_MAX = 5;
const RECENT_MESSAGE_LIMIT = 60;
const RECENT_ACTIVITY_LIMIT = 30;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return json({ error: "Unauthorized" }, 401);

    const rawBody = await req.text();
    if (rawBody.length > 2_000) return json({ error: "Request payload too large" }, 413);
    let body: any;
    try { body = JSON.parse(rawBody); } catch { return json({ error: "Invalid JSON" }, 400); }
    const teamId = typeof body?.teamId === "string" ? body.teamId : "";
    if (!teamId) return json({ error: "teamId is required" }, 400);

    const serviceClient = createClient(SUPABASE_URL, SERVICE_KEY);

    // Authorization: caller must be a team member OR a counsellor authorized
    // to view this team's metadata (can_view_team_metadata). Checked under the
    // user's own session so it's the exact same RLS boundary the client reads
    // are already subject to, not a separate parallel rule that could drift.
    const { data: isMember } = await userClient.rpc("is_team_member", { _team_id: teamId });
    const { data: canView } = await userClient.rpc("can_view_team_metadata", { _team_id: teamId });
    if (!isMember && !canView) return json({ error: "Forbidden" }, 403);

    const { data: limitOk } = await serviceClient.rpc("check_rate_limit", {
      _key: `summarize-team:${user.id}`,
      _window_seconds: RATE_WINDOW_SECONDS,
      _max_requests: RATE_MAX,
    });
    if (limitOk === false) return json({ error: "Rate limit exceeded" }, 429);

    const { data: team } = await serviceClient
      .from("teams")
      .select("id, name, description")
      .eq("id", teamId)
      .maybeSingle();
    if (!team) return json({ error: "Team not found" }, 404);

    const { data: objectives } = await serviceClient
      .from("objectives")
      .select("title, status, priority, due_at, assignee_id, updated_at")
      .eq("team_id", teamId)
      .neq("status", "suggested")
      .order("updated_at", { ascending: false })
      .limit(RECENT_ACTIVITY_LIMIT);

    const { data: conversation } = await serviceClient
      .from("conversations")
      .select("id")
      .eq("team_id", teamId)
      .eq("kind", "team")
      .maybeSingle();

    // Message CONTENT never leaves the service-role boundary here — only
    // aggregate counts and timestamps go into the prompt input. Counsellors
    // reading the resulting summary still never see raw chat text, matching
    // the "metadata + AI summary only" rule.
    let recentMessageCount = 0;
    let lastMessageAt: string | null = null;
    if (conversation) {
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data: recent, count } = await serviceClient
        .from("messages")
        .select("created_at", { count: "exact" })
        .eq("conversation_id", conversation.id)
        .is("deleted_at", null)
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(RECENT_MESSAGE_LIMIT);
      recentMessageCount = count ?? recent?.length ?? 0;
      lastMessageAt = recent?.[0]?.created_at ?? null;
    }

    const openObjectives = (objectives ?? []).filter((o) => o.status === "todo" || o.status === "in_progress");
    const doneObjectives = (objectives ?? []).filter((o) => o.status === "done");
    const overdue = openObjectives.filter((o) => o.due_at && new Date(o.due_at).getTime() < Date.now());

    const inputSummary = {
      team: team.name,
      openCount: openObjectives.length,
      doneCount: doneObjectives.length,
      overdueCount: overdue.length,
      recentMessageCount,
      lastMessageAt,
      objectiveTitles: openObjectives.slice(0, 15).map((o) => o.title),
    };
    const contentHash = await sha256Hex(JSON.stringify(inputSummary));

    const { data: existing } = await serviceClient
      .from("team_summaries")
      .select("*")
      .eq("team_id", teamId)
      .maybeSingle();
    if (existing && existing.content_hash === contentHash) {
      return json({ summary: existing, cached: true });
    }

    if (openObjectives.length === 0 && doneObjectives.length === 0 && recentMessageCount === 0) {
      const flat = "Not enough recent activity to generate a meaningful summary.";
      const { data: saved, error: saveErr } = await serviceClient
        .from("team_summaries")
        .upsert(
          { team_id: teamId, summary: flat, content_hash: contentHash, model: null, generated_at: new Date().toISOString() },
          { onConflict: "team_id" },
        )
        .select("*")
        .single();
      if (saveErr) { console.error("Failed to save empty summary:", saveErr); return json({ error: "Failed to save summary" }, 500); }
      return json({ summary: saved, cached: false });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const result = await callAIGatewayWithFallback(
      LOVABLE_API_KEY,
      ["google/gemini-2.5-flash", "google/gemini-2.5-flash-lite"],
      {
        messages: [
          {
            role: "system",
            content:
              "You write a short status summary of a student team for their counsellor. You only " +
              "receive aggregate counts and objective titles, never raw chat content — do not imply " +
              "you read any conversation. 2-4 sentences, plain and factual, no hype, no fabricated " +
              "specifics. If activity is thin, say so plainly rather than padding.",
          },
          {
            role: "user",
            content: JSON.stringify(inputSummary),
          },
        ],
      },
      (data: any) => typeof data?.choices?.[0]?.message?.content === "string" && data.choices[0].message.content.trim().length > 0,
    );

    if (!result.ok) {
      if (result.status === 429) return json({ error: "Rate limit exceeded. Please try again in a moment." }, 429);
      if (result.status === 402) return json({ error: "AI credits exhausted." }, 402);
      console.error("AI gateway error:", result.status, result.errText);
      return json({ error: "Failed to generate summary" }, 500);
    }
    const summaryText = String(result.data.choices[0].message.content).trim().slice(0, 2000);
    const model = result.model;

    const { data: saved, error: saveErr } = await serviceClient
      .from("team_summaries")
      .upsert(
        { team_id: teamId, summary: summaryText, content_hash: contentHash, model, generated_at: new Date().toISOString() },
        { onConflict: "team_id" },
      )
      .select("*")
      .single();
    if (saveErr) {
      console.error("Failed to save summary:", saveErr);
      return json({ error: "Failed to save summary" }, 500);
    }

    return json({ summary: saved, cached: false });
  } catch (e) {
    console.error("summarize-team error:", e);
    return json({ error: "Internal server error" }, 500);
  }
});
