import { reportServerBug } from "./reportBug.ts";

// Shared fallback caller for the Lovable AI gateway.
//
// Every function below used to hardcode a single preview-tagged model
// (gemini-3-flash-preview, gemini-3.1-pro-preview, ...) with no fallback.
// Preview models get rotated and retired upstream without notice, and when
// that happens the gateway calls all fail identically, indistinguishably
// from any other error — the whole surface (Journey, Advisor tools, LOR
// strategy/strength/emails, professor lookup, admissions analysis, content
// moderation, essay/profile refinement) breaks at once with no single place
// to fix it. Centralizing the retry-across-models logic here means a future
// model retirement is a one-file fix instead of a fifteen-file hunt.
//
// It is also where the second provider lives. See BACKUP_MODELS below: when
// Lovable reports the account is out of credit, the same request is replayed
// against Fireworks so the AI features keep working instead of going dark.
export type GatewayProvider = "lovable" | "openrouter" | "fireworks";

export type GatewayOutcome =
  | { ok: true; data: any; model: string; provider: GatewayProvider }
  | { ok: false; status: number; errText: string };

const LOVABLE_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const FIREWORKS_URL = "https://api.fireworks.ai/inference/v1/chat/completions";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

/**
 * OpenRouter, the first stand-in when Lovable reports the account out of credit.
 *
 * It goes ahead of Fireworks because it serves the same model families the
 * requests were written for (Gemini, GPT), accepts images, tools and streaming
 * exactly as the Lovable gateway does, and so the advisor answers at the
 * quality the student chose rather than at the quality of a cheap stand-in.
 * Fireworks stays behind it as the last resort.
 *
 * Needs OPENROUTER_API_KEY in the function secrets. Without it this provider is
 * skipped and the chain behaves as it did before.
 */
const OPENROUTER_MODELS = {
  pro: ["google/gemini-2.5-pro", "google/gemini-2.5-flash", "openai/gpt-5-mini"],
  standard: ["google/gemini-2.5-flash", "openai/gpt-5-mini", "google/gemini-2.5-flash-lite"],
} as const;

/**
 * The requested model first when OpenRouter is likely to know it, then the
 * tier's proven ids. Preview ids are left out of the head of the list: Lovable
 * exposes some that OpenRouter names differently, and a 404 costs a round trip
 * before the working model is reached.
 */
function openRouterChainFor(models: string[]): string[] {
  const first = (models[0] ?? "").toLowerCase();
  const tier = first.includes("pro") ? OPENROUTER_MODELS.pro : OPENROUTER_MODELS.standard;
  const head = /^(google|openai)\/[a-z0-9.\-]+$/.test(first) && !first.includes("preview") ? [first] : [];
  return [...new Set([...head, ...tier])];
}

function openRouterHeaders(key: string): Record<string, string> {
  return {
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    "HTTP-Referer": "https://pathforge.tech",
    "X-Title": "Pathforge",
  };
}

/**
 * Fireworks stand-ins.
 *
 * This runs on a personal Fireworks balance, so the only two models here are
 * the two cheapest on the platform that can actually do the job. Per million
 * tokens, in/out:
 *
 *   nemotron-lightning-3p5-30b-a3b   $0.05 / $0.20
 *   glm-5p3-flash                    $0.15 / $0.50
 *
 * For scale, the frontier models on the same platform run to $3.00 / $15.00 —
 * seventy-five times the output price — and an earlier version of this file
 * mapped "pro" requests onto them. It does not any more. A backup that
 * quietly costs more per call than the primary is not a backup, it is a bill.
 *
 * Both were checked against a live key for chat completions, forced tool
 * calls and JSON mode, because all three are load-bearing in this codebase
 * and a backup that cannot do them is no backup at all. Measured cost of a
 * real admissions-analysis call: $0.0001 on nemotron, $0.00012 on GLM. Ten
 * thousand such calls is about a dollar.
 *
 * Two entries rather than one because a Fireworks id can be listed by the API
 * and still not be deployed to an account, which returns 404. Vision is the
 * one uneven capability — nemotron cannot read an image and GLM can, so a
 * request with an attachment errors on the first hop and is served by the
 * second.
 */
