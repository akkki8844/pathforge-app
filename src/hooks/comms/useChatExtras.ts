import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

/**
 * Archive and starred messages: the two messenger staples the original
 * comms schema did not have (migration 20261201120000 adds them).
 *
 * Until that migration is applied the reads come back as "not supported"
 * rather than errors, and the actions say so in plain words, so the rest of
 * the chats page is unaffected.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string): any => (supabase as unknown as { from: (t: string) => unknown }).from(name);

const NOT_READY = "That needs an update that isn't switched on yet.";

/** Conversations the person has archived. */
export function useArchived() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["comms", "archived", user?.id ?? "anon"];

  const query = useQuery({
    queryKey: key,
    enabled: !!user?.id,
    retry: false,
    queryFn: async (): Promise<{ supported: boolean; ids: string[] }> => {
      const { data, error } = await table("conversation_members")
        .select("conversation_id")
        .eq("user_id", user!.id)
        .eq("archived", true);
      if (error) return { supported: false, ids: [] };
      return {
        supported: true,
        ids: (Array.isArray(data) ? data : []).map((r: { conversation_id: string }) => r.conversation_id),
      };
    },
  });

  const ids = useMemo(() => new Set(query.data?.ids ?? []), [query.data]);
  const supported = query.data?.supported ?? false;

  const setArchived = useMutation({
    mutationFn: async (input: { conversationId: string; archived: boolean }) => {
      if (!user?.id) throw new Error("not signed in");
      if (!supported) throw new Error(NOT_READY);
      const { error } = await table("conversation_members")
        .update({ archived: input.archived })
        .eq("conversation_id", input.conversationId)
        .eq("user_id", user.id);
      if (error) throw error;
    },
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<{ supported: boolean; ids: string[] }>(key);
      if (previous?.supported) {
        qc.setQueryData(key, {
          supported: true,
          ids: input.archived
            ? [...new Set([...previous.ids, input.conversationId])]
            : previous.ids.filter((id) => id !== input.conversationId),
        });
      }
      return { previous };
    },
    onError: (e, _input, ctx) => {
      if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      toast.error(e instanceof Error && e.message === NOT_READY ? NOT_READY : "Could not change that chat.");
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: key }),
  });

  return { archivedIds: ids, supported, setArchived };
}

export interface StarredMessage {
  message_id: string;
  conversation_id: string;
  created_at: string;
  body: string;
  sender_id: string | null;
  sent_at: string | null;
}

/** Messages the person has starred, newest first. */
export function useStarred() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["comms", "starred", user?.id ?? "anon"];

  const query = useQuery({
    queryKey: key,
    enabled: !!user?.id,
    retry: false,
    queryFn: async (): Promise<{ supported: boolean; items: StarredMessage[] }> => {
      const { data, error } = await table("message_stars")
        .select("message_id, conversation_id, created_at, messages(body, sender_id, created_at, deleted_at)")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) return { supported: false, items: [] };
      const items = (Array.isArray(data) ? data : [])
        .map((r: {
          message_id: string;
          conversation_id: string;
          created_at: string;
          messages: { body: string; sender_id: string; created_at: string; deleted_at: string | null } | null;
        }) => ({
          message_id: r.message_id,
          conversation_id: r.conversation_id,
          created_at: r.created_at,
          body: r.messages?.deleted_at ? "" : (r.messages?.body ?? ""),
          sender_id: r.messages?.sender_id ?? null,
          sent_at: r.messages?.created_at ?? null,
        }));
      return { supported: true, items };
    },
  });

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const starredIds = useMemo(() => new Set(items.map((i) => i.message_id)), [items]);
  const supported = query.data?.supported ?? false;

  const toggleStar = useMutation({
    mutationFn: async (input: { messageId: string; conversationId: string }) => {
      if (!user?.id) throw new Error("not signed in");
      if (!supported) throw new Error(NOT_READY);
      if (starredIds.has(input.messageId)) {
        const { error } = await table("message_stars")
          .delete()
          .eq("user_id", user.id)
          .eq("message_id", input.messageId);
        if (error) throw error;
        return false;
      }
      const { error } = await table("message_stars").insert({
        user_id: user.id,
        message_id: input.messageId,
        conversation_id: input.conversationId,
      });
      if (error) throw error;
      return true;
    },
    onSuccess: (starred) => {
      toast.success(starred ? "Starred" : "Unstarred");
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) =>
      toast.error(e instanceof Error && e.message === NOT_READY ? NOT_READY : "Could not star that message."),
  });

  return { items, starredIds, supported, toggleStar, isLoading: query.isLoading };
}

/**
 * "Delete for me": messages the person removed from their own view.
 *
 * Stored in `message_hides` (migration 20261202120000), so it follows the
 * person to every device. Until that table exists the ids are kept in this
 * browser instead, so the action still works rather than failing; they are not
 * carried over once the table appears.
 */
export function useHiddenMessages(conversationId: string | undefined) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = user?.id ?? "anon";
  const key = ["comms", "hidden", uid, conversationId ?? "none"];
  const localKey = `pf-chat-hidden:${uid}:${conversationId ?? "none"}`;

  const readLocal = (): string[] => {
    try {
      const raw = window.localStorage.getItem(localKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  };
  const [localIds, setLocalIds] = useState<{ key: string; ids: string[] }>(() => ({ key: localKey, ids: readLocal() }));
  const localNow = localIds.key === localKey ? localIds.ids : readLocal();

  const query = useQuery({
    queryKey: key,
    enabled: !!user?.id && !!conversationId,
    retry: false,
    queryFn: async (): Promise<{ supported: boolean; ids: string[] }> => {
      const { data, error } = await table("message_hides")
        .select("message_id")
        .eq("user_id", user!.id)
        .eq("conversation_id", conversationId);
      if (error) return { supported: false, ids: [] };
      return {
        supported: true,
        ids: (Array.isArray(data) ? data : []).map((r: { message_id: string }) => r.message_id),
      };
    },
  });

  const hiddenIds = useMemo(
    () => new Set([...(query.data?.ids ?? []), ...localNow]),
    [query.data, localNow],
  );

  const hide = useCallback(
    async (messageId: string) => {
      if (!user?.id || !conversationId) return;
      if (query.data?.supported) {
        const previous = query.data;
        qc.setQueryData(key, { supported: true, ids: [...new Set([...previous.ids, messageId])] });
        const { error } = await table("message_hides").insert({
          user_id: user.id,
          message_id: messageId,
          conversation_id: conversationId,
        });
        if (error && !/duplicate/i.test(`${error.message}`)) {
          qc.setQueryData(key, previous);
          toast.error("Could not delete that message.");
        }
        return;
      }
      const next = [...new Set([...readLocal(), messageId])].slice(-500);
      try {
        window.localStorage.setItem(localKey, JSON.stringify(next));
      } catch {
        /* private mode: hidden for this visit only */
      }
      setLocalIds({ key: localKey, ids: next });
    },
    // `key` and `localKey` derive from uid and conversationId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, conversationId, query.data, qc],
  );

  return { hiddenIds, hide };
}
