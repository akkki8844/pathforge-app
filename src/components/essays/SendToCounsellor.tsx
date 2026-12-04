import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Panel, Title } from "@/components/cluely/primitives";
import { counsellorDb } from "@/integrations/supabase/counsellor";
import { useAuth } from "@/contexts/AuthContext";

const STATUS_LABEL = {
  pending: "Waiting for your counsellor",
  reviewed: "Reviewed",
  flagged: "Flagged for a closer look",
  revision_requested: "Revision requested",
} as const;

/**
 * Hands a draft to the student's counsellor and shows what came back.
 *
 * The counsellor essay queue existed with no way to fill it: nothing on the
 * student side ever wrote an essay_submissions row. This is that writer, and
 * the place the counsellor's status and comment are read back.
 */
export function SendToCounsellor({ title, content }: { title: string; content: string }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [sending, setSending] = useState(false);

  const { data: sent = [] } = useQuery({
    queryKey: ["my-essay-submissions", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await counsellorDb
        .from("essay_submissions")
        .select("id,title,status,counselor_comments,created_at")
        .eq("student_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data ?? [];
    },
  });

  const send = async () => {
    const body = content.trim();
    if (body.length < 50) {
      toast.error("Write at least 50 characters before sending a draft.");
      return;
    }
    setSending(true);
    const { error } = await counsellorDb.from("essay_submissions").insert({
      student_id: user!.id,
      title: title.slice(0, 200),
      content: body.slice(0, 30000),
      status: "pending",
      ai_score: null,
      grammar_score: null,
      readability_score: null,
      counselor_comments: null,
    });
    setSending(false);
    if (error) {
      toast.error("Draft not sent", { description: error.message });
      return;
    }
    toast.success("Sent to your counsellor");
    qc.invalidateQueries({ queryKey: ["my-essay-submissions", user?.id] });
  };

  if (!user) return null;

  return (
    <Panel className="mb-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <Title>Get your counsellor's read</Title>
          <p className="mt-1 text-sm text-muted-foreground">
            Sends this draft as it stands now. Your counsellor sees it in their essay queue.
          </p>
        </div>
        <Button onClick={send} disabled={sending || content.trim().length < 50} variant="outline">
          {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
          Send to my counsellor
        </Button>
      </div>
      {sent.length > 0 && (
        <ul className="mt-4 divide-y divide-border border-t border-border">
          {sent.map((e) => (
            <li key={e.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-foreground">{e.title}</span>
                <span className="text-muted-foreground">
                  {STATUS_LABEL[e.status]} · {new Date(e.created_at).toLocaleDateString()}
                </span>
              </div>
              {e.counselor_comments && (
                <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">
                  {e.counselor_comments}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