const BACKUP_MODELS = {
  /** Cheapest first. Used for the small, high-volume calls. */
  cheap: [
    "accounts/fireworks/models/nemotron-lightning-3p5-30b-a3b",
    "accounts/fireworks/models/glm-5p3-flash",
  ],
  /**
   * The same two models, stronger one first.
   *
   * Used where the request was written for a "pro" model — admissions
   * analysis, LOR strategy — so the harder reasoning gets the better of the
   * two. It is still $0.15/$0.50, not $3.00/$15.00: the choice here is which
   * cheap model, never whether to be cheap.
   */
  capable: [
    "accounts/fireworks/models/glm-5p3-flash",
    "accounts/fireworks/models/nemotron-lightning-3p5-30b-a3b",
  ],
} as const;

/**
 * Reasoning models spend the completion budget before they answer.
 *
 * Several callers set max_tokens as low as 200, which is ample for the Gemini
 * models the request was written for and is entirely consumed by reasoning
 * tokens on the Fireworks side — the call returns 200 with an empty message
 * and finish_reason "length". Raising the floor on the backup path only keeps
 * the primary path byte-identical to what it is today.
 *
 * This costs nothing. max_tokens is a ceiling, not a reservation: you are
 * billed for tokens produced, and raising a limit the model does not reach
 * changes the bill by zero.
 */
const BACKUP_MIN_TOKENS = 1024;

/**
 * Thinking is billed as output, so turn it down.
 *
 * Measured on the same request: GLM 5.3 Flash emits 333 completion tokens of
 * which 160 are reasoning by default, and 166 with none at low effort — the
 * cost of the call halves and the forced tool call still comes back valid.
 * Nemotron does no reasoning either way, and any model that does not
 * recognise the field ignores it rather than erroring, which was checked.
 *
 * Only applied when the caller has not asked for something specific.
 */
const BACKUP_REASONING_EFFORT = "low";

/**
 * Which chain stands in for a given Lovable model id.
 *
 * By tier rather than exact id, so a gemini-3.2-flash appearing next month is
 * handled without editing this file. Both tiers resolve to the same two cheap
 * models in a different order — see {@link BACKUP_MODELS}.
 */
function backupChainFor(models: string[]): string[] {
  const first = (models[0] ?? "").toLowerCase();
  if (first.includes("pro")) return [...BACKUP_MODELS.capable];
  return [...BACKUP_MODELS.cheap];
}

/**
 * Swap image parts for a one-line note. The backup models read text only, and
 * a request that carries a camera still or an upload should still get an
 * answer on the backup rather than a 400 for a content type it can't parse.
 */
function textOnlyMessages(messages: unknown): unknown {
  if (!Array.isArray(messages)) return messages;
  return messages.map((m) => {
    const content = (m as { content?: unknown })?.content;
    if (!Array.isArray(content)) return m;
    const text = content
      .map((part) => {
        const p = part as { type?: string; text?: string };
        if (p?.type === "text") return p.text ?? "";
        if (p?.type === "image_url") return "[An image was attached here, but you cannot see it.]";
        return "";
      })
      .filter(Boolean)
      .join(" ");
    return { ...(m as Record<string, unknown>), content: text };
  });
}

/** The caller's body, adjusted for what the backup models cost and need. */
function backupPayload(body: Record<string, unknown>): Record<string, unknown> {
  const requested = typeof body.max_tokens === "number" ? body.max_tokens : 0;
  return {
    ...body,
    messages: textOnlyMessages(body.messages),
    max_tokens: Math.max(requested, BACKUP_MIN_TOKENS),
    reasoning_effort: body.reasoning_effort ?? BACKUP_REASONING_EFFORT,
  };
}

/**
 * Calls the gateway with `body.model` set to each entry in `models` in order,
 * stopping at the first one that returns a response `isAcceptable` accepts.
 *
 * 429/402 are account-level conditions — every model in the chain would hit
 * the same wall, so those return immediately instead of burning the rest of
 * the chain. Anything else (dead model id, 5xx, network failure, or a
 * response `isAcceptable` rejects) falls through to the next model.
 *
 * On 402 — and only 402, which is the gateway's way of saying the account is
 * out of credit — the request is replayed against the backup provider. A 429
 * is a rate limit that clears on its own in seconds and must not be answered
 * by spending money with a second vendor.
 */
