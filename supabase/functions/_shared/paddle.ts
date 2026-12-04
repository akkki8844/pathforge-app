// Paddle helpers.
//
// Everything here talks to Paddle through the Lovable connector gateway, which
// mirrors the Paddle REST API one-for-one. We deliberately do NOT depend on
// npm:@paddle/paddle-node-sdk: the import was unpinned (`npm:@paddle/paddle-node-sdk`
// with no version), so a major release upstream would silently change the
// webhook-verification and portal-session APIs on the next cold start. Both are
// on the money path, so they are implemented directly against the documented
// HTTP surface instead.

export type PaddleEnv = 'sandbox' | 'live';

const GATEWAY_BASE_URL = 'https://connector-gateway.lovable.dev/paddle';

// Paddle notification event types we care about. Values are the literal
// `event_type` strings Paddle puts on the wire.
export const EventName = {
  SubscriptionCreated: 'subscription.created',
  SubscriptionUpdated: 'subscription.updated',
  SubscriptionCanceled: 'subscription.canceled',
  TransactionCompleted: 'transaction.completed',
  TransactionPaymentFailed: 'transaction.payment_failed',
} as const;

export function isPaddleEnv(value: unknown): value is PaddleEnv {
  return value === 'sandbox' || value === 'live';
}

export function getConnectionApiKey(env: PaddleEnv): string {
  const key = env === 'sandbox'
    ? Deno.env.get('PADDLE_SANDBOX_API_KEY')
    : Deno.env.get('PADDLE_LIVE_API_KEY');
  if (!key) throw new Error(`Missing Paddle API key for environment "${env}"`);
  return key;
}

export async function gatewayFetch(env: PaddleEnv, path: string, init?: RequestInit): Promise<Response> {
  const connectionApiKey = getConnectionApiKey(env);
  const lovableApiKey = Deno.env.get('LOVABLE_API_KEY');
  if (!lovableApiKey) throw new Error('Missing LOVABLE_API_KEY');
  return fetch(`${GATEWAY_BASE_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Connection-Api-Key': connectionApiKey,
      'Lovable-API-Key': lovableApiKey,
      ...init?.headers,
    },
  });
}

/**
 * Creates a Paddle customer portal session and returns the overview URL.
 * Same request the SDK's `customerPortalSessions.create` issued.
 */
export async function createPortalSession(
  env: PaddleEnv,
  customerId: string,
  subscriptionIds: string[],
): Promise<string | null> {
  const res = await gatewayFetch(env, `/customers/${encodeURIComponent(customerId)}/portal-sessions`, {
    method: 'POST',
    body: JSON.stringify({ subscription_ids: subscriptionIds.filter(Boolean) }),
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`Paddle portal session failed [${res.status}]: ${detail.slice(0, 300)}`);
  }
  const json = await res.json();
  return json?.data?.urls?.general?.overview ?? null;
}

export function getWebhookSecret(env: PaddleEnv): string {
  const secret = env === 'sandbox'
    ? Deno.env.get('PAYMENTS_SANDBOX_WEBHOOK_SECRET')
    : Deno.env.get('PAYMENTS_LIVE_WEBHOOK_SECRET');
  if (!secret) throw new Error(`Missing Paddle webhook secret for environment "${env}"`);
  return secret;
}

// Timing-safe comparison of two hex digests of equal expected length.
function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// `paddle-signature: ts=<unix seconds>;h1=<hex hmac>`
function parseSignatureHeader(header: string): { ts: string; h1: string } | null {
  let ts = '';
  let h1 = '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === 'ts') ts = value;
    else if (key === 'h1') h1 = value.toLowerCase();
  }
  return ts && h1 ? { ts, h1 } : null;
}

export interface PaddleEvent {
  eventId: string | null;
  eventType: string;
  occurredAt: string | null;
  /** Raw Paddle payload — snake_case, exactly as sent. */
  data: Record<string, unknown>;
}

/**
 * Verifies the Paddle HMAC signature and returns the parsed event.
 *
 * The signed payload is `${ts}:${rawBody}` — the body must be the exact bytes
 * Paddle sent, never a re-serialized JSON object, or the digest will not match.
 * Comparison is constant-time.
 *
 * Timestamp freshness is intentionally NOT enforced: Paddle retries a failed
 * delivery for up to three days and the dashboard can replay a notification,
 * both of which carry the original `ts`. Replay protection belongs to the
 * handler's idempotency check, not to signature verification.
 *
 * Throws on any failure — callers must treat a throw as "reject the request".
 */
export async function verifyWebhook(req: Request, env: PaddleEnv): Promise<PaddleEvent> {
  const signatureHeader = req.headers.get('paddle-signature');
  const body = await req.text();

  if (!signatureHeader || !body) {
    throw new Error('Missing signature or body');
  }

  const parsed = parseSignatureHeader(signatureHeader);
  if (!parsed) throw new Error('Malformed paddle-signature header');

  const secret = getWebhookSecret(env);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${parsed.ts}:${body}`),
  );

  if (!timingSafeEqualHex(toHex(digest), parsed.h1)) {
    throw new Error('Invalid Paddle signature');
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(body);
  } catch {
    throw new Error('Webhook body is not valid JSON');
  }

  const eventType = payload?.event_type;
  if (typeof eventType !== 'string') {
    throw new Error('Webhook payload has no event_type');
  }

  return {
    eventId: typeof payload.event_id === 'string' ? payload.event_id : null,
    eventType,
    occurredAt: typeof payload.occurred_at === 'string' ? payload.occurred_at : null,
    data: (payload.data ?? {}) as Record<string, unknown>,
  };
}
