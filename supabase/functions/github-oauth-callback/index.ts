import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

// Public endpoint hit by GitHub's redirect. Verifies state from DB.
function getCallbackUrl(): string {
  const url = Deno.env.get("SUPABASE_URL")!;
  return `${url}/functions/v1/github-oauth-callback`;
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isAllowedOrigin(hostname: string): boolean {
  return (
    hostname === "pathforge.co.in" ||
    hostname === "www.pathforge.co.in" ||
    hostname === "localhost" ||
    hostname.endsWith(".lovable.app") ||
    hostname.endsWith(".lovableproject.com")
  );
}

function sanitizeRedirect(redirectTo: string | null): string {
  if (!redirectTo) return "/";
  if (redirectTo.startsWith("/") && !redirectTo.startsWith("//") && !redirectTo.startsWith("/\\")) {
    return redirectTo;
  }
  try {
    const u = new URL(redirectTo);
    if ((u.protocol === "https:" || u.hostname === "localhost") && isAllowedOrigin(u.hostname)) {
      return u.toString();
    }
  } catch { /* ignore */ }
  return "/";
}

function htmlPage(title: string, message: string, redirectTo: string | null) {
  const safeRedirect = sanitizeRedirect(redirectTo);
  const t = escapeHtml(title);
  const m = escapeHtml(message);
  // Escape "<" inside the JS string literal so a redirect containing
  // "</script>" cannot terminate the block and inject script.
  const redirectLiteral = JSON.stringify(safeRedirect).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${t}</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#0b1220;color:#e6e9ef;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px}.card{max-width:420px;text-align:center;background:#121a2c;border:1px solid #1f2a44;border-radius:16px;padding:32px}h1{font-size:18px;margin:0 0 8px;font-weight:600}p{font-size:14px;color:#9aa4b8;line-height:1.55;margin:0 0 16px}a{color:#7aa2ff;text-decoration:none;font-size:14px}</style>
</head><body><div class="card"><h1>${t}</h1><p>${m}</p><a href="${escapeHtml(safeRedirect)}">Return to app</a><script>
(function(){
  var redirect = ${redirectLiteral};
  try {
    if (window.opener && !window.opener.closed) {
      try { window.opener.postMessage({ type: 'github-oauth-complete' }, '*'); } catch (e) {}
      setTimeout(function(){ try { window.close(); } catch(e){} }, 600);
      return;
    }
  } catch (e) {}
  setTimeout(function(){ window.location.href = redirect; }, 1200);
})();
</script></div></body></html>`;
}

type GhProfile = {
  login: string | null;
  avatar: string | null;
  name: string | null;
  email: string | null;
};

async function fetchGithubProfile(accessToken: string): Promise<GhProfile> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "Pathforge",
  };
  const profile: GhProfile = { login: null, avatar: null, name: null, email: null };

  try {
    const ui = await fetch("https://api.github.com/user", { headers });
    if (ui.ok) {
      const j = await ui.json();
      profile.login = j.login ?? null;
      profile.avatar = j.avatar_url ?? null;
      profile.name = j.name ?? null;
      profile.email = j.email ?? null;
    }
  } catch { /* ignore */ }

  if (!profile.email) {
    try {
      const er = await fetch("https://api.github.com/user/emails", { headers });
      if (er.ok) {
        const list = (await er.json()) as Array<{ email: string; primary: boolean; verified: boolean }>;
        const primary = list.find((e) => e.primary && e.verified) ?? list.find((e) => e.verified);
        profile.email = primary?.email ?? null;
      }
    } catch { /* ignore */ }
  }

  return profile;
}

Deno.serve(async (req) => {
  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const CLIENT_ID = Deno.env.get("GITHUB_OAUTH_CLIENT_ID");
    const CLIENT_SECRET = Deno.env.get("GITHUB_OAUTH_CLIENT_SECRET");

    if (!CLIENT_ID || !CLIENT_SECRET) {
      return new Response(htmlPage("Setup incomplete", "GitHub OAuth credentials are not configured on the server.", null), {
        status: 500, headers: { "Content-Type": "text/html" },
      });
    }

    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const error = url.searchParams.get("error");

    if (error) {
      console.error("github oauth error param", error);
      return new Response(htmlPage("Connection cancelled", "GitHub authorization was cancelled or denied.", null), {
        status: 200, headers: { "Content-Type": "text/html" },
      });
    }
    if (!code || !state) {
      return new Response(htmlPage("Invalid request", "Missing code or state.", null), {
        status: 400, headers: { "Content-Type": "text/html" },
      });
    }

    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    const { data: stateRow, error: stateErr } = await admin
      .from("github_oauth_states")
      .select("user_id, redirect_to, expires_at, mode")
      .eq("state", state)
      .maybeSingle();

    if (stateErr || !stateRow) {
      return new Response(htmlPage("Invalid state", "This OAuth attempt is unknown or already used.", null), {
        status: 400, headers: { "Content-Type": "text/html" },
      });
    }
    if (new Date(stateRow.expires_at).getTime() < Date.now()) {
      await admin.from("github_oauth_states").delete().eq("state", state);
      return new Response(htmlPage("Expired", "This OAuth attempt has expired. Please try again.", stateRow.redirect_to), {
        status: 400, headers: { "Content-Type": "text/html" },
      });
    }

    await admin.from("github_oauth_states").delete().eq("state", state);

    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        code,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        redirect_uri: getCallbackUrl(),
      }),
    });

    const tokenJson = await tokenRes.json();
    if (!tokenRes.ok || tokenJson.error || !tokenJson.access_token) {
      console.error("GitHub token exchange failed", tokenJson);
      return new Response(htmlPage("Connection failed", "GitHub token exchange failed. Please try again.", stateRow.redirect_to), {
        status: 400, headers: { "Content-Type": "text/html" },
      });
    }

    const accessToken = tokenJson.access_token as string;
    const refreshToken = (tokenJson.refresh_token as string | undefined) ?? null;
    const scope = (tokenJson.scope as string | undefined) ?? null;
    const expiresIn = Number(tokenJson.expires_in ?? 0);
    const tokenExpiresAt = expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;

    const profile = await fetchGithubProfile(accessToken);

    const isSignIn = stateRow.mode === "signin";
    let userId = stateRow.user_id as string | null;
    let actionLink: string | null = null;

    if (isSignIn) {
      if (!profile.email) {
        return new Response(
          htmlPage(
            "No email from GitHub",
            "Your GitHub account has no verified email we can read. Add and verify an email on GitHub, or sign in with email instead.",
            stateRow.redirect_to,
          ),
          { status: 400, headers: { "Content-Type": "text/html" } },
        );
      }

      const landing = sanitizeRedirect(stateRow.redirect_to);

      // Mint a one-time login link. If no account exists yet, create one first.
      const gen = async () =>
        await admin.auth.admin.generateLink({
          type: "magiclink",
          email: profile.email!,
          options: { redirectTo: landing },
        });

      let { data: linkData, error: linkErr } = await gen();

      if (linkErr) {
        const { data: created, error: createErr } = await admin.auth.admin.createUser({
          email: profile.email,
          email_confirm: true,
          user_metadata: {
            full_name: profile.name ?? profile.login ?? undefined,
            avatar_url: profile.avatar ?? undefined,
            github_login: profile.login ?? undefined,
            provider: "github",
          },
        });
        if (createErr || !created?.user) {
          console.error("GitHub sign-in user create failed", createErr);
          return new Response(htmlPage("Sign-in failed", "Could not create your Pathforge account. Please try again.", stateRow.redirect_to), {
            status: 500, headers: { "Content-Type": "text/html" },
          });
        }
        ({ data: linkData, error: linkErr } = await gen());
      }

      if (linkErr || !linkData?.properties?.action_link) {
        console.error("GitHub sign-in link generation failed", linkErr);
        return new Response(htmlPage("Sign-in failed", "Could not complete GitHub sign-in. Please try again.", stateRow.redirect_to), {
          status: 500, headers: { "Content-Type": "text/html" },
        });
      }

      userId = linkData.user?.id ?? null;
      actionLink = linkData.properties.action_link;
    }

    if (userId) {
      const { data: existing } = await admin
        .from("user_github_connections")
        .select("refresh_token")
        .eq("user_id", userId)
        .maybeSingle();

      const { error: upsertErr } = await admin
        .from("user_github_connections")
        .upsert(
          {
            user_id: userId,
            access_token: accessToken,
            refresh_token: refreshToken ?? existing?.refresh_token ?? null,
            token_expires_at: tokenExpiresAt,
            scope,
            github_login: profile.login,
            github_avatar_url: profile.avatar,
            github_name: profile.name,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        );

      if (upsertErr) {
        console.error("GitHub token upsert failed", upsertErr);
        if (!isSignIn) {
          return new Response(htmlPage("Storage failed", "Could not save GitHub connection. Please try again.", stateRow.redirect_to), {
            status: 500, headers: { "Content-Type": "text/html" },
          });
        }
      }
    }

    if (isSignIn && actionLink) {
      // Hand the browser to Supabase Auth, which sets the session and then
      // bounces to the app landing page.
      return new Response(null, { status: 302, headers: { Location: actionLink } });
    }

    return new Response(
      htmlPage("GitHub connected", `Connected${profile.login ? ` as @${profile.login}` : ""}. You can close this tab.`, stateRow.redirect_to),
      { status: 200, headers: { "Content-Type": "text/html" } },
    );
  } catch (e) {
    console.error("github-oauth-callback error", e instanceof Error ? e.message : e);
    return new Response(htmlPage("Unexpected error", "Something went wrong. Please try again.", null), {
      status: 500, headers: { "Content-Type": "text/html" },
    });
  }
});
