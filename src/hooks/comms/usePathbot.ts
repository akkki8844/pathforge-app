import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { commsKeys } from "./keys";
import {
  askPathbot,
  PathbotUnavailableError,
  stripPathbotMention,
  type PathbotDone,
  type PathbotEntry,
} from "@/lib/comms/pathbot";

/**
 * Pathbot's two conversations, as hooks.
 *
 * Both read `pathbot_messages`. When that table is not there yet (the
 * migration has not been applied) the reads fail softly: the private chat
 * keeps its turns on this device for the session, and replies inside a chat
 * are shown to the person who asked only. Nothing breaks either way.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string): any => (supabase as unknown as { from: (t: string) => unknown }).from(name);

const pathbotKeys = {
  private: (userId: string | undefined) => ["comms", "pathbot", "private", userId ?? "anon"] as const,
  chat: (conversationId: string | undefined) => ["comms", "pathbot", "chat", conversationId ?? "none"] as const,
};

function asEntries(rows: unknown): PathbotEntry[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => {
    const row = r as Partial<PathbotEntry>;
    return {
      id: String(row.id),
      owner_id: String(row.owner_id ?? ""),
      conversation_id: row.conversation_id ?? null,
      reply_to_message_id: row.reply_to_message_id ?? null,
      role: row.role === "user" ? "user" : "assistant",
      body: typeof row.body === "string" ? row.body : "",
      actions: Array.isArray(row.actions) ? (row.actions as PathbotDone[]) : [],
      created_at: String(row.created_at ?? new Date().toISOString()),
    };
  });
}

/** After Pathbot acts, the lists and planners it touched need re-reading. */
function useAfterActions() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useCallback(
    (actions: PathbotDone[]) => {
      if (!actions.length) return;
      void qc.invalidateQueries({ queryKey: commsKeys.conversations(user?.id) });
      void qc.invalidateQueries({ queryKey: ["comms", "unread-total"] });
      void qc.invalidateQueries({ queryKey: ["comms", "archived"] });
      void qc.invalidateQueries({ queryKey: ["comms", "objectives"] });
      void qc.invalidateQueries({ queryKey: ["routine"] });
      for (const a of actions) {
        if ("conversationId" in a) {
          void qc.invalidateQueries({ queryKey: commsKeys.messages(a.conversationId) });
          void qc.invalidateQueries({ queryKey: commsKeys.pins(a.conversationId) });
        }
      }
    },
    [qc, user?.id],
  );
}

const LOCAL_KEY = (uid: string) => `pf-pathbot-local-${uid}`;

