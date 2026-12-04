import { createClient } from 'npm:@supabase/supabase-js@2';
import { verifyWebhook, EventName, isPaddleEnv, gatewayFetch, type PaddleEnv } from '../_shared/paddle.ts';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

/**
 * Fold a Paddle price/product external id onto a plan tier.
 *
 * This is the single most load-bearing line in the file. Whatever it returns is
 * written into `user_credits.plan`, and EVERY entitlement decision in the
 * product -- credit metering, advisor token pool, which advisor models are
 * unlocked, what the billing page says -- is a lookup on that string.
 *
 * It used to be a hand-maintained map from product id to a credit count
 * (`pro_100` … `pro_7000`), which the catalogue moved past: the tiers sold
 * today are `pro_monthly`, `pro_annual`, `max_monthly`, `max_annual`, none of
 * which were keys. A miss set `credits = 0`, and the handler then returned
 * before ever writing an entitlement -- so a subscriber's `subscriptions` row
 * was created, they were charged, and their plan stayed `free`. That is the
 * "people with plans can't use their credits or tokens" report.
 *
 * Splitting on the first underscore means a new billing cycle (`pro_quarterly`)
 * or a re-cut catalogue resolves correctly the day it is created instead of
 * silently selling a free account. Mirrors `normalize_plan()` in SQL and
 * `planTierFromString` in src/lib/plans.ts; all three must agree.
 */
function normalizePlan(raw: string | null | undefined): "free" | "pro" | "max" | "enterprise" {
  const base = String(raw ?? "").trim().toLowerCase().split("_")[0];
  switch (base) {
    case "pro":
    // Historical names for Pro, still present on older price ids.
    case "starter":
    case "growth":
    case "power":
      return "pro";
    case "max":
      return "max";
    case "enterprise":
      return "enterprise";
    default:
      return "free";
  }
}

/**
 * Bonus wallet seeded on a new billing period.
 *
 * Paid plans are unmetered, so this is not a limit — it is what the account
 * falls back on if the subscription later lapses and it reverts to free. The
 * figures are the tiers' nominal monthly allotments.
 */
