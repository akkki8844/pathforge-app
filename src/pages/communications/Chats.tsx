import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Lock, MessageSquarePlus } from "lucide-react";
import { toast } from "sonner";
import { Seo } from "@/components/Seo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { ChatThread } from "@/components/comms/chat/ChatThread";
import { ConversationDetails } from "@/components/comms/chat/ConversationDetails";
import { NewChatDialog } from "@/components/comms/chat/NewChatDialog";
import { ChatList, PATHBOT_CHAT_ID, type ChatListView } from "@/components/comms/messenger/ChatList";
import { ChatSky } from "@/components/comms/messenger/ChatSky";
import { PathbotChat } from "@/components/comms/pathbot/PathbotChat";
import { PathbotAvatar } from "@/components/comms/pathbot/PathbotAvatar";
import { useIsMobile } from "@/hooks/use-mobile";
import { useCommsRealtime } from "@/hooks/comms/useCommsRealtime";
import { usePeople } from "@/hooks/comms/usePeople";
import { usePresence } from "@/hooks/comms/usePresence";
import { useArchived, useStarred } from "@/hooks/comms/useChatExtras";
import { usePathbotChat } from "@/hooks/comms/usePathbot";
import { transition } from "@/lib/motion";
import {
  useConversationActions,
  useConversations,
  type ConversationListItem,
} from "@/hooks/comms/useConversations";

/**
 * Chats, as a messenger: WhatsApp and Telegram on the web.
 *
 * Two panes and nothing else: the chat list on the left, the open chat on
 * the right (on a phone, one at a time, sliding). Contact or group info opens
 * as a third column on wide screens and a sheet below that. Teams, Tasks and
 * Updates are in the list's menu; the old section sidebar is gone.
 *
 * Pathbot lives inside it, the way Meta AI lives inside WhatsApp: pinned as a
 * contact at the top of the list (its own chat, where it does what you ask),
 * behind the search box ("Ask Pathbot or search"), and in every chat as
 * @Pathbot, answering there for everyone to see.
 *
 * The open chat lives in the URL (`?c=<id>`, `?c=pathbot`), so it is
 * linkable, survives a refresh and works with Back. `?new=1` opens New chat.
 */
