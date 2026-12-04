import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Bell,
  BellOff,
  CheckCheck,
  ChevronDown,
  Hash,
  ListTodo,
  LogOut,
  MailOpen,
  Megaphone,
  MessageSquarePlus,
  Mail,
  MoreVertical,
  Pin,
  PinOff,
  Search,
  Settings,
  Sparkles,
  Star,
  User,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { badgeVariants } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { GroupAvatar, PersonAvatar } from "@/components/comms/chat/PersonAvatar";
import { PathbotAvatar } from "@/components/comms/pathbot/PathbotAvatar";
import { listTimestamp, preview } from "@/lib/comms/format";
import { CONVERSATION_FILTERS, type ConversationFilter } from "@/lib/comms/conversationFilters";
import { displayName, usePeople, type PersonMap } from "@/hooks/comms/usePeople";
import { useAllMessagesSearch } from "@/hooks/comms/useMessages";
import {
  enableDesktopNotifications,
  setChatNotifyPrefs,
  useChatNotifyPrefs,
} from "@/lib/comms/chatNotify";
import type { Message } from "@/lib/comms/types";
import type { ConversationListItem } from "@/hooks/comms/useConversations";
import type { PathbotEntry } from "@/lib/comms/pathbot";
import type { StarredMessage } from "@/hooks/comms/useChatExtras";
import { transition } from "@/lib/motion";

export type ChatListView = "chats" | "archived" | "starred";

/** The Pathbot chat's id in the URL and the selection. */
export const PATHBOT_CHAT_ID = "pathbot";

/**
 * The chat list, the way WhatsApp and Telegram lay it out.
 *
 * Header with the title, New chat and a menu; one search box that also asks
 * Pathbot ("Ask Pathbot or search", as Meta AI's search bar does); filter
 * chips; Archived at the top when there is anything in it; Pathbot pinned as
 * a contact; then every chat, pinned first, with the time and an unread badge
 * on the right. Every row has the same actions on right click / long press
 * and on its hover chevron: archive, pin, mute, mark read or unread, leave.
 */
