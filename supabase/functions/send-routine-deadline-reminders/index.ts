// Hourly cron: emails students about Routine deadlines that are approaching.
//
// Three things make this different from send-activity-reminders, which is the
// only prior art in this repo:
//
//   1. Dedup is a database constraint, not a hope. That function passes an
//      `idempotencyKey` string down to send-transactional-email, which forwards
//      it to the mail provider — nothing in Postgres enforces it, so a second
//      cron run creates a second message and relies on the provider to collapse
//      them. Here the sender first *claims* each (source, lead time, due date)
//      in `routine_deadline_notifications` with an ON CONFLICT DO NOTHING
//      upsert. The rows that come back are the ones this run actually won; if
//      two runs overlap, only one wins each row, and the loser mails nothing.
//      The claim is released again if the enqueue fails, so a transient error
//      does not silently eat a reminder.
//
//   2. It is timezone-correct. "Due tomorrow" is a statement about the
//      student's local calendar, so the windows are computed per user from
//      `user_preferences.timezone` via Intl — no date library, no UTC-shaped
//      approximation that mails Auckland a day early.
//
//   3. It runs hourly rather than daily, and gates on the student's local
//      morning. A daily UTC cron cannot deliver "the morning of" to everyone;
//      an hourly one that only acts between 07:00 and 10:00 local can, and the
//      dedup claim is what stops the other two hours in that window from
//      sending again.
//
// Everything downstream — suppression, unsubscribe tokens, retries, rate
// limits — is inherited by enqueueing through send-transactional-email, which
// checks `suppressed_emails` fail-closed before it queues anything. This is a
// transactional send by construction: it never touches admin-send-bulk-email,
// so it cannot become a marketing send.
import { createClient } from "npm:@supabase/supabase-js@2";
import { sendAppEmail } from "../_shared/send-app-email.ts";
import { requireServiceRole } from "../_shared/verify-service-role.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

/** PostgREST caps an unbounded select at 1000 rows. Page explicitly. */
const PAGE_SIZE = 500;

/** Lead times used when a student has no preference row of their own. */
const DEFAULT_LEAD_DAYS = [3, 1, 0];

/** The furthest-out lead time we will honour, and so how far to look ahead. */
const MAX_LEAD_DAYS = 30;

/**
 * The local hours during which a reminder may go out.
 *
 * Three hours wide rather than one so a cron run that is late, retried, or
 * skipped entirely still lands the mail that morning. The dedup claim means the
 * extra hours cost nothing: at most one of them sends.
 */
const SEND_HOUR_START = 7;
const SEND_HOUR_END = 10;

/** Event categories that represent a deadline a student would want warning of. */
const DEADLINE_EVENT_CATEGORIES = ["deadline", "exam", "application"];

type SourceTable = "routine_tasks" | "routine_reminders" | "routine_events";

interface Candidate {
  userId: string;
  sourceTable: SourceTable;
  sourceId: string;
  title: string;
  /** ISO instant of the deadline. */
  dueAt: string;
  kind: "task" | "reminder" | "event";
}

interface UserContext {
  email: string;
  name?: string;
  timezone: string;
  leadDays: number[];
  notify: boolean;
  /**
   * How this student has asked to be reminded. Previously this function was
   * email-only, so a student who lives in the app never saw a deadline in the
   * bell; `lor-reminders` had the mirror-image problem (bell only, no email).
   * The channel is now the student's choice, not the sender's accident.
   */
  channel: "email" | "in_app" | "both" | "off";
}

// ── Timezone helpers ─────────────────────────────────────────────────────
// Intl rather than a date library: Deno ships the full ICU database, so this is
// exact for every IANA zone including half-hour offsets and DST transitions,
// and it adds no dependency to an edge function that must cold-start fast.

function safeZone(tz: string | null | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    // A zone name that ICU rejects (a typo, or a zone retired since it was
    // stored) must not take the whole run down with it.
    return "UTC";
  }
}

