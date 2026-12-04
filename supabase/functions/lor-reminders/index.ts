// LOR deadline reminders — scans recommenders with upcoming due_date,
// inserts a notification row, and advances reminder_stage so we never
// double-fire the same nudge. Designed to be cron'd daily.
//
// Stages: t14 (14d out), t7 (7d), t3 (3d), t1 (1d), overdue.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { requireServiceRole } from "../_shared/verify-service-role.ts";
import { loadRecipients } from "../_shared/reminder-delivery.ts";
import { sendAppEmail } from "../_shared/send-app-email.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};


const PAGE_SIZE = 500;

const STAGE_ORDER = ["t14", "t7", "t3", "t1", "overdue"] as const;
type Stage = typeof STAGE_ORDER[number];

function pickStage(daysUntil: number): Stage | null {
  if (daysUntil < 0) return "overdue";
  if (daysUntil <= 1) return "t1";
  if (daysUntil <= 3) return "t3";
  if (daysUntil <= 7) return "t7";
  if (daysUntil <= 14) return "t14";
  return null;
}

function stageIndex(s: string | null): number {
  if (!s) return -1;
  return STAGE_ORDER.indexOf(s as Stage);
}

function copy(stage: Stage, name: string, days: number) {
  switch (stage) {
    case "t14":
      return { title: "Recommender deadline in 2 weeks", message: `${name}'s letter is due in ${days} days. Now's a good moment to nudge gently if you haven't.` };
    case "t7":
      return { title: "Recommender deadline in a week", message: `${name}'s letter is due in ${days} days. Send a friendly check-in if it's still pending.` };
    case "t3":
      return { title: "Recommender deadline in 3 days", message: `${name}'s letter is due in ${days} days. Time to follow up directly.` };
    case "t1":
      return { title: "Recommender deadline tomorrow", message: `${name}'s letter is due tomorrow. Reach out today to confirm.` };
    case "overdue":
      return { title: "Recommender deadline passed", message: `${name}'s letter is overdue. Reach out today.` };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Cron-only endpoint: require a genuine service-role credential. The token
    // must either match the real service-role secret or pass cryptographic
    // signature verification — unsigned JWT claims are never trusted.
    if (!(await requireServiceRole(req))) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    let fired = 0;

    // PostgREST caps an unbounded select at 1000 rows, which would silently
    // drop every recommender past the first page. Page explicitly.
    for (let page = 0; ; page++) {
      const { data: rows, error } = await admin
        .from("recommenders")
        .select("id,user_id,name,due_date,status,reminder_stage,submitted_at")
        .not("due_date", "is", null)
        .is("submitted_at", null)
        .neq("status", "submitted")
        .order("id", { ascending: true })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (error) throw error;
      if (!rows?.length) break;

      // Who these belong to, and how each has asked to be reminded. This
      // function used to write a bell row and nothing else, so a student who
      // lives in their inbox never heard about a recommender deadline at all.
      // One lookup per page rather than per recommender.
      const recipients = await loadRecipients(
        admin,
        [...new Set(rows.map((r) => r.user_id as string))],
        "lor",
      );

      for (const r of rows) {
        const due = new Date(r.due_date as string);
        due.setUTCHours(0, 0, 0, 0);
        const days = Math.round((due.getTime() - today.getTime()) / 86400000);
        const stage = pickStage(days);
        if (!stage) continue;

        const prevStage = (r.reminder_stage as string | null) ?? null;
        if (stageIndex(stage) <= stageIndex(prevStage)) continue;

        // Claim the stage BEFORE writing the notification. The update is
        // conditional on the stage we read, so a concurrent or repeated cron
        // run claims nothing and cannot fire the same nudge twice.
        let claimQuery = admin
          .from("recommenders")
          .update({ reminder_stage: stage, last_reminder_at: new Date().toISOString() })
          .eq("id", r.id);
        claimQuery = prevStage === null
          ? claimQuery.is("reminder_stage", null)
          : claimQuery.eq("reminder_stage", prevStage);

        const { data: claimed, error: claimError } = await claimQuery
          .select("id")
          .maybeSingle();

        if (claimError) {
          console.error("lor-reminders claim failed", { id: r.id, error: claimError });
          continue;
        }
        if (!claimed) continue; // another run already advanced this recommender

        const { title, message } = copy(stage, r.name, Math.max(0, days));
        const recipient = recipients.get(r.user_id as string);
        // Absent recipient means no profile row; absent preference means
        // defaults, which are "remind me, on both channels".
        const channel = recipient?.channel ?? "both";
        const typeEnabled = recipient?.enabled ?? true;

        if (!typeEnabled || channel === "off") {
          // The student has switched these off. The stage claim above stands so
          // we do not re-evaluate this stage every hour; that is the intended
          // behaviour, not a lost nudge.
          continue;
        }

        // A delivery counts if EITHER channel lands, so an email-only student
        // is not held hostage to a bell insert and vice versa.
        let deliveredAny = false;

        if (channel === "in_app" || channel === "both") {
          const { error: notifyError } = await admin.from("notifications").insert({
            user_id: r.user_id,
            title,
            message,
            sender_role: "system",
          });
          if (notifyError) {
            console.error("lor-reminders notification insert failed", { id: r.id, error: notifyError });
          } else {
            deliveredAny = true;
          }
        }

        if ((channel === "email" || channel === "both") && recipient?.email) {
          // Reuses the existing deadline-reminder template rather than adding a
          // near-identical one: a recommender due date IS a deadline, and the
          // template renders `kind` through a label map that now knows this one.
          const sent = await sendAppEmail("deadline-reminder", recipient.email, {
            idempotencyKey: `lor:${r.user_id}:${r.id}:${stage}`,
            templateData: {
              name: recipient.name,
              leadDays: Math.max(0, days),
              items: [{
                kind: "recommendation",
                title: `${r.name} — letter of recommendation`,
                when: new Date(r.due_date as string).toISOString().slice(0, 10),
              }],
            },
          }).catch((e) => {
            console.error("lor-reminders email threw", { id: r.id, error: String(e) });
            return null;
          });
          if (sent?.sent) deliveredAny = true;
        }

        if (!deliveredAny) {
          // Release the claim so the next run retries instead of losing the nudge.
          await admin
            .from("recommenders")
            .update({ reminder_stage: prevStage })
            .eq("id", r.id)
            .eq("reminder_stage", stage);
          continue;
        }

        fired++;
      }

      if (rows.length < PAGE_SIZE) break;
    }

    return new Response(JSON.stringify({ ok: true, fired }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("lor-reminders error", e);
    return new Response(JSON.stringify({ error: String(e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