function readLocal(uid: string | undefined): PathbotEntry[] {
  if (!uid) return [];
  try {
    const raw = window.sessionStorage.getItem(LOCAL_KEY(uid));
    return raw ? asEntries(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

function writeLocal(uid: string | undefined, entries: PathbotEntry[]) {
  if (!uid) return;
  try {
    window.sessionStorage.setItem(LOCAL_KEY(uid), JSON.stringify(entries.slice(-60)));
  } catch {
    /* storage full or blocked: the chat still works for this view */
  }
}

/** The person's own chat with Pathbot. */
export function usePathbotChat() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const afterActions = useAfterActions();
  const key = pathbotKeys.private(user?.id);

  const query = useQuery({
    queryKey: key,
    enabled: !!user?.id,
    retry: false,
    queryFn: async (): Promise<{ stored: boolean; entries: PathbotEntry[] }> => {
      const { data, error } = await table("pathbot_messages")
        .select("*")
        .is("conversation_id", null)
        .order("created_at", { ascending: true })
        .limit(200);
      if (error) return { stored: false, entries: readLocal(user?.id) };
      return { stored: true, entries: asEntries(data) };
    },
  });

  /** Turns not yet confirmed by the server (or kept locally). */
  const [extra, setExtra] = useState<PathbotEntry[]>([]);
  const stored = query.data?.stored ?? true;

  const entries = useMemo(() => {
    const base = query.data?.entries ?? [];
    const seen = new Set(base.map((e) => e.id));
    return [...base, ...extra.filter((e) => !seen.has(e.id))];
  }, [query.data, extra]);

  const ask = useMutation({
    mutationFn: async (text: string) => {
      const message = text.trim();
      const history = entries
        .filter((e) => !e.pending)
        .slice(-8)
        .map((e) => ({ role: e.role, content: e.body }));
      return askPathbot({ mode: "private", message, history });
    },
    onMutate: (text) => {
      const now = new Date().toISOString();
      const mine: PathbotEntry = {
        id: `local-u-${crypto.randomUUID()}`,
        owner_id: user?.id ?? "",
        conversation_id: null,
        reply_to_message_id: null,
        role: "user",
        body: text.trim(),
        actions: [],
        created_at: now,
        pending: true,
      };
      setExtra((prev) => [...prev, mine]);
      return { mine };
    },
    onSuccess: async (res, _text, ctx) => {
      // Pathbot chose not to answer: the message stays, with no reply.
      if (res.skipped) {
        setExtra((prev) => prev.map((e) => (e.id === ctx?.mine.id ? { ...e, pending: false } : e)));
        return;
      }
      afterActions(res.actions);
      const reply: PathbotEntry = {
        id: res.id ?? `local-a-${crypto.randomUUID()}`,
        owner_id: user?.id ?? "",
        conversation_id: null,
        reply_to_message_id: null,
        role: "assistant",
        body: res.reply,
        actions: res.actions,
        created_at: res.created_at,
        local: !res.persisted,
      };
      if (res.persisted && stored) {
        await qc.invalidateQueries({ queryKey: key });
        setExtra([]);
      } else {
        const mine = ctx?.mine ? { ...ctx.mine, pending: false, local: true } : null;
        setExtra((prev) => {
          const next = [...prev.filter((e) => e.id !== ctx?.mine.id), ...(mine ? [mine] : []), reply];
          if (!stored) writeLocal(user?.id, [...(query.data?.entries ?? []), ...next]);
          return next;
        });
      }
    },
    onError: (e, _text, ctx) => {
      setExtra((prev) => prev.filter((x) => x.id !== ctx?.mine.id));
      toast.error(
        e instanceof PathbotUnavailableError || e instanceof Error
          ? e.message
          : "Pathbot could not answer just now.",
      );
    },
  });

  /** Start over: removes the stored turns (and any kept on this device). */
  const clear = useMutation({
    mutationFn: async () => {
      if (stored && user?.id) {
        const { error } = await table("pathbot_messages")
          .delete()
          .is("conversation_id", null)
          .eq("owner_id", user.id);
        if (error) throw error;
      }
      writeLocal(user?.id, []);
    },
    onSuccess: async () => {
      setExtra([]);
      await qc.invalidateQueries({ queryKey: key });
    },
    onError: () => toast.error("Could not clear the chat."),
  });

  /** Delete one message from this chat (yours or Pathbot's). */
  const removeOne = useMutation({
    mutationFn: async (entry: PathbotEntry) => {
      if (entry.pending) return;
      if (stored && user?.id && !entry.id.startsWith("local-")) {
        const { error } = await table("pathbot_messages")
          .delete()
          .eq("id", entry.id)
          .is("conversation_id", null)
          .eq("owner_id", user.id);
        if (error) throw error;
      }
      if (!stored) writeLocal(user?.id, readLocal(user?.id).filter((e) => e.id !== entry.id));
    },
    onSuccess: async (_r, entry) => {
      setExtra((prev) => prev.filter((e) => e.id !== entry.id));
      await qc.invalidateQueries({ queryKey: key });
    },
    onError: () => toast.error("Could not delete that message."),
  });

  const last = entries[entries.length - 1];
  return {
    entries,
    isLoading: query.isLoading,
    ask,
    clear,
    removeOne,
    thinking: ask.isPending,
    /** For the chat list row. */
    lastEntry: last && !last.pending ? last : entries.filter((e) => !e.pending).slice(-1)[0],
  };
}

/** Pathbot's answers inside one chat, and summoning it with @Pathbot. */
export function usePathbotInChat(conversationId: string | undefined) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const afterActions = useAfterActions();
  const key = pathbotKeys.chat(conversationId);

  const query = useQuery({
    queryKey: key,
    enabled: !!conversationId && !!user?.id,
    retry: false,
    queryFn: async (): Promise<PathbotEntry[]> => {
      const { data, error } = await table("pathbot_messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true })
        .limit(200);
      if (error) return [];
      return asEntries(data);
    },
  });

  // Someone else summoned Pathbot here: their answer arrives live.
  useEffect(() => {
    if (!conversationId) return;
    const channel = supabase
      .channel(`comms:pathbot:${conversationId}`)
      .on(
        "postgres_changes" as never,
        {
          event: "INSERT",
          schema: "public",
          table: "pathbot_messages",
          filter: `conversation_id=eq.${conversationId}`,
        } as never,
        () => void qc.invalidateQueries({ queryKey: key }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
    // `key` is derived from conversationId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, qc]);

  /** Replies the server could not store, shown to the asker only. */
  const [local, setLocal] = useState<PathbotEntry[]>([]);
  /** Message ids Pathbot is answering right now. */
  const [answering, setAnswering] = useState<string[]>([]);
  useEffect(() => {
    setLocal([]);
    setAnswering([]);
  }, [conversationId]);

  const summon = useCallback(
    async (message: { id: string; body: string }, readMark?: string | null) => {
      if (!conversationId) return;
      const question = stripPathbotMention(message.body) || "Say hello to the chat and tell everyone what you can help with.";
      setAnswering((a) => [...a, message.id]);
      try {
        const res = await askPathbot({
          mode: "chat",
          conversationId,
          messageId: message.id,
          message: question,
          readMark: readMark ?? null,
        });
        // Nothing to show: the message just stays a normal message.
        if (res.skipped) return;
        afterActions(res.actions);
        if (res.persisted) {
          await qc.invalidateQueries({ queryKey: key });
        } else {
          setLocal((prev) => [
            ...prev,
            {
              id: res.id ?? `local-a-${crypto.randomUUID()}`,
              owner_id: user?.id ?? "",
              conversation_id: conversationId,
              reply_to_message_id: message.id,
              role: "assistant",
              body: res.reply,
              actions: res.actions,
              created_at: res.created_at,
              local: true,
            },
          ]);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Pathbot could not answer just now.");
      } finally {
        setAnswering((a) => a.filter((id) => id !== message.id));
      }
    },
    // `key` is derived from conversationId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [conversationId, qc, afterActions, user?.id],
  );

  const entries = useMemo(() => {
    const base = query.data ?? [];
    const seen = new Set(base.map((e) => e.id));
    return [...base, ...local.filter((e) => !seen.has(e.id))];
  }, [query.data, local]);

  return { entries, summon, answering };
}
