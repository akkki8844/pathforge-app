// Hourly cron: reminds a student about the planner activities they have
// scheduled for tomorrow — by email, in the notification bell, or both,
// according to that student's own preference.
//
// WHAT CHANGED AND WHY
// The original version of this function had three defects that only show up
// once you have users outside one timezone:
//
//   1. "Tomorrow" was server-local. Edge functions run in UTC, so a student in
//      Auckland (UTC+13) was told about "tomorrow" while it was still the day
//      before yesterday for them, and a student in Los Angeles got the mail for
//      a day that had already started. Every date decision is now made in the
//      student's own zone via Intl, the same way send-routine-deadline-reminders
//      already did it.
//
//   2. It honoured no preference whatsoever. There was no opt-out: every user
//      with a weekly plan got mail. There is now a `notify_activities` switch
//      and a channel preference, both enforced in _shared/reminder-delivery.ts
//      rather than here, so no sender can quietly ignore them.
//
//   3. Dedup was a string handed to the mail provider and hoped about. Nothing
//      in Postgres enforced it, so two overlapping cron runs produced two
//      messages. The delivery helper now claims the occurrence in
//      `reminder_deliveries` before sending, and releases the claim if delivery
//      genuinely failed.
//
// Running hourly rather than daily is what makes (1) fixable: a single daily
// UTC run cannot land in the local morning for every zone, an hourly run that
// only acts between 07:00 and 10:00 local can, and the claim is what stops the
// other two hours in that window from sending again.
import {
  addDaysToDateKey,
  deliverReminder,
  loadRecipients,
  serviceClient,
  zonedDateKey,
  zonedHour,
} from "../_shared/reminder-delivery.ts";
import { requireServiceRole } from "../_shared/verify-service-role.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// PostgREST caps an unbounded select at 1000 rows, which would silently skip
// every plan past the first page once the user base grows. Page explicitly.
const PAGE_SIZE = 500;

/** Only mail inside the student's own morning. See the header note. */
const SEND_HOUR_START = 7;
const SEND_HOUR_END = 10;

interface PlannerActivity {
  id: string;
  name: string;
  category: string;
  dayOfWeek: number;
  plannedHours: number;
  completed: boolean;
  notes?: string;
}

/** Day of week (0=Sunday) for a YYYY-MM-DD key. Pure calendar arithmetic. */
function dowOfDateKey(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The Sunday that starts the week containing a YYYY-MM-DD key. */
function weekStartOfDateKey(key: string): string {
  return addDaysToDateKey(key, -dowOfDateKey(key));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
  const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!SUPABASE_URL || !SERVICE_ROLE) {
    console.error("send-activity-reminders: missing environment");
    return new Response(JSON.stringify({ error: "Server configuration error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Cron-only endpoint: require a genuine service-role credential. The token
  // must either match the real service-role secret or pass cryptographic
  // signature verification — unsigned JWT claims are never trusted.
  if (!(await requireServiceRole(req))) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const admin = serviceClient();
  const now = new Date();

  // Which week_start rows could possibly be relevant. A plan is filed under the
  // Sunday of its own week; because zones span roughly ±14 hours around UTC,
  // the set of local "tomorrows" in flight at any instant spans at most three
  // calendar days, and therefore at most two distinct week starts. Collect from
  // all three days rather than reasoning about which two.
  const weekStarts = new Set<string>();
  for (const offset of [-1, 0, 1, 2]) {
    const probe = new Date(now.getTime() + offset * 86_400_000);
    weekStarts.add(weekStartOfDateKey(probe.toISOString().slice(0, 10)));
  }

  let delivered = 0;
  let skipped = 0;
  let failed = 0;
  let considered = 0;

  try {
    // ── 1. Every plan that could contain a "tomorrow" for somebody ────────
    const plans: { user_id: string; week_start: string; activities: unknown }[] = [];
    for (let page = 0; ; page++) {
      const { data, error } = await admin
        .from("weekly_plans")
        .select("user_id, week_start, activities")
        .in("week_start", [...weekStarts])
        .order("user_id", { ascending: true })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (error) throw new Error(error.message);
      if (!data?.length) break;
      plans.push(...(data as typeof plans));
      if (data.length < PAGE_SIZE) break;
    }

    if (plans.length === 0) {
      return new Response(JSON.stringify({ ok: true, delivered: 0, considered: 0 }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // ── 2. Who they belong to, and how each wants to hear about it ────────
    const userIds = [...new Set(plans.map((p) => p.user_id))];
    const recipients = await loadRecipients(admin, userIds, "activity");

    // Index plans by (user, week_start) so the per-user lookup below is O(1)
    // once we know which week that student's local tomorrow falls in.
    const planIndex = new Map<string, PlannerActivity[]>();
    for (const p of plans) {
      const list = Array.isArray(p.activities) ? (p.activities as PlannerActivity[]) : [];
      planIndex.set(`${p.user_id}|${p.week_start}`, list);
    }

    // ── 3. One reminder per student per local day ─────────────────────────
    for (const userId of userIds) {
      const recipient = recipients.get(userId);
      if (!recipient) continue;

      // Outside the local morning we do nothing at all — no claim, no send —
      // so a later run inside the window still fires.
      const hour = zonedHour(now, recipient.timezone);
      if (hour < SEND_HOUR_START || hour >= SEND_HOUR_END) continue;

      const todayKey = zonedDateKey(now, recipient.timezone);
      const tomorrowKey = addDaysToDateKey(todayKey, 1);
      const activities = planIndex.get(`${userId}|${weekStartOfDateKey(tomorrowKey)}`);
      if (!activities?.length) continue;

      const tomorrowDow = dowOfDateKey(tomorrowKey);
      const due = activities.filter((a) => a.dayOfWeek === tomorrowDow && !a.completed);
      if (due.length === 0) continue;

      considered++;

      const totalHours = due.reduce((sum, a) => sum + (Number(a.plannedHours) || 0), 0);
      const summary =
        due.length === 1
          ? `${due[0].name} is on your plan for tomorrow.`
          : `${due.length} activities are on your plan for tomorrow` +
            (totalHours > 0 ? ` (${totalHours}h planned).` : ".");

      const result = await deliverReminder({
        admin,
        recipient,
        type: "activity",
        // One nudge per student per local day, whatever the cron does.
        dedupKey: `activity:${tomorrowKey}`,
        template: "activity-reminder",
        templateData: {
          name: recipient.name,
          activities: due.map((a) => ({ name: a.name, plannedHours: a.plannedHours })),
        },
        inApp: {
          title: due.length === 1 ? "Planned for tomorrow" : `${due.length} activities tomorrow`,
          message: summary,
        },
      });

      if (result.delivered) delivered++;
      else if (result.reason) skipped++;
      else failed++;
    }
  } catch (e) {
    console.error("send-activity-reminders failed", String(e));
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ ok: true, considered, delivered, skipped, failed }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