const PLAN_BONUS_CREDITS: Record<string, number> = {
  pro: 250,
  max: 750,
  enterprise: 750,
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const url = new URL(req.url);
  const rawEnv = url.searchParams.get('env') || 'sandbox';
  if (!isPaddleEnv(rawEnv)) {
    return new Response('Unknown environment', { status: 400 });
  }
  const env: PaddleEnv = rawEnv;

  try {
    // Signature is verified against the raw request body BEFORE anything is
    // read from the payload or written to the database. A throw here means the
    // request never touches the DB.
    const event = await verifyWebhook(req, env);
    console.log('Event:', event.eventType, 'env:', env, 'id:', event.eventId);

    switch (event.eventType) {
      case EventName.SubscriptionCreated:
      case EventName.SubscriptionUpdated:
        await handleSubscriptionUpsert(event.data, env);
        break;
      case EventName.SubscriptionCanceled:
        await handleSubscriptionCanceled(event.data, env);
        break;
      case EventName.TransactionCompleted:
        console.log('Transaction completed:', event.data.id);
        break;
      case EventName.TransactionPaymentFailed:
        console.log('Payment failed:', event.data.id);
        break;
      default:
        console.log('Unhandled event:', event.eventType);
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (e) {
    console.error('Webhook error:', e instanceof Error ? e.message : e);
    return new Response('Webhook error', { status: 400 });
  }
});

function sameInstant(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return a === b || (!a && !b);
  const ta = new Date(a).getTime();
  const tb = new Date(b).getTime();
  if (Number.isNaN(ta) || Number.isNaN(tb)) return a === b;
  return ta === tb;
}

async function handleSubscriptionUpsert(data: any, env: PaddleEnv) {
  const id = data?.id;
  const customerId = data?.customer_id;
  const status = data?.status;
  const items = Array.isArray(data?.items) ? data.items : [];
  const billingPeriod = data?.current_billing_period ?? null;
  const userId = data?.custom_data?.userId;

  if (!userId) {
    console.error('No userId in custom_data');
    return;
  }
  if (!id || !customerId || items.length === 0) {
    console.error('Subscription payload missing id/customer_id/items');
    return;
  }

  const item = items[0];
  const priceId = item?.price?.import_meta?.external_id || item?.price?.id;
  const productId = item?.product?.import_meta?.external_id || item?.price?.product_id;
  if (!priceId || !productId) {
    console.error('Subscription payload missing price/product identifiers');
    return;
  }

  const periodStart = billingPeriod?.starts_at ?? null;
  const periodEnd = billingPeriod?.ends_at ?? null;

  // Read the current row first: it is what makes this handler idempotent.
  // Paddle retries a failed delivery for up to three days and the dashboard can
  // replay a notification, so the same event may arrive many times. The upsert
  // below is naturally idempotent, but apply_subscription_credits RESETS the
  // bonus pool to the full plan allotment — replaying it would silently refill
  // credits the user had already spent.
  const { data: existing } = await supabase
    .from('subscriptions')
    .select('paddle_subscription_id, paddle_customer_id, product_id, current_period_start, status')
    .eq('user_id', userId)
    .eq('environment', env)
    .maybeSingle();

  // custom_data.userId is supplied by the buyer's browser at checkout, so it
  // must be tied to the paying Paddle customer before we touch that account.
  if (!(await customerBelongsToUser(env, customerId, userId))) {
    console.error('Subscription customer does not match target account; ignoring event', id);
    return;
  }

  const { error: upsertErr } = await supabase.from('subscriptions').upsert({
    user_id: userId,
    paddle_subscription_id: id,
    paddle_customer_id: customerId,
    product_id: productId,
    price_id: priceId,
    status,
    current_period_start: periodStart,
    current_period_end: periodEnd,
    cancel_at_period_end: data?.scheduled_change?.action === 'cancel',
    environment: env,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,environment' });

  if (upsertErr) {
    // Surface as a 400 so Paddle retries rather than silently dropping the row.
    throw new Error(`subscriptions upsert failed: ${upsertErr.message}`);
  }

  if (status !== 'active' && status !== 'trialing') return;

  // The price id is the one we choose ourselves at checkout
  // (`${tier}_${monthly|annual}` in usePaddleCheckout), so it is the reliable
  // signal; the product id is whatever the Paddle catalogue was set up with and
  // is only a fallback.
  const tier = normalizePlan(priceId) !== 'free' ? normalizePlan(priceId) : normalizePlan(productId);
  if (tier === 'free') {
    // Loud, because this is a paid subscription we cannot map to a plan — the
    // customer is being charged and would get nothing.
    console.error('Unrecognised plan for subscription', id, 'price:', priceId, 'product:', productId);
    return;
  }
  const credits = PLAN_BONUS_CREDITS[tier] ?? 0;

  // Grant only on something that genuinely changes the entitlement: a first
  // subscription, a different Paddle subscription, a plan change, or a new
  // billing period. A duplicate delivery of an already-applied event matches
  // on all four and is skipped.
  const isNewEntitlement =
    !existing ||
    existing.paddle_subscription_id !== id ||
    existing.product_id !== productId ||
    !sameInstant(existing.current_period_start as string | null, periodStart);

  if (!isNewEntitlement) {
    console.log('Duplicate/no-op subscription event — credits unchanged for', userId);
    return;
  }

  // `period_end` is what stops revert_user_if_expired() from demoting the
  // account back to free the moment it looks for an entitlement expiry and
  // finds NULL. The RPC adds its own one-day cushion on top.
  const { error } = await supabase.rpc('apply_subscription_credits', {
    target_user_id: userId,
    plan_name: tier,
    credits_to_grant: credits,
    period_end: periodEnd,
  });
  if (error) console.error('apply_subscription_credits error:', error);
}

async function handleSubscriptionCanceled(data: any, env: PaddleEnv) {
  if (!data?.id) {
    console.error('Cancellation payload missing subscription id');
    return;
  }
  // Mark canceled but DO NOT revoke credits — user keeps access until current_period_end
  await supabase.from('subscriptions')
    .update({
      status: 'canceled',
      cancel_at_period_end: true,
      updated_at: new Date().toISOString(),
    })
    .eq('paddle_subscription_id', data.id)
    .eq('environment', env);

  // Note: a scheduled job (or next webhook on period end) should call revert_to_free_plan.
  // Paddle fires subscription.updated with status='canceled' when grace period ends — handled there.
}


// The Paddle customer must be the same person as the target account: either the
// account's existing subscription already uses this customer, or the customer's
// email (pre-filled from the signed-in user at checkout) equals the account email.
async function customerBelongsToUser(env: PaddleEnv, customerId: string, userId: string): Promise<boolean> {
  const { data: prior } = await supabase
    .from('subscriptions')
    .select('paddle_customer_id')
    .eq('user_id', userId)
    .eq('environment', env)
    .maybeSingle();
  if (prior?.paddle_customer_id) return prior.paddle_customer_id === customerId;

  const { data: userRes, error: userErr } = await supabase.auth.admin.getUserById(userId);
  const accountEmail = userRes?.user?.email?.trim().toLowerCase();
  if (userErr || !accountEmail) return false;

  const res = await gatewayFetch(env, `/customers/${encodeURIComponent(customerId)}`);
  if (!res.ok) throw new Error(`Paddle customer lookup failed: ${res.status}`);
  const body = await res.json();
  const customerEmail = String(body?.data?.email ?? '').trim().toLowerCase();
  return customerEmail !== '' && customerEmail === accountEmail;
}
