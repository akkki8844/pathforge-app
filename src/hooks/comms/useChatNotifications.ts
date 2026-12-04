import { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { commsKeys } from "./keys";
import {
  onIncomingMessage,
  useConversations,
  type ConversationListItem,
  type IncomingMessage,
} from "./useConversations";
import { displayName, type Person } from "./usePeople";
import { getChatNotifyPrefs, playChatChime } from "@/lib/comms/chatNotify";

/**
 * Tells the person a chat message has arrived, wherever they are in the app.
 *
 * Mounted once (see `ChatNotifier`). Three signals, all cheap:
 *  - the tab title carries the unread count, "(3) Pathforge", so a background
 *    tab shows it;
 *  - a short chime, unless the message is in the chat that is open and in front
 *    of them;
 *  - a system notification when the tab is in the background and the person
 *    has switched them on; clicking it opens that chat.
 *
 * A muted chat stays silent unless the message names the person (@them), which
 * is the rule the notification bell follows too. Nothing here reads or sends
 * anything the person has not already been sent: it reacts to the message
 * rows the inbox channel already delivers.
 */
export function useChatNotifications() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { conversations } = useConversations();

  // -- Tab title ---------------------------------------------------------------
  const unread = useMemo(
    () => conversations.reduce((n, c) => (c.muted ? n : n + c.unread_count), 0),
    [conversations],
  );
  useEffect(() => {
    const strip = (t: string) => t.replace(/^\(\d+\+?\)\s/, "");
    const apply = () => {
      const base = strip(document.title);
      const want = unread > 0 ? `(${unread > 99 ? "99+" : unread}) ${base}` : base;
      if (document.title !== want) document.title = want;
    };
    apply();
    // Pages set their own title on every route change: put the count back.
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = strip(document.title);
    };
  }, [unread]);

  // -- Arrivals ----------------------------------------------------------------
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  useEffect(() => {
    if (!user?.id) return;
    const me = user.id;

    const listOf = () => qc.getQueryData<ConversationListItem[]>(commsKeys.conversations(me));

    const handle = async (m: IncomingMessage) => {
      if (m.deleted_at) return;
      let conv = listOf()?.find((c) => c.id === m.conversation_id);
      if (!conv) {
        // A brand-new chat: the list has not heard of it yet.
        await qc.invalidateQueries({ queryKey: commsKeys.conversations(me) });
        conv = listOf()?.find((c) => c.id === m.conversation_id);
      }
      if (!conv) return;
      const mentioned = (m.mentions ?? []).includes(me);
      if (conv.muted && !mentioned) return;

      const awake = document.visibilityState === "visible" && document.hasFocus();
      const here = new URL(window.location.href);
      const looking =
        awake &&
        here.pathname.startsWith("/communications/chats") &&
        here.searchParams.get("c") === m.conversation_id;
      if (looking) return;

      const prefs = getChatNotifyPrefs();
      if (prefs.sound) playChatChime();

      if (!prefs.desktop || awake) return;
      if (typeof Notification === "undefined" || Notification.permission !== "granted") return;

      let sender = "Someone";
      try {
        const people = await qc.fetchQuery({
          queryKey: commsKeys.profiles([m.sender_id]),
          staleTime: 5 * 60 * 1000,
          queryFn: async (): Promise<Person[]> => {
            const { data, error } = await supabase.rpc(
              "comms_directory" as never,
              { _user_ids: [m.sender_id] } as never,
            );
            if (error) throw error;
            return Array.isArray(data) ? (data as Person[]) : [];
          },
        });
        sender = displayName(people.find((p) => p.user_id === m.sender_id));
      } catch {
        /* a name is nice to have */
      }
      const text = m.body.trim().replace(/\s+/g, " ").slice(0, 140) || "Sent an attachment";
      const isDm = conv.kind === "dm";
      try {
        const n = new Notification(isDm ? sender : (conv.title ?? "Group chat"), {
          body: isDm ? text : `${sender}: ${text}`,
          // One per chat: a new message replaces the last instead of stacking.
          tag: `pf-chat-${conv.id}`,
          icon: "/logo.png",
        });
        n.onclick = () => {
          window.focus();
          navigateRef.current(`/communications/chats?c=${conv!.id}`);
          n.close();
        };
      } catch {
        /* some mobile browsers only allow these from a service worker */
      }
    };

    return onIncomingMessage((m) => void handle(m));
  }, [user?.id, qc]);
}