export default function Chats() {
  useCommsRealtime();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const selectedId = params.get("c") ?? undefined;
  const isMobile = useIsMobile();
  const reduced = useReducedMotion();
  const wide = useMediaQuery("(min-width: 1280px)");
  const frameRef = useRef<HTMLDivElement>(null);
  useFillHeight(frameRef);

  // The page's composer owns the bottom corner: the floating support and
  // feedback buttons step aside while Chats is open (see index.css).
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-chats", "");
    return () => root.removeAttribute("data-chats");
  }, []);

  const [newChatOpen, setNewChatOpen] = useState(() => params.get("new") === "1");
  const [newChatTab, setNewChatTab] = useState<"dm" | "group">("dm");
  const [view, setView] = useState<ChatListView>("chats");
  const [infoOpen, setInfoOpen] = useState(false);
  const [jumpTo, setJumpTo] = useState<string | null>(null);

  const { conversations, referencedUserIds, isLoading } = useConversations();
  const { people } = usePeople(referencedUserIds);
  const online = usePresence();
  const { markRead, markManyRead, markUnread, setFlag, leaveConversation } = useConversationActions();
  const { archivedIds, supported: archiveSupported, setArchived } = useArchived();
  const { items: starred, supported: starSupported } = useStarred();
  const bot = usePathbotChat();

  const isPathbot = selectedId === PATHBOT_CHAT_ID;
  const selected = useMemo(
    () => (isPathbot ? undefined : conversations.find((c) => c.id === selectedId)),
    [conversations, selectedId, isPathbot],
  );
  const hasOpen = isPathbot || !!selected;

  // Consume `?new=1`, so the dialog opens once rather than on every return.
  useEffect(() => {
    if (params.get("new") !== "1") return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("new");
        return next;
      },
      { replace: true },
    );
  }, [params, setParams]);

  /**
   * Open a chat, or go back to the list.
   *
   * History gets one entry for "a chat is open", not one per tap: opening a
   * chat from the list adds an entry (so Back on a phone returns to the list),
   * moving from one chat to another replaces it, and closing a chat that was
   * opened from the list goes back instead of stacking another list entry on
   * top (which Back would then step through).
   */
  const fromList = (location.state as { pfFromList?: boolean } | null)?.pfFromList === true;
  const select = useCallback(
    (id: string | undefined) => {
      setInfoOpen(false);
      const open = !!selectedId;
      if (!id && open && fromList) {
        navigate(-1);
        return;
      }
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) next.set("c", id);
          else next.delete("c");
          return next;
        },
        id
          ? open
            ? { replace: true, state: location.state }
            : { replace: false, state: { pfFromList: true } }
          : { replace: true },
      );
    },
    [setParams, navigate, selectedId, fromList, location.state],
  );

  // Clear the unread marker for whatever is open, including messages that
  // arrive while it is on screen.
  const unreadHere = selected?.unread_count ?? 0;
  useEffect(() => {
    if (selected && unreadHere > 0) markRead.mutate(selected.id);
    // `markRead` is a stable mutation object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, unreadHere]);

  // A chat the user just left (or was removed from) must not stay open.
  useEffect(() => {
    if (!selectedId || isPathbot || isLoading) return;
    if (!conversations.some((c) => c.id === selectedId)) select(undefined);
  }, [selectedId, isPathbot, conversations, isLoading, select]);

  // Escape closes the open chat on a wide screen, as WhatsApp Web does.
  useEffect(() => {
    if (isMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !hasOpen) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [role=dialog], [role=menu]")) return;
      if (infoOpen) setInfoOpen(false);
      else select(undefined);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isMobile, hasOpen, infoOpen, select]);

  const togglePin = (c: ConversationListItem) =>
    setFlag.mutate({ conversationId: c.id, pinned: !c.pinned });
  const toggleMute = (c: ConversationListItem) =>
    setFlag.mutate({ conversationId: c.id, muted: !c.muted });
  const toggleArchive = (c: ConversationListItem) => {
    const archiving = !archivedIds.has(c.id);
    setArchived.mutate(
      { conversationId: c.id, archived: archiving },
      {
        onSuccess: () => {
          if (archiving && c.id === selectedId && view !== "archived") select(undefined);
          toast.success(archiving ? "Chat archived" : "Chat unarchived", {
            action: {
              label: "Undo",
              onClick: () => setArchived.mutate({ conversationId: c.id, archived: !archiving }),
            },
          });
        },
      },
    );
  };
  /** Marking the open chat unread closes it, or the mark-read effect would undo it. */
  const handleMarkUnread = (c: ConversationListItem) => {
    if (c.id === selectedId) select(undefined);
    markUnread.mutate(
      { id: c.id, last_message_at: c.last_message_at },
      { onError: () => toast.error("Could not mark that as unread.") },
    );
  };
  const handleMarkRead = (c: ConversationListItem) =>
    markRead.mutate(c.id, { onError: () => toast.error("Could not mark that as read.") });
  const handleMarkAllRead = () => {
    const ids = conversations.filter((c) => c.unread_count > 0).map((c) => c.id);
    if (!ids.length) return;
    markManyRead.mutate(ids, {
      onSuccess: () => toast.success("All chats marked as read."),
      onError: () => toast.error("Could not mark everything as read."),
    });
  };
  const handleLeave = (c: ConversationListItem) => {
    leaveConversation.mutate(c.id, {
      onSuccess: () => {
        if (c.id === selectedId) select(undefined);
        toast.success("You left the group.");
      },
      onError: () => toast.error("Could not leave that group."),
    });
  };

  const openNewChat = (tab: "dm" | "group") => {
    setNewChatTab(tab);
    setNewChatOpen(true);
  };

  const askPathbot = (question: string) => {
    select(PATHBOT_CHAT_ID);
    if (question.trim()) bot.ask.mutate(question.trim());
  };

  const list = (
    <ChatList
      conversations={conversations}
      people={people}
      onlineIds={online}
      selectedId={selectedId}
      onSelect={select}
      isLoading={isLoading}
      view={view}
      onViewChange={setView}
      archivedIds={archivedIds}
      archiveSupported={archiveSupported}
      starred={starred}
      starSupported={starSupported}
      onOpenStarred={(s) => {
        select(s.conversation_id);
        setJumpTo(s.message_id);
      }}
      pathbotLast={bot.lastEntry}
      pathbotThinking={bot.thinking}
      onAskPathbot={askPathbot}
      onNewChat={openNewChat}
      onOpenMessage={(m) => {
        select(m.conversation_id);
        setJumpTo(m.id);
      }}
      onMarkAllRead={handleMarkAllRead}
      onTogglePin={togglePin}
      onToggleMute={toggleMute}
      onToggleArchive={toggleArchive}
      onMarkUnread={handleMarkUnread}
      onMarkRead={handleMarkRead}
      onLeave={handleLeave}
    />
  );

  const thread = isPathbot ? (
    <PathbotChat
      bot={bot}
      onBack={() => select(undefined)}
      showBackButton={isMobile}
      onOpenChat={(id) => select(id)}
    />
  ) : selected ? (
    <ChatThread
      key={selected.id}
      conversation={selected}
      listPeople={people}
      onBack={() => select(undefined)}
      onOpenDetails={() => setInfoOpen((v) => !v)}
      showBackButton={isMobile}
      jumpToMessageId={jumpTo}
      onJumpHandled={() => setJumpTo(null)}
      onTogglePin={() => togglePin(selected)}
      onToggleMute={() => toggleMute(selected)}
      onLeave={() => handleLeave(selected)}
      messenger
      isArchived={archivedIds.has(selected.id)}
      onToggleArchive={archiveSupported ? () => toggleArchive(selected) : undefined}
      onMarkUnread={() => handleMarkUnread(selected)}
      onOpenChat={(id) => select(id)}
    />
  ) : (
    <Welcome onNewChat={() => openNewChat("dm")} onPathbot={() => select(PATHBOT_CHAT_ID)} />
  );

  const details = selected ? (
    <ConversationDetails
      key={selected.id}
      conversation={selected}
      listPeople={people}
      onJumpToMessage={(id) => {
        setJumpTo(id);
        if (!wide) setInfoOpen(false);
      }}
      onTogglePin={() => togglePin(selected)}
      onToggleMute={() => toggleMute(selected)}
      onLeave={() => handleLeave(selected)}
    />
  ) : null;

  const infoAsColumn = wide && infoOpen && !!selected;

  return (
    <>
      <Seo
        title="Chats"
        description="Direct messages, group chats and team chats, with Pathbot, your AI assistant, inside them."
        path="/communications/chats"
        noindex
      />
      {/* The whole viewport under the app bar: the list and the open chat
          scroll inside themselves, never the page (svh so the composer sits
          above a phone's browser chrome). */}
      <ChatSky />
      <div
        ref={frameRef}
        className="mx-auto flex h-[calc(100svh-7rem)] min-h-[26rem] w-full max-w-[110rem] px-0 pb-0 sm:px-5 sm:pb-5 lg:px-8"
      >
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden border-border bg-background sm:rounded-lg sm:border sm:shadow-lg">
          {isMobile ? (
            <div className="relative h-full w-full overflow-hidden">
              <AnimatePresence initial={false} mode="popLayout">
                <motion.div
                  key={hasOpen ? (selectedId ?? "open") : "list"}
                  initial={reduced ? false : { x: hasOpen ? "100%" : "-30%", opacity: 0.6 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={reduced ? undefined : { x: hasOpen ? "-30%" : "100%", opacity: 0.6 }}
                  transition={transition.base}
                  className="absolute inset-0"
                >
                  {hasOpen ? thread : list}
                </motion.div>
              </AnimatePresence>
            </div>
          ) : (
            <>
              <div className="h-full w-[clamp(19rem,32%,26.5rem)] shrink-0 border-r border-border">
                {list}
              </div>
              <div className="h-full min-w-0 flex-1">{thread}</div>
              <AnimatePresence initial={false}>
                {infoAsColumn && (
                  <motion.div
                    key="info"
                    initial={reduced ? false : { width: 0, opacity: 0 }}
                    animate={{ width: "22rem", opacity: 1 }}
                    exit={reduced ? undefined : { width: 0, opacity: 0 }}
                    transition={transition.base}
                    className="h-full shrink-0 overflow-hidden border-l border-border"
                  >
                    <div className="h-full w-[22rem]">{details}</div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </div>
      </div>

      {/* Contact / group info below the wide breakpoint. */}
      <Sheet open={!wide && infoOpen && !!selected} onOpenChange={setInfoOpen}>
        <SheetContent side="right" className="w-full max-w-[26rem] p-0">
          <SheetTitle className="sr-only">
            {selected?.kind === "dm" ? "Contact info" : "Group info"}
          </SheetTitle>
          {details}
        </SheetContent>
      </Sheet>

      <NewChatDialog
        open={newChatOpen}
        onOpenChange={setNewChatOpen}
        initialTab={newChatTab}
        onCreated={(id) => select(id)}
      />
    </>
  );
}

/** The right pane with nothing open (WhatsApp Web's intro panel). */
function Welcome({ onNewChat, onPathbot }: { onNewChat: () => void; onPathbot: () => void }) {
  return (
    <div className="chat-wall relative flex h-full flex-col items-center justify-center px-8 text-center">
      <div className="max-w-sm">
        <PathbotAvatar className="mx-auto size-16" />
        <h2 className="mt-5 text-xl font-semibold tracking-tight text-foreground">Pathforge Chats</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Message classmates, teammates and your counsellor. Pathbot lives here too: open its chat
          to ask anything or have it do things for you, or type @Pathbot in any chat.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button onClick={onNewChat}>
            <MessageSquarePlus className="mr-2 h-4 w-4" /> New chat
          </Button>
          <Button variant="outline" onClick={onPathbot}>
            Chat with Pathbot
          </Button>
        </div>
      </div>
      <p className="absolute bottom-5 flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
        <Lock className="h-3 w-3" /> Only the people in a chat can read it. Pathbot reads one only when someone there asks it to.
      </p>
    </div>
  );
}

/**
 * Fit the frame exactly from where it starts down to the bottom of the
 * visible viewport, whatever height the app bar above it has at this width
 * (and above a phone's on-screen keyboard, via visualViewport). The CSS
 * height on the element is the first-paint fallback.
 */
function useFillHeight(ref: React.RefObject<HTMLDivElement>) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      el.style.height = `${Math.max(416, Math.floor(vh - top))}px`;
    };
    fit();
    // Fonts and the app bar settle after first paint.
    const late = window.setTimeout(fit, 400);
    window.addEventListener("resize", fit);
    window.visualViewport?.addEventListener("resize", fit);
    return () => {
      window.clearTimeout(late);
      window.removeEventListener("resize", fit);
      window.visualViewport?.removeEventListener("resize", fit);
    };
  }, [ref]);
}

function useMediaQuery(query: string) {
  const [match, setMatch] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query).matches
      : true,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}
