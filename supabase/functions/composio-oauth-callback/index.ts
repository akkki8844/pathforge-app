import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const COMPOSIO_API_BASE = "https://backend.composio.dev/api/v3";

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function htmlPage(title: string, message: string, redirectTo: string | null) {
  const safeRedirect =
    redirectTo && redirectTo.startsWith("/") && !redirectTo.startsWith("//") && !redirectTo.startsWith("/\\")
      ? redirectTo
      : "/";
  const t = escapeHtml(title);
  const m = escapeHtml(message);
  const redirectAttr = escapeHtml(safeRedirect);
  const redirectLiteral = JSON.stringify(safeRedirect).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${t}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#0b1220;color:#e6e9ef;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px}.card{max-width:420px;text-align:center;background:#121a2c;border:1px solid #1f2a44;border-radius:16px;padding:32px}h1{font-size:18px;margin:0 0 8px;font-weight:600}p{font-size:14px;color:#9aa4b8;line-height:1.55;margin:0 0 16px}a{color:#7aa2ff;text-decoration:none;font-size:14px}</style>
</head><body><div class="card"><h1>${t}</h1><p>${m}</p><a href="${redirectAttr}">Return to app</a><script>
(function(){
  var redirect = ${redirectLiteral};
  try {
    if (window.opener && !window.opener.closed) {
      try { window.opener.postMessage({ type: 'composio-oauth-complete' }, '*'); } catch (e) {}
      setTimeout(function(){ try { window.close(); } catch(e){} }, 600);
      return;
    }
  } catch (e) {}
  setTimeout(function(){ window.location.href = redirect; }, 1200);
})();
</script></div></body></html>`;
}

Deno.serve(async (req) => {
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const url = new URL(req.url);
    const state = url.searchParams.get("state");
    if (!state) {
      return new Response(htmlPage("Invalid request", "Missing state.", null), {
        status: 400, headers: { "Content-Type": "text/html" },
      });
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    const { data: stateRow, error: stateErr } = await admin
      .from("composio_oauth_states")
      .select("user_id, toolkit, connected_account_id, redirect_to, expires_at")
      .eq("state", state)
      .maybeSingle();

    if (stateErr || !stateRow) {
      return new Response(htmlPage("Invalid state", "This connection attempt is unknown or already used.", null), {
        status: 400, headers: { "Content-Type": "text/html" },
      });
    }

    // Single-use, regardless of what happens next.
    await admin.from("composio_oauth_states").delete().eq("state", state);

    if (new Date(stateRow.expires_at).getTime() < Date.now()) {
      return new Response(htmlPage("Expired", "This connection attempt expired. Please try again.", stateRow.redirect_to), {
        status: 400, headers: { "Content-Type": "text/html" },
      });
    }

    const { data: keyRow } = await admin
      .from("user_service_api_keys")
      .select("api_key")
      .eq("user_id", stateRow.user_id)
      .eq("service", "composio")
      .maybeSingle();
    const COMPOSIO_API_KEY = keyRow?.api_key as string | undefined;
    if (!COMPOSIO_API_KEY) {
      return new Response(
        htmlPage("Key missing", "Your Composio API key was removed before this connection finished. Add it again in Settings and reconnect.", stateRow.redirect_to),
        { status: 400, headers: { "Content-Type": "text/html" } },
      );
    }

    // Ask Composio directly rather than trusting query params on the
    // redirect — the connected_account_id came from our own state row, so
    // this call is just "did the OAuth this id refers to actually finish".
    const statusRes = await fetch(
      `${COMPOSIO_API_BASE}/connected_accounts/${encodeURIComponent(stateRow.connected_account_id)}`,
      { headers: { "x-api-key": COMPOSIO_API_KEY } },
    );
    const statusJson = await statusRes.json().catch(() => ({}));
    if (!statusRes.ok) {
      console.error("composio-oauth-callback status fetch failed", statusRes.status, statusJson);
      return new Response(
        htmlPage("Connection failed", "Could not confirm the connection with Composio. Please try again.", stateRow.redirect_to),
        { status: 502, headers: { "Content-Type": "text/html" } },
      );
    }

    const status = typeof statusJson?.status === "string" ? statusJson.status : "UNKNOWN";
    const accountEmail: string | null =
      statusJson?.connectionData?.val?.email ??
      statusJson?.state?.val?.email ??
      null;

    const { error: updateErr } = await admin
      .from("user_composio_connections")
      .update({ status, account_email: accountEmail, updated_at: new Date().toISOString() })
      .eq("user_id", stateRow.user_id)
      .eq("connected_account_id", stateRow.connected_account_id);

    if (updateErr) {
      console.error("composio-oauth-callback update failed", updateErr);
      return new Response(htmlPage("Storage failed", "Could not save the connection. Please try again.", stateRow.redirect_to), {
        status: 500, headers: { "Content-Type": "text/html" },
      });
    }

    if (status !== "ACTIVE") {
      return new Response(
        htmlPage("Connection not completed", "The connection wasn't completed or was denied. You can close this tab and try again.", stateRow.redirect_to),
        { status: 200, headers: { "Content-Type": "text/html" } },
      );
    }

    return new Response(
      htmlPage(
        `${stateRow.toolkit} connected`,
        `Connected${accountEmail ? ` as ${accountEmail}` : ""}. You can close this tab.`,
        stateRow.redirect_to,
      ),
      { status: 200, headers: { "Content-Type": "text/html" } },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    console.error("composio-oauth-callback error", msg);
    return new Response(htmlPage("Unexpected error", "Something went wrong. Please try again.", null), {
      status: 500, headers: { "Content-Type": "text/html" },
    });
  }
});
