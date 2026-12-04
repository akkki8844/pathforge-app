/**
 * One place that records what an AI call actually cost.
 *
 * WHAT WAS WRONG
 *
 * `ai_usage_logs` has carried `tokens_used`, `estimated_cost` and
 * `request_metadata` since it was created. A probe of the live table found
 * 68 rows: every one had `estimated_cost` of 0 and an empty
 * `request_metadata`. Nothing has ever written either column.
 *
 * Worse, only 4 of the 27 edge functions that call the AI gateway logged
 * anything at all, each with its own hand-rolled insert. So the usage page was
 * not under-reporting slightly — it was showing a small and arbitrary subset of
 * what a student had actually spent, which is why it looked like it was missing
 * data. It was.
 *
 * Central logging inside `fetchAIGateway` is not possible: it returns the raw
 * Response and deliberately never reads the body, because voice-advisor streams
 * its reply straight to the browser and consuming the body would break that. So
 * this is a helper the callers invoke once they have parsed their own response,
 * which is a step they all already perform.
 *
 * NEVER THROWS. A failed usage log must not fail the student's actual request —
 * they asked for an essay review, not for bookkeeping.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Price per million tokens, in USD, as (input, output).
 *
 * These are list prices for the models this codebase actually names, kept in
 * one place so a price change is a single edit rather than a hunt. The number
 * this produces is explicitly an ESTIMATE and is labelled as one in the UI:
 * the gateway bills in its own credits, prompt caching changes the real figure,
 * and a backup provider serving a 402 fallback has different rates entirely.
 * Showing it as a precise bill would be a lie; showing nothing, which is what
 * happened before, tells a student even less.
 */
const PRICE_PER_MTOK: Record<string, { in: number; out: number }> = {
  "google/gemini-2.5-pro": { in: 1.25, out: 10.0 },
  "google/gemini-2.5-flash": { in: 0.3, out: 2.5 },
  "google/gemini-2.5-flash-lite": { in: 0.1, out: 0.4 },
  "openai/gpt-5": { in: 1.25, out: 10.0 },
  "openai/gpt-5-mini": { in: 0.25, out: 2.0 },
  "openai/gpt-5-nano": { in: 0.05, out: 0.4 },
};

/** Anything unrecognised bills at the cheap-flash rate rather than at zero. */
const FALLBACK_PRICE = { in: 0.3, out: 2.5 };

export interface AiUsageShape {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export function estimateCostUsd(model: string, usage: AiUsageShape | undefined): number {
  if (!usage) return 0;
  const price = PRICE_PER_MTOK[model] ?? FALLBACK_PRICE;

  // Some providers return only total_tokens. Splitting it 50/50 would be
  // inventing precision, so attribute the whole total at the output rate — the
  // conservative direction, because under-reporting a cost is the failure that
  // surprises someone later.
  if (usage.prompt_tokens == null && usage.completion_tokens == null) {
    return ((usage.total_tokens ?? 0) / 1_000_000) * price.out;
  }

  const inCost = ((usage.prompt_tokens ?? 0) / 1_000_000) * price.in;
  const outCost = ((usage.completion_tokens ?? 0) / 1_000_000) * price.out;
  return inCost + outCost;
}

export interface LogAiUsageArgs {
  userId: string | null | undefined;
  /** Snake-case feature key. Becomes the label on the usage page. */
  featureType: string;
  /** The model actually used, so cost and attribution are both right. */
  model?: string;
  /** The provider's `usage` block, passed through untouched. */
  usage?: AiUsageShape;
  /** Anything else worth attributing this call to. Never put user content here. */
  metadata?: Record<string, unknown>;
}

/**
 * Record one AI call.
 *
 * Service-role only by design: `ai_usage_logs` has had client inserts revoked
 * since migration 20260521084859, so a student cannot forge or erase their own
 * usage.
 */
export async function logAiUsage(args: LogAiUsageArgs): Promise<void> {
  const { userId, featureType, model, usage, metadata } = args;
  if (!userId) return;

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return;

    const admin = createClient(url, serviceKey);
    const cost = estimateCostUsd(model ?? "", usage);

    await admin.from("ai_usage_logs").insert({
      user_id: userId,
      feature_type: featureType,
      // A call with no reported usage still counts as one request, so the
      // request tally on the usage page stays honest even when the provider
      // returns no usage block.
      tokens_used: usage?.total_tokens ??
        (usage?.prompt_tokens ?? 0) + (usage?.completion_tokens ?? 0),
      estimated_cost: Number(cost.toFixed(6)),
      request_metadata: {
        ...(metadata ?? {}),
        ...(model ? { model } : {}),
        ...(usage?.prompt_tokens != null ? { prompt_tokens: usage.prompt_tokens } : {}),
        ...(usage?.completion_tokens != null ? { completion_tokens: usage.completion_tokens } : {}),
      },
    });
  } catch (e) {
    // Bookkeeping must never break the request the student actually made.
    console.error(`logAiUsage(${featureType}) failed:`, String(e));
  }
}
