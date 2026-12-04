// Server-side bug reporting for edge functions.
//
// The browser reports every edge function that returns a non-2xx, so anything
// a user triggers is already covered. What the browser cannot see is a failure
// with no browser attached: a cron run, a webhook, a background send — and the
// inside of a failure it can see. "500 Internal Server Error" in Admin → Bugs
// is a fact; the Deno stack that produced it is a fix.
//
// Writes go through the same `report_bug()` RPC the client uses, under the
// service role. Deliberately fire-and-forget and swallowing its own errors: a
// function must never fail because it could not file a report about failing.

type ServerBugInput = {
  /** The function reporting, e.g. "voice-advisor". */
  functionName: string;
  /** What went wrong. An Error, or anything thrown. */
  error: unknown;
  /** Extra detail worth having at triage time. Keep it free of secrets. */
  context?: Record<string, unknown>;
  severity?: "low" | "medium" | "high" | "critical";
  /** The signed-in user, when the function knows it. */
  userId?: string | null;
};

const messageOf = (e: unknown): { message: string; stack?: string } => {
  if (e instanceof Error) return { message: e.message || String(e), stack: e.stack };
  if (typeof e === "string") return { message: e };
  try {
    return { message: JSON.stringify(e).slice(0, 1000) };
  } catch {
    return { message: String(e) };
  }
};

/**
 * Normalise the volatile parts of a message so repeated failures of the same
 * cause collapse into one row. Mirrors the client-side rule in
 * `src/lib/bugs/reporter.ts` — the two must agree, or the same bug hit from the
 * server and from the browser would show up as two unrelated reports.
 */
const normalise = (m: string): string =>
  m
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<uuid>")
    .replace(/\b[0-9a-f]{16,}\b/gi, "<hash>")
    .replace(/https?:\/\/[^\s"')]+/gi, "<url>")
    .replace(/\b\d+\b/g, "<n>")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);

const hash = (input: string): string => {
  let h = 5381;
  for (let i = 0; i < input.length; i++) h = ((h << 5) + h + input.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

export async function reportServerBug(input: ServerBugInput): Promise<void> {
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return;

    const { message, stack } = messageOf(input.error);
    const payload = {
      fingerprint: `server:${hash(`${input.functionName}|${normalise(message)}`)}`,
      source: "server",
      severity: input.severity ?? "high",
      title: `${input.functionName} failed: ${message.slice(0, 140)}`,
      error_message: message,
      error_stack: stack ?? null,
      function_name: input.functionName,
      context: { ...(input.context ?? {}), user_id: input.userId ?? null, runtime: "edge" },
    };

    await fetch(`${url}/rest/v1/rpc/report_bug`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ _payload: payload }),
    });
  } catch (_e) {
    // Intentionally silent. See the note at the top of this file.
  }
}
