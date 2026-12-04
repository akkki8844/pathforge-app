import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { ContributionDay } from "@/components/ui/contribution-skyline";

/**
 * A year of this student's advisor messages, one entry per day they used it.
 *
 * Read from `get_advisor_activity`, which sums the `advisor_activity` ledger:
 * one count per advisor exchange, written by a trigger when the exchange is
 * saved and kept even if the chat is later deleted. The ledger is stored in
 * 15-minute UTC buckets and grouped here by the browser's own timezone, so a
 * message sent at 00:30 in Mumbai lands on that day, not the one before.
 */
export function useAdvisorActivity() {
  const { user } = useAuth();
  const [days, setDays] = useState<ContributionDay[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    let tz = "UTC";
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      /* Very old browsers: UTC days are still the right shape. */
    }
    // The RPC is newer than the generated types, so it is called untyped and
    // the rows are checked rather than trusted.
    const client = supabase as unknown as {
      rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
    };
    const { data, error: err } = await client.rpc("get_advisor_activity", { _tz: tz });
    if (err || !Array.isArray(data)) {
      setError(true);
      setDays((prev) => prev ?? []);
      return;
    }
    setError(false);
    setDays(
      data
        .map((r) => r as { day?: unknown; messages?: unknown })
        .filter((r) => typeof r.day === "string" && Number(r.messages) > 0)
        .map((r) => ({ date: r.day as string, count: Number(r.messages) })),
    );
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  return { days, error, reload: load };
}