export function ChatList({
  conversations,
  people,
  onlineIds,
  selectedId,
  onSelect,
  isLoading,
  view,
  onViewChange,
  archivedIds,
  archiveSupported,
  starred,
  starSupported,
  onOpenStarred,
  pathbotLast,
  pathbotThinking,
  onAskPathbot,
  onNewChat,
  onOpenMessage,
  onMarkAllRead,
  onTogglePin,
  onToggleMute,
  onToggleArchive,
  onMarkUnread,
  onMarkRead,
  onLeave,
}: {
  conversations: ConversationListItem[];
  people: PersonMap;
  onlineIds: Set<string>;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  isLoading: boolean;
  view: ChatListView;
  onViewChange: (v: ChatListView) => void;
  archivedIds: Set<string>;
  archiveSupported: boolean;
  starred: StarredMessage[];
  starSupported: boolean;
  onOpenStarred: (s: StarredMessage) => void;
  pathbotLast: PathbotEntry | undefined;
  pathbotThinking: boolean;
  /** Open Pathbot's chat and ask it this. */
  onAskPathbot: (question: string) => void;
  onNewChat: (tab: "dm" | "group") => void;
  /** Open the chat a found message is in, scrolled to it. */
  onOpenMessage: (m: Message) => void;
  /** Mark every chat read. */
  onMarkAllRead: () => void;
  onTogglePin: (c: ConversationListItem) => void;
  onToggleMute: (c: ConversationListItem) => void;
  onToggleArchive: (c: ConversationListItem) => void;
  onMarkUnread: (c: ConversationListItem) => void;
  onMarkRead: (c: ConversationListItem) => void;
  onLeave: (c: ConversationListItem) => void;
}) {
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<ConversationFilter>("all");
  const reduced = useReducedMotion();
  const { user } = useAuth();

  const titleFor = (c: ConversationListItem) =>
    c.kind === "dm"
      ? displayName(c.other_user_id ? people[c.other_user_id] : undefined)
      : (c.title ?? "Untitled");

  const active = useMemo(
    () => conversations.filter((c) => !archivedIds.has(c.id)),
    [conversations, archivedIds],
  );
  const archived = useMemo(
    () => conversations.filter((c) => archivedIds.has(c.id)),
    [conversations, archivedIds],
  );
  const unreadChats = active.filter((c) => c.unread_count > 0).length;
  const archivedUnread = archived.filter((c) => c.unread_count > 0 && !c.muted).length;

  const q = term.trim().toLowerCase();
  const prefs = useChatNotifyPrefs();
  // Messages themselves, across every chat the person can read.
  const messageSearch = useAllMessagesSearch(view === "chats" ? term : "");
  const { people: hitPeople } = usePeople(messageSearch.results.map((m) => m.sender_id));
  const hasMessageHits = view === "chats" && q.length >= 2 && messageSearch.results.length > 0;
  const source = view === "archived" ? archived : active;
  const shown = useMemo(() => {
    const list = source
      .filter((c) => {
        if (view === "archived") return true;
        if (filter === "unread") return c.unread_count > 0;
        if (filter === "groups") return c.kind === "group";
        if (filter === "teams") return c.kind === "team";
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        return (
          titleFor(c).toLowerCase().includes(q) ||
          (c.last_message_body ?? "").toLowerCase().includes(q)
        );
      });
    // Pinned first, then newest activity (the server already orders by time).
    return [...list.filter((c) => c.pinned), ...list.filter((c) => !c.pinned)];
    // `people` participates because a DM's name is resolved from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, filter, q, view, people]);

  const showPathbotRow =
    view === "chats" && filter === "all" && (!q || "pathbot".includes(q) || "ai assistant".includes(q));

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Menu"
          className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
        >
          <MoreVertical className="h-[1.15rem] w-[1.15rem]" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={() => onNewChat("dm")}>
          <User className="mr-2 h-4 w-4" /> New chat
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onNewChat("group")}>
          <Users className="mr-2 h-4 w-4" /> New group
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onSelect(PATHBOT_CHAT_ID)}>
          <Sparkles className="mr-2 h-4 w-4" /> Chat with Pathbot
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onMarkAllRead} disabled={unreadChats === 0}>
          <CheckCheck className="mr-2 h-4 w-4" /> Mark all as read
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onViewChange("starred")}>
          <Star className="mr-2 h-4 w-4" /> Starred messages
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onViewChange("archived")}>
          <Archive className="mr-2 h-4 w-4" /> Archived chats
          {archived.length > 0 && (
            <span className="ml-auto text-xs tabular-nums text-muted-foreground">{archived.length}</span>
          )}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/communications/teams">
            <Users className="mr-2 h-4 w-4" /> Teams
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/communications/objectives">
            <ListTodo className="mr-2 h-4 w-4" /> Tasks
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/communications/announcements">
            <Megaphone className="mr-2 h-4 w-4" /> Updates
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={prefs.sound}
          onCheckedChange={(on) => setChatNotifyPrefs({ sound: !!on })}
        >
          Message sounds
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={prefs.desktop}
          onCheckedChange={async (on) => {
            if (!on) {
              setChatNotifyPrefs({ desktop: false });
              return;
            }
            const result = await enableDesktopNotifications();
            if (result === "granted") toast.success("Desktop notifications are on.");
            else if (result === "unsupported") toast.error("This browser cannot show desktop notifications.");
            else toast.error("Notifications are blocked for this site. Allow them in the browser's site settings.");
          }}
        >
          Desktop notifications
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/profile?section=notifications">
            <Settings className="mr-2 h-4 w-4" /> Notification settings
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const header =
    view === "chats" ? (
      <div className="flex shrink-0 items-center gap-1 px-4 pb-2 pt-3">
        <h1 className="mr-auto text-xl font-semibold tracking-tight text-foreground">Chats</h1>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => onNewChat("dm")}
          aria-label="New chat"
          className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
        >
          <MessageSquarePlus className="h-[1.15rem] w-[1.15rem]" />
        </Button>
        {menu}
      </div>
    ) : (
      <div className="flex shrink-0 items-center gap-2 px-2 pb-2 pt-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            onViewChange("chats");
            setTerm("");
          }}
          aria-label="Back to chats"
          className="h-9 w-9 shrink-0"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="text-lg font-semibold tracking-tight text-foreground">
          {view === "archived" ? "Archived" : "Starred messages"}
        </h1>
      </div>
    );

  return (
    <div className="flex h-full min-h-0 flex-col bg-[hsl(var(--chat-list))]">
      {header}

      {view !== "starred" && (
        <div className="shrink-0 space-y-2.5 px-3 pb-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setTerm("");
              }}
              placeholder={view === "archived" ? "Search archived chats" : "Ask Pathbot or search"}
              aria-label={view === "archived" ? "Search archived chats" : "Ask Pathbot or search chats"}
              className="h-9 pl-9 pr-9 text-sm"
            />
            {term && (
              <button
                type="button"
                onClick={() => setTerm("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {view === "chats" && (
            <div className="flex gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none]" role="tablist" aria-label="Filter chats">
              {CONVERSATION_FILTERS.map((f) => {
                const on = filter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setFilter(f.id)}
                    className={cn(
                      "relative inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
                      on
                        ? "border-transparent text-background"
                        : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
                    )}
                  >
                    {on && (
                      <motion.span
                        layoutId="chat-filter-pick"
                        className="absolute inset-0 rounded-md bg-foreground"
                        transition={reduced ? { duration: 0 } : transition.spring}
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative">{f.label}</span>
                    {f.id === "unread" && unreadChats > 0 && (
                      <span className="relative tabular-nums opacity-70">{unreadChats}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {view === "starred" ? (
          <StarredList
            items={starred}
            supported={starSupported}
            people={people}
            conversations={conversations}
            titleFor={titleFor}
            onOpen={onOpenStarred}
          />
        ) : isLoading ? (
          <div className="space-y-1 p-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="flex items-center gap-3 px-2.5 py-2.5">
                <Skeleton className="h-12 w-12 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="h-3 w-3/4" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="px-2 pb-4">
            {/* Ask Pathbot, from the search box. */}
            {view === "chats" && q.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  onAskPathbot(term.trim());
                  setTerm("");
                }}
                className="flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-left transition-colors hover:bg-accent"
              >
                <PathbotAvatar className="size-10" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">Ask Pathbot</span>
                  <span className="block truncate text-[0.8125rem] text-muted-foreground">{term.trim()}</span>
                </span>
              </button>
            )}

            {view === "chats" && filter === "all" && !q && archived.length > 0 && (
              <button
                type="button"
                onClick={() => onViewChange("archived")}
                className="flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-left transition-colors hover:bg-accent"
              >
                <span className="grid h-12 w-12 shrink-0 place-items-center text-muted-foreground">
                  <Archive className="h-5 w-5" />
                </span>
                <span className="flex-1 text-[0.9375rem] font-semibold text-foreground">Archived</span>
                {archivedUnread > 0 ? (
                  <span className="text-xs font-semibold tabular-nums text-primary">{archivedUnread}</span>
                ) : (
                  <span className="text-xs tabular-nums text-muted-foreground">{archived.length}</span>
                )}
              </button>
            )}

            {showPathbotRow && (
              <PathbotRow
                selected={selectedId === PATHBOT_CHAT_ID}
                last={pathbotLast}
                thinking={pathbotThinking}
                onSelect={() => onSelect(PATHBOT_CHAT_ID)}
              />
            )}

            {shown.length === 0 ? (
              hasMessageHits ? null : (
              <EmptyState
                kind={
                  conversations.length === 0
                    ? "none"
                    : q
                      ? "search"
                      : view === "archived"
                        ? "archived"
                        : filter
                }
                term={term.trim()}
                onNewChat={() => onNewChat("dm")}
              />
              )
            ) : (
              <AnimatePresence initial={false}>
                {shown.map((c, i) => (
                  <motion.div
                    key={c.id}
                    layout={!reduced}
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, height: 0 }}
                    transition={{ ...transition.base, delay: reduced ? 0 : Math.min(i * 0.015, 0.15) }}
                  >
                    <Row
                      conversation={c}
                      title={titleFor(c)}
                      people={people}
                      online={!!c.other_user_id && onlineIds.has(c.other_user_id)}
                      selected={c.id === selectedId}
                      archived={archivedIds.has(c.id)}
                      archiveSupported={archiveSupported}
                      onSelect={onSelect}
                      onTogglePin={onTogglePin}
                      onToggleMute={onToggleMute}
                      onToggleArchive={onToggleArchive}
                      onMarkUnread={onMarkUnread}
                      onMarkRead={onMarkRead}
                      onLeave={onLeave}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            )}

            {view === "chats" && q.length >= 2 && (hasMessageHits || messageSearch.isSearching) && (
              <section aria-label="Messages" className="mt-1">
                <h2 className="px-2.5 pb-1 pt-3 text-xs font-medium text-muted-foreground">Messages</h2>
                {!hasMessageHits ? (
                  <p className="px-2.5 py-2 text-xs text-muted-foreground">Searching messages...</p>
                ) : (
                  <ul>
                    {messageSearch.results.map((m) => {
                      const conv = conversations.find((c) => c.id === m.conversation_id);
                      return (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => onOpenMessage(m)}
                            className="w-full rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent"
                          >
                            <span className="flex items-center gap-2 text-xs text-muted-foreground">
                              <span className="truncate font-semibold text-foreground">
                                {conv ? titleFor(conv) : "Chat"}
                              </span>
                              <span className="ml-auto shrink-0 tabular-nums">{listTimestamp(m.created_at)}</span>
                            </span>
                            <span className="mt-0.5 line-clamp-2 block text-[0.8125rem] text-muted-foreground">
                              <span className="text-foreground">
                                {m.sender_id === user?.id ? "You" : displayName(hitPeople[m.sender_id] ?? people[m.sender_id])}:{" "}
                              </span>
                              <Highlighted text={preview(m.body, 140)} term={term.trim()} />
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            {view === "archived" && archived.length > 0 && (
              <p className="px-4 pt-4 text-center text-xs text-muted-foreground">
                Archived chats stay here when new messages arrive. Unarchive one to bring it back.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PathbotRow({
  selected,
  last,
  thinking,
  onSelect,
}: {
  selected: boolean;
  last: PathbotEntry | undefined;
  thinking: boolean;
  onSelect: () => void;
}) {
  const line = thinking
    ? "typing\u2026"
    : last
      ? `${last.role === "user" ? "You: " : ""}${preview(last.body, 70)}`
      : "Ask me anything, or tell me what to do";
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-left transition-colors",
        selected ? "bg-accent" : "hover:bg-accent/60",
      )}
    >
      <PathbotAvatar />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[0.9375rem] font-semibold text-foreground">Pathbot</span>
          <span className={cn(badgeVariants({ variant: "secondary" }), "rounded-md px-1.5 py-0 text-[0.625rem] font-medium")}>
            AI
          </span>
          <span className="ml-auto shrink-0 text-[0.6875rem] tabular-nums text-muted-foreground">
            {last ? listTimestamp(last.created_at) : ""}
          </span>
        </span>
        <span className={cn("mt-0.5 flex items-center gap-1 truncate text-[0.8125rem]", thinking ? "text-primary" : "text-muted-foreground")}>
          <Pin className="h-3 w-3 shrink-0 opacity-70" aria-label="Pinned" />
          <span className="truncate">{line}</span>
        </span>
      </span>
    </button>
  );
}

function Row({
  conversation: c,
  title,
  people,
  online,
  selected,
  archived,
  archiveSupported,
  onSelect,
  onTogglePin,
  onToggleMute,
  onToggleArchive,
  onMarkUnread,
  onMarkRead,
  onLeave,
}: {
  conversation: ConversationListItem;
  title: string;
  people: PersonMap;
  online: boolean;
  selected: boolean;
  archived: boolean;
  archiveSupported: boolean;
  onSelect: (id: string) => void;
  onTogglePin: (c: ConversationListItem) => void;
  onToggleMute: (c: ConversationListItem) => void;
  onToggleArchive: (c: ConversationListItem) => void;
  onMarkUnread: (c: ConversationListItem) => void;
  onMarkRead: (c: ConversationListItem) => void;
  onLeave: (c: ConversationListItem) => void;
}) {
  const { user } = useAuth();
  const unread = c.unread_count > 0;
  const sender = c.last_message_sender_id ? people[c.last_message_sender_id] : undefined;
  const mine = !!user?.id && c.last_message_sender_id === user.id;

  const previewText = c.last_message_deleted
    ? "This message was deleted"
    : c.last_message_body
      ? preview(c.last_message_body, 70)
      : c.last_message_id
        ? "Attachment"
        : "Tap to start chatting";
  // "You:" on your own last message (any chat), the sender's first name in a group.
  const prefix = c.last_message_deleted || !c.last_message_sender_id
    ? ""
    : mine
      ? "You: "
      : c.kind !== "dm"
        ? `${displayName(sender).split(" ")[0]}: `
        : "";

  const items = (
    Item: typeof ContextMenuItem | typeof DropdownMenuItem,
    Sep: typeof ContextMenuSeparator | typeof DropdownMenuSeparator,
  ) => (
    <>
      <Item onSelect={() => onToggleArchive(c)} disabled={!archiveSupported}>
        {archived ? <ArchiveRestore className="mr-2 h-4 w-4" /> : <Archive className="mr-2 h-4 w-4" />}
        {archived ? "Unarchive chat" : "Archive chat"}
      </Item>
      <Item onSelect={() => onTogglePin(c)}>
        {c.pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
        {c.pinned ? "Unpin chat" : "Pin chat"}
      </Item>
      <Item onSelect={() => onToggleMute(c)}>
        {c.muted ? <Bell className="mr-2 h-4 w-4" /> : <BellOff className="mr-2 h-4 w-4" />}
        {c.muted ? "Unmute notifications" : "Mute notifications"}
      </Item>
      {unread ? (
        <Item onSelect={() => onMarkRead(c)}>
          <MailOpen className="mr-2 h-4 w-4" /> Mark as read
        </Item>
      ) : (
        <Item onSelect={() => onMarkUnread(c)} disabled={!c.last_message_at}>
          <Mail className="mr-2 h-4 w-4" /> Mark as unread
        </Item>
      )}
      {c.kind === "group" && (
        <>
          <Sep />
          <Item className="text-destructive focus:text-destructive" onSelect={() => onLeave(c)}>
            <LogOut className="mr-2 h-4 w-4" /> Exit group
          </Item>
        </>
      )}
    </>
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            "group/row relative flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 transition-colors",
            selected ? "bg-accent" : "hover:bg-accent/60",
          )}
        >
          <button
            type="button"
            onClick={() => onSelect(c.id)}
            aria-current={selected ? "true" : undefined}
            aria-label={`${title}${unread ? `, ${c.unread_count} unread` : ""}`}
            className="absolute inset-0 rounded-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
          {c.kind === "dm" ? (
            <PersonAvatar person={c.other_user_id ? people[c.other_user_id] : undefined} size="lg" online={online} />
          ) : (
            <GroupAvatar title={title} accentName={c.accent} imagePath={c.image_path} size="lg" className="rounded-full border-border bg-muted text-muted-foreground" />
          )}

          <span className="pointer-events-none min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              {c.kind === "team" && <Hash className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
              <span className="truncate text-[0.9375rem] font-semibold text-foreground">{title}</span>
              <span
                className={cn(
                  "ml-auto shrink-0 text-[0.6875rem] tabular-nums",
                  unread && !c.muted ? "font-semibold text-primary" : "text-muted-foreground",
                )}
              >
                {listTimestamp(c.last_message_at ?? c.created_at)}
              </span>
            </span>
            <span className="mt-0.5 flex items-center gap-1.5">
              <span
                className={cn(
                  "min-w-0 flex-1 truncate text-[0.8125rem]",
                  unread ? "text-foreground" : "text-muted-foreground",
                  c.last_message_deleted && "italic",
                )}
              >
                {prefix}
                {previewText}
              </span>
              {c.muted && <BellOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Muted" />}
              {c.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Pinned" />}
              {unread && (
                <span
                  className={cn(
                    "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[0.6875rem] font-bold tabular-nums",
                    c.muted ? "bg-muted-foreground/40 text-background" : "bg-primary text-primary-foreground",
                  )}
                >
                  {c.unread_count > 99 ? "99+" : c.unread_count}
                </span>
              )}
            </span>
          </span>

          {/* The WhatsApp hover chevron: the same menu as right click. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Options for ${title}`}
                className="absolute right-2 top-1/2 z-10 hidden h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:text-foreground group-hover/row:flex group-focus-within/row:flex data-[state=open]:flex md:mt-2.5"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {items(DropdownMenuItem, DropdownMenuSeparator)}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">{items(ContextMenuItem, ContextMenuSeparator)}</ContextMenuContent>
    </ContextMenu>
  );
}

function StarredList({
  items,
  supported,
  people,
  conversations,
  titleFor,
  onOpen,
}: {
  items: StarredMessage[];
  supported: boolean;
  people: PersonMap;
  conversations: ConversationListItem[];
  titleFor: (c: ConversationListItem) => string;
  onOpen: (s: StarredMessage) => void;
}) {
  if (!items.length) {
    return (
      <div className="flex flex-col items-center px-8 py-16 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-md border border-border text-muted-foreground">
          <Star className="h-6 w-6" />
        </span>
        <p className="mt-4 text-sm font-semibold text-foreground">No starred messages</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {supported
            ? "Right-click or long-press any message and choose Star to find it here later."
            : "Starring isn't switched on yet."}
        </p>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-border px-2 pb-4">
      {items.map((s) => {
        const conv = conversations.find((c) => c.id === s.conversation_id);
        return (
          <li key={s.message_id}>
            <button
              type="button"
              onClick={() => onOpen(s)}
              className="w-full rounded-md px-3 py-3 text-left transition-colors hover:bg-accent"
            >
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="truncate font-semibold text-foreground">
                  {s.sender_id ? displayName(people[s.sender_id]) : "Someone"}
                </span>
                {conv && <span className="truncate">in {titleFor(conv)}</span>}
                <span className="ml-auto shrink-0 tabular-nums">{listTimestamp(s.sent_at ?? s.created_at)}</span>
              </span>
              <span className="mt-1 line-clamp-2 block text-sm text-foreground">
                {s.body ? preview(s.body, 160) : <em className="text-muted-foreground">Attachment or deleted message</em>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function EmptyState({
  kind,
  term,
  onNewChat,
}: {
  kind: "none" | "search" | "archived" | ConversationFilter;
  term: string;
  onNewChat: () => void;
}) {
  const copy: Record<string, [string, string]> = {
    none: ["No chats yet", "Message a classmate, a teammate or your counsellor, or ask Pathbot above."],
    search: ["Nothing matched", `No chat name or recent message contains \u201c${term}\u201d.`],
    archived: ["No archived chats", "Archive a chat from its menu to tuck it away here."],
    unread: ["All caught up", "Every chat has been read."],
    groups: ["No groups yet", "Make one from the menu: New group."],
    teams: ["No team chats yet", "Every team you join has a chat, and it shows up here."],
    all: ["No chats", ""],
  };
  const [title, body] = copy[kind] ?? copy.all;
  return (
    <div className="flex flex-col items-center px-8 py-12 text-center">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {body && <p className="mt-1 text-xs text-muted-foreground">{body}</p>}
      {kind === "none" && (
        <Button onClick={onNewChat} className="mt-4" size="sm">
          <MessageSquarePlus className="mr-2 h-4 w-4" /> New chat
        </Button>
      )}
    </div>
  );
}

/** `text` with every case-insensitive match of `term` marked. */
function Highlighted({ text, term }: { text: string; term: string }) {
  if (!term) return <>{text}</>;
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = text.split(new RegExp(`(${escaped})`, "ig"));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === term.toLowerCase() ? (
          <mark key={i} className="rounded-sm bg-primary/15 px-0.5 text-foreground">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}
