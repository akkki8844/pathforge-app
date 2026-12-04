// Public entry point for the three unauthenticated forms: /contact, the
// enterprise enquiry on /pricing, and the feedback widget.
//
// Why this function exists at all:
//   All three used to invoke `send-transactional-email` straight from the
//   browser. That function is service-role-only on purpose -- it will render any
//   template to any recipient, so a browser-reachable version is an open
//   phishing relay -- and it is not in config.toml's verify_jwt=false list, so
//   an unauthenticated visitor's call never even reached it. Every one of those
//   invocations failed, and because supabase.functions.invoke() RESOLVES on a
//   non-2xx (it returns { data, error } rather than throwing), the callers'
//   try/catch never fired and the UI reported "Message sent!" regardless.
//
// This function is the narrow, safe substitute. It is public, but unlike
// send-transactional-email the caller controls neither the template nor the
// team recipient -- only the contents of a message addressed to us, plus a
// confirmation sent to an address it just proved it typed. It persists the
// submission before attempting delivery, so a mail outage can no longer lose a
// customer's message, and it rate-limits per source.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { sendAppEmail } from "../_shared/send-app-email.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Fixed at the callee. A caller cannot redirect team notifications elsewhere.
const TEAM_EMAIL = "pathforge.co@gmail.com";

const MAX_BODY_CHARS = 64 * 1024;
const RATE_LIMIT_PER_HOUR = 5;

type Kind = "contact" | "enterprise" | "feedback";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

// Deliberately permissive -- this is a typo guard, not an authorisation check.
// Anything that reaches the mail provider and bounces is the provider's problem.
function isEmail(v: string): boolean {
  return /^[^@\s]+@[^@\s.]+\.[^@\s]+$/.test(v) && v.length <= 320;
}

/** Salted SHA-256 of the client IP. Enough to rate-limit a source without
 *  storing an address we have no reason to keep. */
async function hashIp(ip: string, salt: string): Promise<string | null> {
  if (!ip) return null;
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!SUPABASE_URL || !SERVICE_KEY) {
    console.error("public-contact: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    return json({ error: "Server configuration error" }, 500);
  }
  const admin = createClient(SUPABASE_URL, SERVICE_KEY);

  // ---- parse + validate -----------------------------------------------------

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_CHARS) {
    return json({ error: "Message is too long." }, 413);
  }
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY_CHARS) return json({ error: "Message is too long." }, 413);

  let body: Record<string, unknown>;
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return json({ error: "Invalid request." }, 400);
  }

  const kind = str(body.kind, 32) as Kind;
  if (!["contact", "enterprise", "feedback"].includes(kind)) {
    return json({ error: "Invalid request." }, 400);
  }

  const name = str(body.name, 200);
  const email = str(body.email, 320);
  const subject = str(body.subject, 200);
  const organization = str(body.organization, 200);
  const message = str(body.message, 5000);

  if (message.length < 5) {
    return json({ error: "Please write a little more." }, 400);
  }
  // Contact and enterprise both collect an address and send a confirmation to
  // it, so it has to be present and plausible. Feedback may be anonymous.
  if (kind !== "feedback") {
    if (!name) return json({ error: "Name is required." }, 400);
    if (!isEmail(email)) return json({ error: "A valid email address is required." }, 400);
  } else if (email && !isEmail(email)) {
    return json({ error: "That email address doesn't look right." }, 400);
  }

  // ---- rate limit -----------------------------------------------------------

  const ip =
    (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
    req.headers.get("cf-connecting-ip") ||
    "";
  // Salted with the service key so the hashes are useless outside this project
  // and cannot be reversed by enumerating the IPv4 space against a rainbow table.
  const ipHash = await hashIp(ip, SERVICE_KEY);

  if (ipHash) {
    // Dedicated rate-limit store: never reveals anything about stored submissions.
    const { data: allowed, error: rlErr } = await admin.rpc("check_rate_limit", {
      _key: `public-contact:${ipHash}`,
      _window_seconds: 60 * 60,
      _max_requests: RATE_LIMIT_PER_HOUR,
    });
    // Fail open on an infra error so genuine messages are not swallowed.
    if (!rlErr && allowed === false) {
      return json(
        { error: "You've sent several messages already. Please try again in an hour." },
        429,
      );
    }
  }

  // ---- who sent it ----------------------------------------------------------

  // Derived from the bearer token, never from the body. A body-supplied user_id
  // would let a caller attribute a message to someone else -- and, since the
  // column carries an FK to auth.users, let them 500 the endpoint with any
  // random uuid. The header is optional: these forms are public, and an
  // anonymous submission simply records NULL.
  let userId: string | null = null;
  const bearer = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (bearer && bearer !== Deno.env.get("SUPABASE_ANON_KEY")) {
    const { data: u } = await admin.auth.getUser(bearer);
    userId = u?.user?.id ?? null;
  }

  // ---- persist BEFORE sending ----------------------------------------------

  const { data: row, error: insertErr } = await admin
    .from("contact_submissions")
    .insert({
      kind,
      name: name || null,
      email: email || null,
      subject: subject || (kind === "enterprise" ? "Enterprise enquiry" : null),
      message,
      user_id: userId,
      ip_hash: ipHash,
      user_agent: (req.headers.get("user-agent") ?? "").slice(0, 500) || null,
    })
    .select("id")
    .single();

  if (insertErr) {
    console.error("public-contact: insert failed", insertErr);
    return json({ error: "Could not accept your message. Please try again." }, 500);
  }
  const submissionId = row.id as string;

  // ---- deliver --------------------------------------------------------------

  // Server-side only. The browser never gets to choose a template or a recipient.
  async function send(
    templateName: string,
    recipientEmail: string,
    templateData: Record<string, unknown>,
  ) {
    const result = await sendAppEmail(templateName, recipientEmail, {
      // Derived from the row id, so a retried request cannot double-send.
      idempotencyKey: `${templateName}-${submissionId}`,
      templateData,
    });
    if (!result.sent) {
      throw new Error(`${templateName} -> ${result.reason}`);
    }
  }

  const teamPayload =
    kind === "feedback"
      ? {
          message,
          fromEmail: email || "(anonymous guest)",
          fromUserId: userId,
        }
      : kind === "enterprise"
      ? { name, email, organization: organization || "—", message }
      : { fromName: name, fromEmail: email, subject: subject || "General", message };

  const teamTemplate =
    kind === "feedback"
      ? "user-feedback-notification"
      : kind === "enterprise"
      ? "enterprise-inquiry-notification"
      : "contact-notification";

  try {
    // The team notification is the one that must land -- it is the message
    // itself. Await it, and report failure honestly if it doesn't.
    await send(teamTemplate, TEAM_EMAIL, teamPayload);
  } catch (e) {
    console.error("public-contact: team notification failed", e);
    await admin
      .from("contact_submissions")
      .update({ email_status: "failed", email_error: String(e).slice(0, 1000) })
      .eq("id", submissionId);
    return json(
      {
        error:
          "We saved your message but couldn't deliver the notification. " +
          "We'll still see it — or email us directly if it's urgent.",
        saved: true,
      },
      502,
    );
  }

  // No confirmation is emailed to the submitter. The address is unverified,
  // so mailing it (with any caller-written text) would let anyone use this
  // public endpoint to send mail in our name to arbitrary recipients.

  await admin
    .from("contact_submissions")
    .update({ email_status: "sent", handled_at: new Date().toISOString() })
    .eq("id", submissionId);

  return json({ ok: true, id: submissionId });
});
