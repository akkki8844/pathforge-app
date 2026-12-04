import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Scopes for a classic OAuth App. GitHub Apps ignore this and use the
// permissions configured on the app itself, so sending it is harmless.
const SCOPES = ["read:user", "user:email", "public_repo"].join(" ");

function getCallbackUrl(): string {
  const url = Deno.env.get("SUPABASE_URL")!;
  return `${url}/functions/v1/github-oauth-callback`;
}

// Only these origins may be used as the post-sign-in landing page.
function isAllowedOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    if (u.protocol !== "https:" && u.hostname !== "localhost") return false;
    return (
      u.hostname === "pathforge.co.in" ||
      u.hostname === "www.pathforge.co.in" ||
      u.hostname === "localhost" ||
      u.hostname.endsWith(".lovable.app") ||
      u.hostname.endsWith(".lovableproject.com")
    );
  } catch {
    return false;
  }
}

function safePath(raw: unknown): string | null {
  return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\")
    ? raw
    : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const CLIENT_ID = Deno.env.get("GITHUB_OAUTH_CLIENT_ID");
    if (!CLIENT_ID) {
      return new Response(JSON.stringify({ error: "GITHUB_OAUTH_CLIENT_ID not configured" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const mode = body?.mode === "signin" ? "signin" : "connect";

    let userId: string | null = null;
    let redirectTo: string | null = null;

    if (mode === "connect") {
      // Linking GitHub to an existing signed-in Pathforge account.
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
      userId = userData.user.id;
      redirectTo = safePath(body?.redirect_to);
    } else {
      // Signing in / signing up with GitHub — no session exists yet.
      const origin = typeof body?.origin === "string" ? body.origin.replace(/\/$/, "") : "";
      if (!isAllowedOrigin(origin)) {
        return new Response(JSON.stringify({ error: "Invalid origin" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      redirectTo = `${origin}${safePath(body?.redirect_to) ?? "/dashboard"}`;
    }

    const stateBytes = new Uint8Array(32);
    crypto.getRandomValues(stateBytes);
    const state = Array.from(stateBytes).map((b) => b.toString(16).padStart(2, "0")).join("");

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);
    const { error: insertErr } = await admin
      .from("github_oauth_states")
      .insert({ state, user_id: userId, redirect_to: redirectTo, mode });

    if (insertErr) {
      console.error("github-oauth-init insert state failed", insertErr);
      return new Response(JSON.stringify({ error: "Internal server error" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const params = new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: getCallbackUrl(),
      scope: SCOPES,
      state,
      allow_signup: "true",
    });

    return new Response(
      JSON.stringify({ url: `https://github.com/login/oauth/authorize?${params.toString()}` }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    console.error("github-oauth-init error", e instanceof Error ? e.message : e);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