export async function callAIGatewayWithFallback(
  apiKey: string,
  models: string[],
  body: Record<string, unknown>,
  isAcceptable: (data: any) => boolean = defaultIsAcceptable,
): Promise<GatewayOutcome> {
  let lastStatus = 0;
  let lastErr = "";

  for (const model of models) {
    let res: Response;
    try {
      res = await fetch(LOVABLE_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...body, model }),
      });
    } catch (e) {
      lastStatus = 0;
      lastErr = String(e);
      console.error(`AI gateway unreachable for ${model}:`, lastErr);
      continue;
    }

    if (res.status === 402) {
      const errText = await res.text().catch(() => "");
      const backup = await callBackupProvider(models, body, isAcceptable);
      return backup ?? { ok: false, status: 402, errText };
    }

    if (res.status === 429) {
      return { ok: false, status: res.status, errText: await res.text().catch(() => "") };
    }

    if (!res.ok) {
      lastStatus = res.status;
      lastErr = await res.text().catch(() => "");
      console.error(`AI gateway error for ${model}:`, lastStatus, lastErr);
      continue;
    }

    const data = await res.json();
    if (!isAcceptable(data)) {
      lastStatus = 200;
      lastErr = "unacceptable/empty completion";
      console.error(`Unacceptable completion from ${model}`);
      continue;
    }

    if (model !== models[0]) {
      console.log(`Served by fallback model ${model} (primary failed: ${lastStatus} ${lastErr})`);
    }
    return { ok: true, data, model, provider: "lovable" };
  }

  // Every model in the chain, on both providers, failed. That is a platform
  // outage from the user's side — the AI features simply stop working — and
  // until now it existed only as a console line inside a Deno process nobody
  // watches. File it so Admin -> Bugs shows it the first time it happens
  // rather than the first time a user complains.
  void reportServerBug({
    functionName: "ai-gateway",
    error: `All models failed (${lastStatus}): ${lastErr}`.slice(0, 1000),
    severity: lastStatus === 402 ? "critical" : "high",
    context: { models, last_status: lastStatus },
  });

  return { ok: false, status: lastStatus, errText: lastErr };
}

/**
 * The second provider.
 *
 * Returns null — not a failure — whenever the backup cannot or should not be
 * used, so the caller reports the original 402 rather than a confusing error
 * from a vendor the user has never heard of. There are three such cases:
 *
 *  - No FIREWORKS_API_KEY is configured. Then this whole path is inert and
 *    the gateway behaves exactly as it did before it existed, which is what
 *    makes the key genuinely optional.
 *  - The request asks for image output (`modalities`). Fireworks' chat
 *    completions endpoint does not return images, so there is nothing to
 *    stand in for; image generation is unavailable while credit is out.
 *  - Every model in the chain failed.
 */
async function callBackupProvider(
  models: string[],
  body: Record<string, unknown>,
  isAcceptable: (data: any) => boolean,
): Promise<GatewayOutcome | null> {
  const viaOpenRouter = await callOpenRouter(models, body, isAcceptable);
  if (viaOpenRouter) return viaOpenRouter;

  const key = Deno.env.get("FIREWORKS_API_KEY");
  if (!key) {
    console.error("Lovable credit exhausted (402) and no FIREWORKS_API_KEY is set.");
    return null;
  }

  if (Array.isArray((body as { modalities?: unknown }).modalities)) {
    console.error("Lovable credit exhausted (402); image generation has no backup provider.");
    return null;
  }

  const payload = backupPayload(body);

  for (const model of backupChainFor(models)) {
    let res: Response;
    try {
      res = await fetch(FIREWORKS_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ...payload, model }),
      });
    } catch (e) {
      console.error(`Backup provider unreachable for ${model}:`, String(e));
      continue;
    }

    if (!res.ok) {
      console.error(`Backup provider error for ${model}:`, res.status, await res.text().catch(() => ""));
      continue;
    }

    const data = await res.json().catch(() => null);
    if (!data || !isAcceptable(data)) {
      console.error(`Unacceptable completion from backup model ${model}`);
      continue;
    }

    console.warn(`Lovable credit exhausted — served by backup provider (${model}).`);
    return { ok: true, data, model, provider: "fireworks" };
  }

  console.error("Lovable credit exhausted (402) and every backup model failed.");
  return null;
}

