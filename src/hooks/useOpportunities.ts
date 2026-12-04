import { useQuery, useQueryClient } from "@tanstack/react-query";
import { counsellorDb, type OpportunityAssignmentRow } from "@/integrations/supabase/counsellor";
import { isOfferable, type Opportunity } from "@/lib/opportunities";

/** Open, recently verified opportunities, soonest deadline first. */
export function useOpportunities() {
  return useQuery({
    queryKey: ["opportunities"],
    queryFn: async (): Promise<Opportunity[]> => {
      const { data, error } = await counsellorDb
        .from("opportunities")
        .select("*")
        // Local date: toISOString() is UTC and reads yesterday east of Greenwich.
        .gte("deadline", new Date().toLocaleDateString("en-CA"))
        .order("deadline", { ascending: true });
      if (error) throw error;
      return (data ?? []).filter((o) => isOfferable(o));
    },
    staleTime: 1000 * 60 * 30,
  });
}

/**
 * Assignment rows visible to the caller: a student's own, or a counsellor's
 * linked students' (RLS decides which). Pass student ids to narrow.
 */
export function useOpportunityAssignments(studentIds?: string[]) {
  const qc = useQueryClient();
  const key = ["opportunity-assignments", studentIds?.join(",") ?? "mine"];
  const query = useQuery({
    queryKey: key,
    enabled: studentIds === undefined || studentIds.length > 0,
    queryFn: async (): Promise<OpportunityAssignmentRow[]> => {
      let q = counsellorDb.from("opportunity_assignments").select("*");
      if (studentIds) q = q.in("student_id", studentIds);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["opportunity-assignments"] });
  return { ...query, refresh };
}
