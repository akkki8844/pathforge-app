// LOR public portal — token-based, no auth.
// Actions:
//   load:   look up an invite token, return recommender + student info + signed packet URL
//   submit: upload the recommender's letter to private storage + mark submitted
//
// All DB access is via service role; the security-definer RPCs enforce
// token validity/expiry/revocation.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_BYTES = 15 * 1024 * 1024; // 15 MB
// A 15 MB file becomes ~20 MB of base64, plus the data-URL prefix and the rest
// of the JSON envelope. This endpoint is public (verify_jwt = false), so the
// body has to be bounded before anything decodes it — otherwise an anonymous
// caller can OOM the isolate with a single oversized string.
const MAX_BODY_CHARS = 22 * 1024 * 1024;
const ALLOWED_EXT = ["pdf", "doc", "docx"];

function b64ToBytes(b64: string): Uint8Array {
  const clean = b64.includes(",") ? b64.split(",")[1] : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80) || "letter";
}

// This endpoint is public (verify_jwt = false) and takes a bearer-style token
// in the body, so it is the one surface where an anonymous caller can probe
// tokens. Guessing one is not realistic — an invite token is two v4 UUIDs, 244
// bits — but nothing else bounds how many requests one source can make against
// a service-role code path that does storage work. Per-IP, backed by
// check_rate_limit() so the cap holds across isolates.
const RATE_WINDOW_SECONDS = 10 * 60;
const RATE_MAX = 60;

// Structural rather than `ReturnType<typeof createClient>`: the two-argument
// call below and the three-argument call in Deno.serve() infer different
// default generics for the same client type, and this helper only ever
// touches `.rpc()` anyway.
async function rateLimited(
  admin: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
  ip: string,
): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc("check_rate_limit", {
      _key: `lor-portal:${ip}`,
      _window_seconds: RATE_WINDOW_SECONDS,
      _max_requests: RATE_MAX,
    });
    // Fail open: a recommender blocked from submitting a letter by a transient
    // DB error is a worse outcome than the throttle not applying for a moment.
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
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(SUPABASE_URL, SERVICE_KEY);

    const tooLarge = new Response(JSON.stringify({ error: "file too large (max 15 MB)" }), {
      status: 413,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

    const declaredLength = Number(req.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_CHARS) return tooLarge;

    const raw = await req.text().catch(() => "");
    if (raw.length > MAX_BODY_CHARS) return tooLarge;

    let body: Record<string, unknown> = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
    // Both go straight into an RPC call — reject non-strings and absurd
    // lengths here rather than letting Postgres reject them as a 500.
    const action = typeof body.action === "string" ? body.action : "";
    const token = typeof body.token === "string" && body.token.length <= 256 ? body.token : "";

    if (!action || !token) {
      return new Response(JSON.stringify({ error: "missing action or token" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || req.headers.get("cf-connecting-ip")
      || "unknown";
    if (await rateLimited(admin, ip)) {
      return new Response(JSON.stringify({ error: "Too many requests. Please try again shortly." }), {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "load") {
      const { data, error } = await admin.rpc("get_recommender_invite", { _token: token });
      if (error) throw error;
      const result = data as Record<string, any>;
      if (result?.error) {
        return new Response(JSON.stringify(result), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Attach signed packet URL if a packet artifact exists
      let packet_url: string | null = null;
      const artifactId = result?.recommender?.last_packet_artifact_id;
      if (artifactId) {
        const { data: art } = await admin
          .from("advisor_artifacts")
          .select("file_path")
          .eq("id", artifactId)
          .maybeSingle();
        if (art?.file_path) {
          const { data: signed } = await admin.storage
            .from("advisor-artifacts")
            .createSignedUrl(art.file_path, 60 * 30);
          packet_url = signed?.signedUrl ?? null;
        }
      }

      return new Response(JSON.stringify({ ...result, packet_url }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "submit") {
      const file_b64 = typeof body.file_b64 === "string" ? body.file_b64 : "";
      const filename = safeName(String(body.filename ?? "letter.pdf"));
      // Bounded: `notes` is written to the student's row from a public endpoint.
      const rawNotes = body.notes as string | undefined | null;
      const notes = typeof rawNotes === "string" ? rawNotes.slice(0, 5000) : null;

      if (!file_b64) {
        return new Response(JSON.stringify({ error: "missing file" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Cheap checks before the expensive base64 decode.
      if (file_b64.length > MAX_BODY_CHARS) return tooLarge;
      const ext = (filename.split(".").pop() ?? "").toLowerCase();
      if (!ALLOWED_EXT.includes(ext)) {
        return new Response(JSON.stringify({ error: "only PDF or Word documents" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Validate the invite token (validity/expiry/revocation live in the
      // security-definer RPC) BEFORE doing any work on the attacker-controlled
      // payload, and to get user_id + recommender_id.
      const { data: meta, error: metaErr } = await admin.rpc("get_recommender_invite", { _token: token });
      if (metaErr) throw metaErr;
      const m = meta as Record<string, any>;
      if (m?.error) {
        return new Response(JSON.stringify(m), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let bytes: Uint8Array;
      try {
        bytes = b64ToBytes(file_b64);
      } catch {
        return new Response(JSON.stringify({ error: "could not read that file" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (bytes.byteLength > MAX_BYTES) return tooLarge;

      const userId = m.user_id as string;
      const recId = m.recommender.id as string;
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const path = `${userId}/${recId}/${stamp}-${filename}`;

      const contentType = ext === "pdf"
        ? "application/pdf"
        : ext === "docx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "application/msword";

      const { error: upErr } = await admin.storage
        .from("lor-letters")
        .upload(path, bytes, { contentType, upsert: false });
      if (upErr) throw upErr;

      const { data: subData, error: subErr } = await admin.rpc("submit_recommender_letter", {
        _token: token,
        _file_path: path,
        _notes: notes,
      });
      if (subErr) throw subErr;

      return new Response(JSON.stringify({ ok: true, result: subData }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "unknown action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("lor-portal error", e);
    return new Response(JSON.stringify({ error: "Something went wrong, please try again." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