/** The calendar date, as YYYY-MM-DD, that `instant` falls on in `tz`. */
function zonedDateKey(instant: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The hour of day (0–23) that `instant` falls in, in `tz`. */
function zonedHour(instant: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "2-digit",
    hour12: false,
  }).formatToParts(instant);
  return Number(parts.find((p) => p.type === "hour")?.value ?? "0");
}

/** `days` calendar days after the local date of `instant`, as YYYY-MM-DD. */
function addDaysToDateKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  // Constructed in UTC purely as calendar arithmetic — this value is never
  // rendered or compared as an instant, only re-serialised as YYYY-MM-DD.
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** How the deadline is written in the email, in the student's own zone. */
function formatWhen(instant: string, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(instant));
  } catch {
    return new Date(instant).toISOString();
  }
}

// ── Candidate collection ─────────────────────────────────────────────────

/** Pages one table fully rather than trusting PostgREST's implicit 1000 cap. */
async function pageAll<T>(
  run: (from: number, to: number) => Promise<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; ; page++) {
    const { data, error } = await run(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) break;
    out.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  if (!SUPABASE_URL || !SERVICE_ROLE) {
    console.error("send-routine-deadline-reminders: missing environment");
    return new Response(JSON.stringify({ error: "Server configuration error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Cron-only endpoint. Same guard as send-activity-reminders: a genuine
  // service-role credential, verified cryptographically — never an unsigned
  // JWT whose `role` claim anyone could forge.
  if (!(await requireServiceRole(req))) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

  const now = new Date();
  const horizon = new Date(now.getTime() + (MAX_LEAD_DAYS + 2) * 86_400_000);
  // A small look-back so an item due earlier today is still a valid "due today"
  // candidate when the cron fires at 07:00 local and the deadline was 06:00.
  const floor = new Date(now.getTime() - 2 * 86_400_000);
  const nowIso = floor.toISOString();
  const horizonIso = horizon.toISOString();

  let queued = 0;
  let claimed = 0;
  let released = 0;
  let failed = 0;

  try {
    // ── 1. Everything that could plausibly be due soon ──────────────────
    const candidates: Candidate[] = [];

    const tasks = await pageAll<{ id: string; user_id: string; title: string; due_at: string }>(
      (from, to) =>
        admin
          .from("routine_tasks")
          .select("id, user_id, title, due_at")
          .neq("status", "done")
          .not("due_at", "is", null)
          .gte("due_at", nowIso)
          .lte("due_at", horizonIso)
          .order("id", { ascending: true })
          .range(from, to) as never,
    );
    for (const t of tasks) {
      candidates.push({
        userId: t.user_id,
        sourceTable: "routine_tasks",
        sourceId: t.id,
        title: t.title,
        dueAt: t.due_at,
        kind: "task",
      });
    }

    const reminders = await pageAll<
      { id: string; user_id: string; title: string; remind_at: string }
    >((from, to) =>
      admin
        .from("routine_reminders")
        .select("id, user_id, title, remind_at")
        .eq("status", "pending")
        // `notify` is the per-reminder "actually tell me" switch the Reminders
        // page already exposes. A reminder with it off is a note, not a nudge.
        .eq("notify", true)
        .gte("remind_at", nowIso)
        .lte("remind_at", horizonIso)
        .order("id", { ascending: true })
        .range(from, to) as never,
    );
    for (const r of reminders) {
      candidates.push({
        userId: r.user_id,
        sourceTable: "routine_reminders",
        sourceId: r.id,
        title: r.title,
        dueAt: r.remind_at,
        kind: "reminder",
      });
    }

    const events = await pageAll<
      { id: string; user_id: string; title: string; starts_at: string }
    >((from, to) =>
      admin
        .from("routine_events")
        .select("id, user_id, title, starts_at")
        .in("category", DEADLINE_EVENT_CATEGORIES)
        .gte("starts_at", nowIso)
        .lte("starts_at", horizonIso)
        .order("id", { ascending: true })
        .range(from, to) as never,
    );
    for (const e of events) {
      candidates.push({
        userId: e.user_id,
        sourceTable: "routine_events",
        sourceId: e.id,
        title: e.title,
        dueAt: e.starts_at,
        kind: "event",
      });
    }

    if (candidates.length === 0) {
      return new Response(JSON.stringify({ ok: true, queued: 0, claimed: 0, candidates: 0 }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── 2. Who these belong to, and how they want to be told ────────────
    const userIds = [...new Set(candidates.map((c) => c.userId))];
    const contexts = new Map<string, UserContext>();

    for (let i = 0; i < userIds.length; i += 200) {
      const slice = userIds.slice(i, i + 200);

      const { data: profiles, error: profileErr } = await admin
        .from("profiles")
        .select("user_id, email, full_name")
        .in("user_id", slice);
      if (profileErr) throw new Error(profileErr.message);

      // `reminder_channel` arrives with 20260908120000_reminder_delivery_preferences.
      // Ask for it, and fall back to the pre-existing column set if this project
      // has not applied that migration yet — a deploy-order mismatch must not
      // stop every student's reminders.
      let prefs: Record<string, unknown>[] | null = null;
      const wide = await admin
        .from("user_preferences")
        .select("user_id, notify_deadlines, timezone, deadline_lead_days, reminder_channel")
        .in("user_id", slice);
      if (wide.error) {
        const narrow = await admin
          .from("user_preferences")
          .select("user_id, notify_deadlines, timezone, deadline_lead_days")
          .in("user_id", slice);
        // A missing preferences table column would be a deploy-order problem, not
        // a reason to skip every student — fall back to defaults and say so.
        if (narrow.error) console.error("preferences lookup failed, using defaults", narrow.error.message);
        prefs = (narrow.data ?? []) as Record<string, unknown>[];
      } else {
        prefs = (wide.data ?? []) as Record<string, unknown>[];
      }

      const prefByUser = new Map(
        (prefs ?? []).map((p: Record<string, unknown>) => [p.user_id as string, p]),
      );

      for (const p of profiles ?? []) {
        const email = (p as { email?: string }).email;
        if (!email) continue;
        const pref = prefByUser.get((p as { user_id: string }).user_id) ?? {};
        const leadRaw = (pref as { deadline_lead_days?: number[] }).deadline_lead_days;
        contexts.set((p as { user_id: string }).user_id, {
          email,
          name:
            ((p as { full_name?: string }).full_name || "").trim().split(/\s+/)[0] ||
            undefined,
          timezone: safeZone((pref as { timezone?: string }).timezone),
          leadDays:
            Array.isArray(leadRaw) && leadRaw.length > 0
              ? [...new Set(leadRaw.map(Number))].filter((n) => n >= 0 && n <= MAX_LEAD_DAYS)
              : DEFAULT_LEAD_DAYS,
          // Absent row means "never opened Settings", and the column default is
          // true — so absent is opted in, matching the rest of the product.
          notify: (pref as { notify_deadlines?: boolean }).notify_deadlines !== false,
          channel: ((): UserContext["channel"] => {
            const c = (pref as { reminder_channel?: string }).reminder_channel;
            return c === "email" || c === "in_app" || c === "off" ? c : "both";
          })(),
        });
      }
    }

    // ── 3. One email per student per lead time ──────────────────────────
    const byUser = new Map<string, Candidate[]>();
    for (const c of candidates) {
      const list = byUser.get(c.userId);
      if (list) list.push(c);
      else byUser.set(c.userId, [c]);
    }

    for (const [userId, items] of byUser) {
      const ctx = contexts.get(userId);
      if (!ctx || !ctx.notify) continue;
      // "off" is an explicit "stop reminding me" — distinct from notify_deadlines,
      // which is about this category rather than about every channel.
      if (ctx.channel === "off") continue;

      // Only in the student's own morning. Outside the window we do nothing at
      // all — no claim, no send — so the next run inside it still fires.
      const hour = zonedHour(now, ctx.timezone);
      if (hour < SEND_HOUR_START || hour >= SEND_HOUR_END) continue;

      const todayKey = zonedDateKey(now, ctx.timezone);

      for (const lead of ctx.leadDays) {
        const targetKey = addDaysToDateKey(todayKey, lead);
        const due = items.filter((i) => zonedDateKey(new Date(i.dueAt), ctx.timezone) === targetKey);
        if (due.length === 0) continue;

        // Claim first. `ignoreDuplicates` makes this ON CONFLICT DO NOTHING, so
        // `.select()` returns exactly the rows this run inserted — the ones no
        // previous run (or concurrent one) has already mailed. `due_at` is part
        // of the key, so a rescheduled deadline is legitimately a new claim
        // rather than being suppressed by the old one.
        const { data: won, error: claimErr } = await admin
          .from("routine_deadline_notifications")
          .upsert(
            due.map((i) => ({
              user_id: userId,
              source_table: i.sourceTable,
              source_id: i.sourceId,
              lead_days: lead,
              due_at: i.dueAt,
            })),
            { onConflict: "source_table,source_id,lead_days,due_at", ignoreDuplicates: true },
          )
          .select("id, source_id");

        if (claimErr) {
          failed++;
          console.error("deadline claim failed", { userId, lead, error: claimErr.message });
          continue;
        }
        if (!won?.length) continue; // everything here was already sent

        claimed += won.length;
        const wonIds = new Set(won.map((r: { source_id: string }) => r.source_id));
        const toSend = due.filter((i) => wonIds.has(i.sourceId));

        // Email and bell are both attempted, gated by the student's channel
        // preference. A delivery counts as successful if EITHER lands — an
        // in-app-only student is not a failed send, and a suppressed address
        // should not cost a student who also reads the bell their reminder.
        let deliveredAny = false;

        if (ctx.channel === "email" || ctx.channel === "both") {
          const sendResult = await sendAppEmail("deadline-reminder", ctx.email, {
            // Belt to the constraint's braces: if the provider also honours
            // this, a retry between the claim and the send still collapses.
            idempotencyKey: `routine-deadline:${userId}:${lead}:${todayKey}`,
            templateData: {
              name: ctx.name,
              leadDays: lead,
              items: toSend.map((i) => ({
                kind: i.kind,
                title: i.title,
                when: formatWhen(i.dueAt, ctx.timezone),
              })),
            },
          }).catch((e) => {
            console.error("deadline send threw", { userId, lead, error: String(e) });
            return null;
          });
          if (sendResult?.sent) deliveredAny = true;
          else if (sendResult) {
            console.error("deadline send skipped", { userId, lead, reason: sendResult.reason });
          }
        }

        if (ctx.channel === "in_app" || ctx.channel === "both") {
          // Same `notifications` row the bell already reads — deliberately not
          // a second notification stack.
          const phrase = lead <= 0 ? "today" : lead === 1 ? "tomorrow" : `in ${lead} days`;
          const { error: notifErr } = await admin.from("notifications").insert({
            user_id: userId,
            title: toSend.length === 1 ? `Due ${phrase}` : `${toSend.length} deadlines ${phrase}`,
            message:
              toSend.length === 1
                ? `${toSend[0].title} — ${formatWhen(toSend[0].dueAt, ctx.timezone)}`
                : toSend.map((i) => i.title).slice(0, 4).join(", ") +
                  (toSend.length > 4 ? ` and ${toSend.length - 4} more` : ""),
            sender_role: "system",
          });
          if (notifErr) {
            console.error("deadline notification insert failed", { userId, lead, error: notifErr.message });
          } else {
            deliveredAny = true;
          }
        }

        if (deliveredAny) {
          queued++;
        } else {
          failed++;
          // Release the claim so the next run can try again. Without this a
          // transient 500 from the mail pipeline would permanently suppress
          // this reminder — the failure mode the claim-first design would
          // otherwise introduce.
          const ids = won.map((r: { id: string }) => r.id);
          const { error: releaseErr } = await admin
            .from("routine_deadline_notifications")
            .delete()
            .in("id", ids);
          if (releaseErr) {
            console.error("deadline claim release failed", { userId, lead, error: releaseErr.message });
          } else {
            released += ids.length;
          }
        }
      }
    }
  } catch (e) {
    console.error("send-routine-deadline-reminders failed", String(e));
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ ok: true, queued, claimed, released, failed }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