/** OpenRouter, as a {@link GatewayOutcome}. Null when unavailable or all failed. */
async function callOpenRouter(
  models: string[],
  body: Record<string, unknown>,
  isAcceptable: (data: any) => boolean,
): Promise<GatewayOutcome | null> {
  const key = Deno.env.get("OPENROUTER_API_KEY");
  if (!key) return null;

  for (const model of openRouterChainFor(models)) {
    try {
      const res = await fetch(OPENROUTER_URL, {
        method: "POST",
        headers: openRouterHeaders(key),
        body: JSON.stringify({ ...body, model }),
      });
      if (!res.ok) {
        console.error(`OpenRouter error for ${model}:`, res.status, await res.text().catch(() => ""));
        continue;
      }
      const data = await res.json().catch(() => null);
      if (!data || !isAcceptable(data)) {
        console.error(`Unacceptable completion from OpenRouter model ${model}`);
        continue;
      }
      console.warn(`Lovable credit exhausted - served by OpenRouter (${model}).`);
      return { ok: true, data, model, provider: "openrouter" };
    } catch (e) {
      console.error(`OpenRouter unreachable for ${model}:`, String(e));
    }
  }
  return null;
}

function defaultIsAcceptable(data: any): boolean {
  const msg = data?.choices?.[0]?.message;
  const content = typeof msg?.content === "string" ? msg.content.trim() : "";
  const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
  return content.length > 0 || toolCalls.length > 0;
}

/**
 * A drop-in replacement for `fetch(<gateway>, init)`.
 *
 * Ten functions call the gateway directly rather than through
 * {@link callAIGatewayWithFallback}, each with its own retry, streaming and
 * parsing logic that there is no reason to disturb. This gives them the same
 * credit-exhaustion backup by changing one line at each call site: same
 * arguments, same `Response` out.
 *
 * The response body is never read here. voice-advisor streams its reply
 * straight to the browser, and consuming the body to inspect it would break
 * that — so the decision to fall back is made purely on the status code, and
 * whatever comes back is handed over untouched.
 */
export async function fetchAIGateway(init: RequestInit): Promise<Response> {
  const res = await fetch(LOVABLE_URL, init);
  if (res.status !== 402) return res;

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(String(init.body));
  } catch {
    console.error("Lovable credit exhausted (402); outgoing body was not JSON, cannot retry.");
    return res;
  }

  const orKey = Deno.env.get("OPENROUTER_API_KEY");
  if (orKey) {
    for (const model of openRouterChainFor([typeof body.model === "string" ? body.model : ""])) {
      try {
        const backup = await fetch(OPENROUTER_URL, {
          method: "POST",
          headers: openRouterHeaders(orKey),
          body: JSON.stringify({ ...body, model }),
          signal: init.signal ?? undefined,
        });
        if (!backup.ok) {
          console.error(`OpenRouter error for ${model}:`, backup.status);
          continue;
        }
        console.warn(`Lovable credit exhausted - served by OpenRouter (${model}).`);
        const headers = new Headers(backup.headers);
        headers.set("x-served-model", model);
        return new Response(backup.body, { status: backup.status, statusText: backup.statusText, headers });
      } catch (e) {
        if (init.signal?.aborted) throw e;
        console.error(`OpenRouter unreachable for ${model}:`, String(e));
      }
    }
  }

  const key = Deno.env.get("FIREWORKS_API_KEY");
  if (!key) {
    console.error("Lovable credit exhausted (402) and no working backup key is set.");
    return res;
  }

  if (Array.isArray(body.modalities)) {
    console.error("Lovable credit exhausted (402); image generation has no backup provider.");
    return res;
  }

  const payload = backupPayload(body);
  const chain = backupChainFor([typeof body.model === "string" ? body.model : ""]);

  for (const model of chain) {
    try {
      const backup = await fetch(FIREWORKS_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, model }),
        signal: init.signal ?? undefined,
      });
      if (!backup.ok) {
        console.error(`Backup provider error for ${model}:`, backup.status);
        continue;
      }
      console.warn(`Lovable credit exhausted — served by backup provider (${model}).`);
      // Say which model actually answered. The advisor shows the student the
      // model behind each reply, and without this it would name the model
      // that was asked for rather than the backup that wrote it.
      const headers = new Headers(backup.headers);
      headers.set("x-served-model", model);
      return new Response(backup.body, { status: backup.status, statusText: backup.statusText, headers });
    } catch (e) {
      console.error(`Backup provider unreachable for ${model}:`, String(e));
    }
  }

  console.error("Lovable credit exhausted (402) and every backup model failed.");
  return res;
}
