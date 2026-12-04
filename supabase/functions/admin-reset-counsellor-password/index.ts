// Admin-only: regenerate a temporary password for an existing counsellor.
//
// The new password is delivered to the counsellor by email, the same way
// admin-create-counsellor delivers the first one. It is returned in the HTTP
// response ONLY when that email could not be queued — otherwise a credential
// that belongs to somebody else would sit in the admin's browser memory, in
// the network log, and in anything that captured the response, for no reason.
// The admin does not need to see it in the normal case; the counsellor does.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { sendAppEmail } from "../_shared/send-app-email.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function pick(set: string, n: number): string {
  const buf = new Uint8Array(n);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < n; i++) out += set[buf[i] % set.length];
  return out;
}

function generatePassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*";
  const all = upper + lower + digits + symbols;
  // Guarantee at least one of each required class (upper, lower, digit)
  // to satisfy Supabase Auth's character-class password policy.
  const required = pick(upper, 2) + pick(lower, 2) + pick(digits, 2) + pick(symbols, 1);
  const rest = pick(all, 9);
  const combined = (required + rest).split("");
  // Fisher-Yates shuffle
  const rand = new Uint32Array(combined.length);
  crypto.getRandomValues(rand);
  for (let i = combined.length - 1; i > 0; i--) {
    const j = rand[i] % (i + 1);
    [combined[i], combined[j]] = [combined[j], combined[i]];
  }
  return combined.join("");
}

// Resetting somebody's password is a privileged, irreversible-for-them action.
// Even an admin should not be able to loop it: a compromised admin session
// would otherwise be able to rotate every counsellor's credentials as fast as
// the network allows. Backed by the check_rate_limit() DB function so the cap
// holds across edge-function isolates rather than per process.
const RATE_WINDOW_SECONDS = 60 * 60;
const RATE_MAX = 20;

async function rateLimited(
  admin: ReturnType<typeof createClient>,
  adminUserId: string,
): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc("check_rate_limit", {
      _key: `admin-reset-counsellor-password:${adminUserId}`,
      _window_seconds: RATE_WINDOW_SECONDS,
      _max_requests: RATE_MAX,
    });
    // Fail open on infra error: an admin locked out of password resets by a
    // transient DB problem is worse than the throttle briefly not applying.
    if (error) {
      console.error("check_rate_limit error:", error);
      return false;
    }
    return data === false;
  } catch (e) {
    console.error("check_rate_limit exception:", e);
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
    if (!SUPABASE_URL || !SERVICE_ROLE || !ANON_KEY) {
      return json({ error: "Server configuration error" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing auth" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: isAdminData, error: roleErr } = await userClient.rpc("is_admin");
    if (roleErr || !isAdminData) {
      return json({ error: "Forbidden — admin role required" }, 403);
    }

    // Who is doing this — needed for the throttle key and the audit trail.
    const { data: callerData } = await userClient.auth.getUser();
    const callerId = callerData?.user?.id ?? null;
    if (!callerId) return json({ error: "Missing auth" }, 401);

    let body: { target_user_id?: string };
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }
    const targetId = body.target_user_id?.trim();
    if (!targetId) return json({ error: "target_user_id required" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (await rateLimited(admin, callerId)) {
      return json(
        { error: "Too many password resets. Try again in an hour." },
        429,
      );
    }

    // Confirm the target is actually a teacher/counsellor.
    const { data: roleRow } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", targetId)
      .eq("role", "teacher")
      .maybeSingle();
    if (!roleRow) return json({ error: "User is not a counsellor" }, 404);

    const { data: profile } = await admin
      .from("profiles")
      .select("email")
      .eq("user_id", targetId)
      .maybeSingle();

    const password = generatePassword();
    const { error: updateErr } = await admin.auth.admin.updateUserById(targetId, {
      password,
    });
    if (updateErr) {
      console.error("updateUserById failed:", updateErr);
      return json({ error: "Could not reset password" }, 500);
    }

    // Send the new credentials to the counsellor. Reuses the same template
    // the invite uses, so the email they get on a reset reads like the one
    // they got on day one.
    //
    // Direct fetch rather than supabase-js's functions.invoke: invoke does not
    // reliably attach the Authorization header from inside an edge function,
    // which produces UNAUTHORIZED_INVALID_JWT_FORMAT against a verify_jwt
    // target. Same reason admin-create-counsellor does it this way.
    const recipient = profile?.email ?? null;
    let emailWarning: string | null = null;

    if (!recipient) {
      emailWarning = "No email address on file for this counsellor";
    } else {
      try {
        const emailRes = await sendAppEmail("counsellor-invite", recipient, {
          // Unique per reset — an idempotency key shared with the original
          // invite would make the second and every later email a no-op.
          idempotencyKey: `counsellor-reset-${targetId}-${Date.now()}`,
          templateData: {
            email: recipient,
            password,
            loginUrl: "https://pathforge.co.in/auth",
          },
        });
        if (!emailRes.sent) {
          emailWarning = `Email skipped (${emailRes.reason || "unknown"})`;
        }
      } catch (e) {
        emailWarning = "Email delivery failed";
        console.error(e);
      }
    }

    // Not a full audit table — there isn't one — but the reset, who did it and
    // against whom is now recoverable from the function logs.
    console.log(
      `counsellor password reset: admin=${callerId} target=${targetId} emailed=${!emailWarning}`,
    );

    return json({
      success: true,
      user_id: targetId,
      email: recipient,
      email_sent: !emailWarning,
      warning: emailWarning,
      // Only when the email did not go out. In the normal path the admin never
      // sees the counsellor's password at all.
      ...(emailWarning ? { temporary_password: password } : {}),
    });
  } catch (e) {
    console.error("admin-reset-counsellor-password error:", e);
    return json({ error: "Internal server error" }, 500);
  }
});
