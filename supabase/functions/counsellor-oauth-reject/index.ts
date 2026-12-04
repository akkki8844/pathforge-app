// Turn away an identity that signed in through the counsellor portal without
// being provisioned as a counsellor — and clean up after it, but only when
// cleaning up is provably harmless.
//
// ── The problem ──
// The counsellor portal has no sign-up. It offers exactly one thing: sign in.
// But "Continue with Google" is not a sign-in, it is an authentication that
// creates an account if one does not exist, and a Google identity coming back
// from the provider carries no record of which page sent it. So anyone whose
// email an admin has not added ends up with a working account — as a student,
// on a page that never offered to enrol them.
//
// The client marks the round trip as counsellor-initiated before it leaves,
// checks the resulting session's roles when it returns, and calls this when
// the two do not agree.
//
// ── Why this deletes anything at all ──
// Signing them out is not enough. The row survives, and the next time an admin
// adds that person properly, `admin-create-counsellor` finds a profile with
// their email and returns 409 "An account with this email already exists" —
// so the accidental account blocks the real one, and the admin has no way to
// see why. Removing it is what makes the rejection actually mean "you were
// never registered".
//
// ── Why it will refuse to delete far more often than it deletes ──
// This is the only endpoint in the app that removes a user, so it is written
// to fail closed. Every one of these must hold, and the function returns
// `deleted: false` with a reason rather than erroring if any does not:
//
//   * The caller presents their OWN valid JWT. There is no user id parameter;
//     an account can only ever remove itself. Nothing an attacker can send
//     names someone else.
//   * They hold no teacher or admin role and have no teacher_profile — i.e.
//     they really are not a counsellor.
//   * The account was created within FRESH_WINDOW_MS. An existing student who
//     wanders onto the counsellor page and clicks Google signs into the
//     account they already had; it is old, so it is refused and they simply
//     get signed out. Their account is never at risk.
//   * The account is empty: onboarding not completed and no onboarding_data
//     row. A real student, however new, has answered something.
//
// The remaining case — an account made minutes ago, with nothing in it, by
// someone standing on the counsellor sign-in page — is an account with no
// content and no owner intent behind it. If we are wrong, the cost is that
// they sign up again on the student page.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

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

/**
 * How recently the account must have been created to be removable.
 *
 * Five minutes is a provider round trip plus a slow consent screen plus a
 * password manager, with room to spare. It is deliberately not an hour: the
 * longer this window, the more real accounts it can reach.
 */
const FRESH_WINDOW_MS = 5 * 60 * 1000;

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
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    // Whose account this is, established from the token and from nothing else.
    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userErr,
    } = await userClient.auth.getUser(authHeader.replace("Bearer ", ""));
    if (userErr || !user) return json({ error: "Unauthorized" }, 401);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    /* ── Are they actually a counsellor after all? ─────────────────────── */

    const { data: roles, error: rolesErr } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id);
    if (rolesErr) {
      console.error("counsellor-oauth-reject: role lookup failed", rolesErr);
      return json({ error: "Could not verify the account" }, 500);
    }

    const held = new Set((roles ?? []).map((r: { role: string }) => r.role));
    if (held.has("admin") || held.has("teacher")) {
      // The client got it wrong, or a role landed between the two checks.
      // Either way this account is entitled to be here; touch nothing.
      return json({ deleted: false, reason: "PROVISIONED", provisioned: true });
    }

    const { data: teacherProfile } = await admin
      .from("teacher_profiles")
      .select("id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (teacherProfile) {
      return json({ deleted: false, reason: "PROVISIONED", provisioned: true });
    }

    /* ── Is removing it safe? ──────────────────────────────────────────── */

    const createdAt = Date.parse(user.created_at ?? "");
    const fresh = Number.isFinite(createdAt) && Date.now() - createdAt < FRESH_WINDOW_MS;
    if (!fresh) {
      // An account that predates this sign-in belongs to someone. Turning them
      // away is the whole job; deleting them was never part of it.
      return json({ deleted: false, reason: "NOT_FRESH", provisioned: false });
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("onboarding_completed")
      .eq("user_id", user.id)
      .maybeSingle();
    if (profile?.onboarding_completed) {
      return json({ deleted: false, reason: "HAS_DATA", provisioned: false });
    }

    const { data: onboarding } = await admin
      .from("onboarding_data")
      .select("user_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (onboarding) {
      return json({ deleted: false, reason: "HAS_DATA", provisioned: false });
    }

    /* ── Remove it ─────────────────────────────────────────────────────── */

    const { error: deleteErr } = await admin.auth.admin.deleteUser(user.id);
    if (deleteErr) {
      console.error("counsellor-oauth-reject: delete failed", deleteErr);
      // Not an error the student needs to see. They are signed out either way;
      // the only consequence is that an admin adding this email later may hit
      // the duplicate check, which is recoverable and visible to them.
      return json({ deleted: false, reason: "DELETE_FAILED", provisioned: false });
    }

    console.log("counsellor-oauth-reject: removed unprovisioned account", user.id);
    return json({ deleted: true, reason: "REMOVED", provisioned: false });
  } catch (e) {
    console.error("counsellor-oauth-reject failed", e);
    return json({ error: "Could not complete the request" }, 500);
  }
});
