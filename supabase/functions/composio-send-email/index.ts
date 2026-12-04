// Send an email from the user's own Gmail, through their own Composio account.
//
// Pathforge holds no mail credentials here. The Composio API key belongs to the
// user (Settings → Connectors), the connected Gmail account is theirs, and this
// function is only the hop that keeps that key out of the browser.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const COMPOSIO_API_BASE = "https://backend.composio.dev/api/v3";
const GMAIL_SEND_TOOL = "GMAIL_SEND_EMAIL";

const RATE_WINDOW_SECONDS = 3600;
const RATE_MAX = 10;
const DAILY_MAX = 30;

// Deliberately strict. This address is about to receive real mail, and the
// only addresses this feature sends to are ordinary institutional ones.
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return json({ error: "Unauthorized" }, 401);

    const rawBody = await req.text();
    if (rawBody.length > 60_000) return json({ error: "That email is too long to send." }, 413);
    let body: { to?: unknown; subject?: unknown; body?: unknown };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }

    const to = String(body?.to ?? "").trim().toLowerCase();
    const subject = String(body?.subject ?? "").trim();
    const text = String(body?.body ?? "").trim();

    if (!EMAIL_RE.test(to)) return json({ error: "That recipient address is not valid." }, 400);
    if (!subject) return json({ error: "The email needs a subject." }, 400);
    if (!text) return json({ error: "The email is empty." }, 400);
    if (subject.length > 300) return json({ error: "That subject line is too long." }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    const { data: limitOk } = await admin.rpc("check_rate_limit", {
      _key: `composio-send-email:${user.id}`,
      _window_seconds: RATE_WINDOW_SECONDS,
      _max_requests: RATE_MAX,
    });
    if (limitOk === false) {
      return json({ error: "You have sent a lot of email in the last hour. Try again later." }, 429);
    }
    const { data: dailyOk } = await admin.rpc("check_rate_limit", {
      _key: `composio-send-email-daily:${user.id}`,
      _window_seconds: 86400,
      _max_requests: DAILY_MAX,
    });
    if (dailyOk === false) {
      return json({ error: "You've reached today's email limit. Try again tomorrow." }, 429);
    }
    // Only plain single recipients — no header injection or bulk lists.
    if (/[\r\n,;]/.test(to) || /[\r\n]/.test(subject)) {
      return json({ error: "That recipient address is not valid." }, 400);
    }
    if (text.length > 20_000) return json({ error: "That email is too long to send." }, 413);

    // The user's own Composio key. The client never sees this column — it is
    // withheld at the grant level — so reading it needs the service role.
    const { data: keyRow } = await admin
      .from("user_service_api_keys")
      .select("api_key")
      .eq("user_id", user.id)
      .eq("service", "composio")
      .maybeSingle();
    const composioApiKey = keyRow?.api_key as string | undefined;
    if (!composioApiKey) {
      return json(
        { error: "Add your Composio API key in Settings → Connectors first.", code: "NO_API_KEY" },
        400,
      );
    }

    const { data: conn } = await admin
      .from("user_composio_connections")
      .select("connected_account_id, status, account_email")
      .eq("user_id", user.id)
      .eq("toolkit", "gmail")
      .maybeSingle();
    if (!conn || conn.status !== "ACTIVE") {
      return json(
        {
          error: "Connect your Gmail in Settings → Connectors before sending.",
          code: "NOT_CONNECTED",
        },
        400,
      );
    }

    const execRes = await fetch(`${COMPOSIO_API_BASE}/tools/execute/${GMAIL_SEND_TOOL}`, {
      method: "POST",
      headers: { "x-api-key": composioApiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: user.id,
        connected_account_id: conn.connected_account_id,
        arguments: {
          recipient_email: to,
          subject,
          body: text,
          is_html: false,
        },
      }),
    });

    const execJson = await execRes.json().catch(() => ({} as Record<string, unknown>));

    // Composio has shipped both spellings of this flag across versions, and a
    // 200 with successful=false is a real failure — treating the HTTP status
    // alone as success reported sends that never left the outbox.
    const ok =
      execRes.ok &&
      (execJson?.successful === true ||
        execJson?.successfull === true ||
        (execJson?.successful === undefined && execJson?.successfull === undefined && !execJson?.error));

    if (!ok) {
      console.error("composio send failed", execRes.status, JSON.stringify(execJson).slice(0, 800));
      const detail = typeof execJson?.error === "string" ? execJson.error : "";
      return json(
        {
          error: detail
            ? `Gmail rejected the send: ${detail.slice(0, 300)}`
            : "Composio could not send that email. Reconnect Gmail in Settings and try again.",
        },
        502,
      );
    }

    return json({ success: true, sent_from: conn.account_email ?? null, to });
  } catch (e) {
    console.error("composio-send-email error", e instanceof Error ? e.message : e);
    return json({ error: "Internal error" }, 500);
  }
});
