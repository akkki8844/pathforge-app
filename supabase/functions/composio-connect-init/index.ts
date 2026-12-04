import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const COMPOSIO_API_BASE = "https://backend.composio.dev/api/v3";

/**
 * Toolkit slugs this app offers a connect flow for.
 *
 * Kept in step with `src/lib/connectors/composioApps.ts`, which is what the
 * Settings page renders. This set is the one that matters: the client can ask
 * for any slug, and anything not listed here is refused before a request is
 * made with the user's Composio key.
 *
 * Every entry is free to connect — Composio's free tier plus a free account on
 * the service itself. Nothing here bills the user or Pathforge.
 */
const SUPPORTED_TOOLKITS = new Set([
  "gmail",
  "notion",
  "googledocs",
  "googlesheets",
  "googledrive",
  "dropbox",
  "onedrive",
  "todoist",
  "trello",
  "asana",
  "clickup",
  "linear",
  "slack",
  "discord",
]);

function safePath(raw: unknown): string | null {
  return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\")
    ? raw
    : null;
}

function getCallbackBaseUrl(): string {
  const url = Deno.env.get("SUPABASE_URL")!;
  return `${url}/functions/v1/composio-oauth-callback`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing Authorization" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = userData.user.id;

    const body = await req.json().catch(() => ({}));
    const toolkit = typeof body?.toolkit === "string" ? body.toolkit.toLowerCase().trim() : "gmail";
    if (!SUPPORTED_TOOLKITS.has(toolkit)) {
      return new Response(JSON.stringify({ error: `"${toolkit}" is not a supported connector.` }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const redirectTo = safePath(body?.redirect_to);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    // This is the user's OWN Composio API key, pasted in Settings — never a
    // key Pathforge holds. No key saved means nothing to connect with.
    const { data: keyRow } = await admin
      .from("user_service_api_keys")
      .select("api_key")
      .eq("user_id", userId)
      .eq("service", "composio")
      .maybeSingle();
    const composioApiKey = keyRow?.api_key as string | undefined;
    if (!composioApiKey) {
      return new Response(
        JSON.stringify({ error: "Add your Composio API key in Settings → Connectors first." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Reuse the auth config from a previous connect attempt on this toolkit
    // if we already made one, rather than creating a new one every time.
    const { data: existingConn } = await admin
      .from("user_composio_connections")
      .select("auth_config_id")
      .eq("user_id", userId)
      .eq("toolkit", toolkit)
      .maybeSingle();

    let authConfigId = existingConn?.auth_config_id as string | null | undefined;

    if (!authConfigId) {
      const authConfigRes = await fetch(`${COMPOSIO_API_BASE}/auth_configs`, {
        method: "POST",
        headers: { "x-api-key": composioApiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          toolkit: { slug: toolkit },
          auth_config: { type: "use_composio_managed_auth" },
        }),
      });
      const authConfigJson = await authConfigRes.json().catch(() => ({}));
      authConfigId = authConfigJson?.auth_config?.id ?? authConfigJson?.id ?? null;
      if (!authConfigRes.ok || !authConfigId) {
        console.error("composio auth_config creation failed", authConfigRes.status, authConfigJson);
        return new Response(
          JSON.stringify({ error: "Composio rejected that API key. Check it's correct and try again." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    const stateBytes = new Uint8Array(32);
    crypto.getRandomValues(stateBytes);
    const state = Array.from(stateBytes).map((b) => b.toString(16).padStart(2, "0")).join("");
    const callbackUrl = `${getCallbackBaseUrl()}?state=${state}`;

    // Composio-managed OAuth connect flow. See:
    // POST /api/v3/connected_accounts/link — the redirectable-OAuth
    // successor to the now-retired POST /api/v3/connected_accounts for
    // Composio-managed auth configs.
    const linkRes = await fetch(`${COMPOSIO_API_BASE}/connected_accounts/link`, {
      method: "POST",
      headers: { "x-api-key": composioApiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        auth_config_id: authConfigId,
        user_id: userId,
        callback_url: callbackUrl,
      }),
    });
    const linkJson = await linkRes.json().catch(() => ({}));
    if (!linkRes.ok || !linkJson?.redirect_url || !linkJson?.connected_account_id) {
      console.error("composio link session failed", linkRes.status, linkJson);
      return new Response(JSON.stringify({ error: "Could not start the Composio connection. Please try again." }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { error: stateErr } = await admin.from("composio_oauth_states").insert({
      state,
      user_id: userId,
      toolkit,
      connected_account_id: linkJson.connected_account_id,
      redirect_to: redirectTo,
    });
    if (stateErr) {
      console.error("composio-connect-init insert state failed", stateErr);
      return new Response(JSON.stringify({ error: "Internal server error" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { error: upsertErr } = await admin.from("user_composio_connections").upsert(
      {
        user_id: userId,
        toolkit,
        connected_account_id: linkJson.connected_account_id,
        auth_config_id: authConfigId,
        status: "INITIATED",
        account_email: null,
        updated_at: new Date().toISOString(),
      },
      // One row per (user, toolkit): connecting Notion must not clobber an
      // existing Gmail connection.
      { onConflict: "user_id,toolkit" },
    );
    if (upsertErr) {
      console.error("composio-connect-init upsert connection failed", upsertErr);
      return new Response(JSON.stringify({ error: "Internal server error" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ url: linkJson.redirect_url }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("composio-connect-init error", e instanceof Error ? e.message : e);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
