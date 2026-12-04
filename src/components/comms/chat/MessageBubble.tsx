import { useMemo, useState, type ElementType } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import {
  AlertCircle,
  Check,
  CheckCheck,
  ChevronDown,
  Clock,
  Copy,
  CornerUpLeft,
  CornerUpRight,
  Download,
  FileText,
  Info,
  Pencil,
  Pin,
  PinOff,
  SmilePlus,
  Star,
  StarOff,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PersonAvatar } from "./PersonAvatar";
import { PollCard } from "./PollCard";
import { EmojiPicker } from "./EmojiPicker";
import { emojiOnlyCount, fileSize, fullTimestamp, messageTime } from "@/lib/comms/format";
import { QUICK_REACTIONS, type MessageAttachment } from "@/lib/comms/types";
import { displayName, type PersonMap } from "@/hooks/comms/usePeople";
import { useAttachmentUrl, type ChatMessage } from "@/hooks/comms/useMessages";
import { DURATION, EASE_OUT_EXPO, transition } from "@/lib/motion";

/**
 * How far a message has got, derived by the thread from the other members'
 * marks: sending (clock), sent (one tick), delivered (two grey ticks), read
 * (two blue ticks).
 */
export type DeliveryState = "sending" | "sent" | "delivered" | "read" | "failed";

/** Who has read, received or not yet received one of my messages, by name. */
export interface MessageReceipts {
  read: string[];
  delivered: string[];
  pending: string[];
}

/**
 * One message.
 *
 * Own messages are accent-tinted and right-aligned; everyone else's are neutral
 * and left-aligned. That is the whole visual language — no per-sender colour
 * wheel, which stops being legible past about four participants and fights the
 * team accents everywhere else in the section.
 *
 * Three conventions borrowed wholesale from the messengers a student already
 * uses, because a chat that does these differently reads as broken rather than
 * as original:
 *
 * - **The timestamp lives inside the bubble**, bottom-right, floated so the
 *   last line of text wraps around it. A separate line underneath doubles the
 *   vertical space every message costs, and in a long thread that is the single
 *   biggest source of the "congested" feeling.
 * - **A bare emoji is not a bubble.** One to three emoji and nothing else
 *   render large and unwrapped, the way they do everywhere else.
 * - **Actions are reachable three ways.** A hover toolbar for pointers, a
 *   right-click / long-press menu for everyone, and a swipe-right-to-reply for
 *   touch. The menu is the accessible baseline; the other two are shortcuts.
 *
 * The menu's contents differ for own versus others' messages, and the
 * difference is not decorative: the `messages` UPDATE policy is
 * `sender_id = auth.uid()`, so an edit or delete offered on someone else's
 * message would fail at the database.
 */
export function MessageBubble({
  message,
  people,
  isOwn,
  showAuthor,
  isRunEnd,
  isRunStart,
  replyTo,
  isPinned,
  canPin,
  delivery,
  getReceipts,
  onReply,
  onEdit,
  onDelete,
  onForward,
  onTogglePin,
  onToggleReaction,
  onJumpToMessage,
  currentUserId,
  highlighted,
  showAvatar = true,
  isStarred = false,
  onToggleStar,
  onRetry,
}: {
  message: ChatMessage;
  people: PersonMap;
  isOwn: boolean;
  /** False when this continues a run from the same author. */
  showAuthor: boolean;
  /** True when the next message is from someone else — the tail goes here. */
  isRunEnd: boolean;
  /**
   * Set where the caller knows where a run begins: the avatar then sits at the
   * top of the run beside the name, the way a work messenger lays a turn out.
   * Left unset, it anchors to the run's last message as before.
   */
  isRunStart?: boolean;
  replyTo: ChatMessage | undefined;
  isPinned: boolean;
  canPin: boolean;
  /** Own messages only; undefined suppresses the ticks entirely. */
  delivery?: DeliveryState;
  /** Names behind the ticks, for Message info. Own messages only. */
  getReceipts?: (m: ChatMessage) => MessageReceipts;
  onReply: (m: ChatMessage) => void;
  onEdit: (id: string, body: string) => void;
  onDelete: (m: ChatMessage) => void;
  onForward: (m: ChatMessage) => void;
  onTogglePin: (id: string) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  /** Jump the thread to the quoted message when its preview is clicked. */
  onJumpToMessage?: (id: string) => void;
  currentUserId: string | undefined;
  /** Set when jumped to from search or the pinned list. */
  highlighted?: boolean;
  /** Off in a DM, where every message from the other side is the same person. */
  showAvatar?: boolean;
  isStarred?: boolean;
  /** Omit where starring is not offered; the menu item is then not rendered. */
  onToggleStar?: (m: ChatMessage) => void;
  /** Send a message that failed again. Shown with the "Not sent" line. */
  onRetry?: (m: ChatMessage) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body);
  const [showInfo, setShowInfo] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const reduced = useReducedMotion();
  const sender = people[message.sender_id];

  const grouped = useMemo(
    () => groupReactions(message, currentUserId),
    [message, currentUserId],
  );

  const deleted = !!message.deleted_at;
  /** Not a row yet (still sending, or failed): nothing can point at it. */
  const unsent = !!message.pending || !!message.failed;
  const receipts = showInfo && isOwn && getReceipts ? getReceipts(message) : undefined;
  const bigEmoji = !deleted && !editing && emojiOnlyCount(message.body) > 0;
  const headerInCard = showAuthor && !isOwn;
  const hasAttachments = !deleted && message.message_attachments.length > 0;

  const react = (emoji: string) => onToggleReaction(message.id, emoji);

  /**
   * The message actions, once. The right-click / long-press menu and the "more"
   * chevron on the hover toolbar render the same list, so the two can never
   * disagree about what is offered. Delete is always there: your own messages
   * can go "for everyone", and any message can go "for me".
   */
  const menuItems = (Item: ElementType, Sep: ElementType) => (
    <>
      <Item onSelect={() => onReply(message)} disabled={deleted || unsent}>
        <CornerUpLeft className="mr-2 h-4 w-4" /> Reply
      </Item>
      <Item onSelect={() => onForward(message)} disabled={deleted || unsent}>
        <CornerUpRight className="mr-2 h-4 w-4" /> Forward
      </Item>
      <Item
        disabled={deleted || !message.body}
        onSelect={() => {
          void navigator.clipboard.writeText(message.body);
          toast.success("Copied");
        }}
      >
        <Copy className="mr-2 h-4 w-4" /> Copy text
      </Item>
      {onToggleStar && (
        <Item onSelect={() => onToggleStar(message)} disabled={deleted || unsent}>
          {isStarred ? (
            <>
              <StarOff className="mr-2 h-4 w-4" /> Unstar
            </>
          ) : (
            <>
              <Star className="mr-2 h-4 w-4" /> Star
            </>
          )}
        </Item>
      )}
      {canPin && (
        <Item onSelect={() => onTogglePin(message.id)} disabled={deleted || unsent}>
          {isPinned ? (
            <>
              <PinOff className="mr-2 h-4 w-4" /> Unpin
            </>
          ) : (
            <>
              <Pin className="mr-2 h-4 w-4" /> Pin message
            </>
          )}
        </Item>
      )}
      <Item onSelect={() => setShowInfo((v) => !v)} disabled={unsent}>
        <Info className="mr-2 h-4 w-4" /> {showInfo ? "Hide info" : "Message info"}
      </Item>
      <Sep />
      {isOwn && !deleted && (
        <Item onSelect={() => setEditing(true)} disabled={unsent}>
          <Pencil className="mr-2 h-4 w-4" /> Edit
        </Item>
      )}
      <Item
        className="text-destructive focus:text-destructive"
        onSelect={() => onDelete(message)}
        disabled={message.pending}
      >
        <Trash2 className="mr-2 h-4 w-4" /> Delete
      </Item>
    </>
  );

  const quote = replyTo && (
    <button
      type="button"
      disabled={!onJumpToMessage}
      onClick={() => replyTo && onJumpToMessage?.(replyTo.id)}
      className={cn(
        "mb-1.5 block w-full rounded-lg border-l-[3px] px-2.5 py-1.5 text-left text-xs transition-colors",
        isOwn
          ? "border-primary/60 bg-background/50 text-muted-foreground hover:bg-background/70"
          : "border-primary/60 bg-primary/[0.07] text-muted-foreground hover:bg-primary/[0.12]",
        !onJumpToMessage && "cursor-default",
      )}
    >
      <span className="block font-semibold">
        {replyTo.sender_id === currentUserId
          ? "You"
          : displayName(people[replyTo.sender_id])}
      </span>
      <span className="mt-0.5 line-clamp-2 block">
        {replyTo.deleted_at ? "Message deleted" : replyTo.body || "Attachment"}
      </span>
    </button>
  );

  /**
   * The time and, on your own messages, the ticks.
   *
   * Floated right and given a leading space, so a short last line pulls it up
   * beside the text instead of forcing another line — which is exactly how
   * every messenger fits the timestamp in without costing a row.
   */
  const meta = (
    <span
      className={cn(
        "pointer-events-none float-right ml-2 mt-[0.4rem] flex translate-y-px items-center gap-1 text-[0.625rem] tabular-nums leading-none",
        "text-muted-foreground",
      )}
    >
      {isStarred && <Star className="h-2.5 w-2.5 fill-current" aria-label="Starred" />}
      {isPinned && <Pin className="h-2.5 w-2.5" aria-label="Pinned" />}
      {message.edited_at && !deleted && <span>edited</span>}
      {messageTime(message.created_at)}
      {isOwn && !deleted && <DeliveryTicks state={delivery} />}
    </span>
  );

  /**
   * Teams-style card header: the author and the time on one line inside the
   * card, at the start of a run in a group. The floated time above is then
   * left out, so the time is never shown twice.
   */
  const cardHeader = headerInCard && (
    <span className="mb-0.5 block truncate text-[0.8125rem] font-semibold leading-snug text-foreground">
      {displayName(sender)}
    </span>
  );

  const bubbleBody = (
    <>
      {cardHeader}
      {quote}

      {deleted ? (
        <p className="text-sm italic opacity-70">
          This message was deleted{meta}
        </p>
      ) : editing ? (
        <div className="space-y-2">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setEditing(false);
                setDraft(message.body);
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (draft.trim() && draft.trim() !== message.body) {
                  onEdit(message.id, draft);
                }
                setEditing(false);
              }
            }}
            rows={3}
            maxLength={8000}
            autoFocus
            className="text-sm text-foreground"
            aria-label="Edit message"
          />
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto text-[0.625rem] text-muted-foreground">
              Enter to save · Esc to cancel
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditing(false);
                setDraft(message.body);
              }}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!draft.trim() || draft.trim() === message.body}
              onClick={() => {
                onEdit(message.id, draft);
                setEditing(false);
              }}
            >
              Save
            </Button>
          </div>
        </div>
      ) : (
        <>
          {hasAttachments && (
            <div className={cn("space-y-1.5", message.body && "mb-2")}>
              {message.message_attachments.map((a) => (
                <Attachment key={a.id} attachment={a} onOwnBubble={isOwn} />
              ))}
            </div>
          )}
          {!deleted && message.message_polls && (
            <div className={cn(message.body && "mb-2")}>
              <PollCard poll={message.message_polls} people={people} />
            </div>
          )}
          {message.body ? (
            <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-[1.55]">
              <MentionText
                body={message.body}
                mentions={message.mentions}
                people={people}
                onOwnBubble={isOwn}
              />
              {meta}
            </p>
          ) : (
            <p className="text-right">{meta}</p>
          )}
        </>
      )}
    </>
  );

  /** Reply, react and the overflow menu — pointer devices only. */
  const hoverTools = !deleted && !editing && (
    <div
      className={cn(
        // Shown on hover, on keyboard focus, and on a tap (the bubble takes
        // focus), so touch screens reach the same actions as the mouse.
        "pointer-events-none absolute -top-[1.7rem] z-10 flex translate-y-1 items-center gap-0.5 rounded-md border border-border bg-popover p-0.5 opacity-0 shadow-md transition-[opacity,transform] duration-150 ease-out group-hover/msg:pointer-events-auto group-hover/msg:translate-y-0 group-hover/msg:opacity-100 group-focus-within/msg:pointer-events-auto group-focus-within/msg:translate-y-0 group-focus-within/msg:opacity-100 motion-reduce:translate-y-0",
        moreOpen && "pointer-events-auto translate-y-0 opacity-100",
        isOwn ? "left-2" : "right-2",
      )}
    >
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="React to this message"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <SmilePlus className="h-3.5 w-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align={isOwn ? "end" : "start"}
          className="w-auto p-0"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <QuickReactionRow onPick={react} />
        </PopoverContent>
      </Popover>

      <button
        type="button"
        onClick={() => onReply(message)}
        disabled={unsent}
        aria-label="Reply to this message"
        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <CornerUpLeft className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onForward(message)}
        disabled={unsent}
        aria-label="Forward this message"
        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <CornerUpRight className="h-3.5 w-3.5" />
      </button>

      <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="More actions"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={isOwn ? "start" : "end"} className="w-48">
          {menuItems(DropdownMenuItem, DropdownMenuSeparator)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <motion.div
      id={`message-${message.id}`}
      layout={reduced ? false : "position"}
      initial={reduced ? false : { opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: DURATION.base, ease: EASE_OUT_EXPO }}
      // Swipe right to reply, the touch gesture every messenger uses. Snaps
      // back either way; crossing the threshold is what opens the reply.
      drag={reduced || deleted ? false : "x"}
      dragDirectionLock
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={{ left: 0, right: 0.32 }}
      dragSnapToOrigin
      onDragEnd={(_, info) => {
        if (info.offset.x > 56 && !unsent) onReply(message);
      }}
      onDoubleClick={() => !deleted && !unsent && onReply(message)}
      className={cn(
        "group/msg relative flex gap-2.5 px-1",
        isOwn ? "flex-row-reverse" : "flex-row",
      )}
    >
      {/* The avatar sits at the *end* of a run, next to the last thing said —
          the same anchoring WhatsApp and iMessage use, and the reason a run of
          six messages reads as one turn rather than six. */}
      <span className={cn(isOwn || !showAvatar ? "hidden" : "w-9 shrink-0", isRunStart === undefined ? "self-end" : "self-start")}>
        {!isOwn && showAvatar && (isRunStart === undefined ? isRunEnd : isRunStart) && (
          <PersonAvatar person={sender} size="sm" />
        )}
      </span>

      <div
        className={cn(
          "flex min-w-0 max-w-[min(640px,78%)] flex-col",
          isOwn && "items-end",
        )}
      >

        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              tabIndex={-1}
              className={cn(
                "relative w-fit max-w-full outline-none transition-shadow",
                highlighted && "rounded-lg ring-2 ring-warning ring-offset-2 ring-offset-background",
              )}
            >
              {hoverTools}

              {bigEmoji ? (
                <div
                  className={cn(
                    "px-1 py-0.5 leading-none",
                    emojiOnlyCount(message.body) === 1 ? "text-[3.25rem]" : "text-[2.5rem]",
                    isOwn ? "text-right" : "text-left",
                  )}
                >
                  {cardHeader && <div className="mb-1 text-left leading-normal">{cardHeader}</div>}
                  {quote && <div className="mb-1.5 text-sm">{quote}</div>}
                  <span>{message.body}</span>
                  <span
                    className={cn(
                      "mt-1 flex items-center gap-1 text-[0.625rem] tabular-nums text-muted-foreground",
                      isOwn && "justify-end",
                    )}
                  >
                    {messageTime(message.created_at)}
                    {isOwn && <DeliveryTicks state={delivery} />}
                  </span>
                </div>
              ) : (
                <div
                  className={cn(
                    // Messenger bubbles: yours on the outgoing tint at the
                    // right, theirs on the incoming colour at the left, with
                    // the corner squared off at the start of a run where the
                    // tail would be (WhatsApp, Telegram).
                    "overflow-hidden rounded-[1.05rem] px-2.5 pb-1.5 pt-1.5 border border-border/70",
                    isOwn
                      ? "bg-[hsl(var(--chat-out))] text-[hsl(var(--chat-out-ink))]"
                      : "bg-[hsl(var(--chat-in))] text-foreground",
                    (isRunStart ?? isRunEnd) && (isOwn ? "rounded-tr-[0.3rem]" : "rounded-tl-[0.3rem]"),
                    message.pending && "opacity-60",
                    message.failed && "border-destructive ring-1 ring-destructive/40",
                  )}
                >
                  {bubbleBody}
                </div>
              )}
            </div>
          </ContextMenuTrigger>

          <ContextMenuContent className="w-56">
            <div className="px-1 pb-1 pt-0.5">
              <QuickReactionRow onPick={react} compact />
            </div>
            <ContextMenuSeparator />
            {menuItems(ContextMenuItem, ContextMenuSeparator)}
          </ContextMenuContent>
        </ContextMenu>

        {/* A message that did not go out stays here, with the way to resend it. */}
        {message.failed && (
          <p
            role="alert"
            className="mt-1 flex items-center gap-2 px-1 text-xs text-destructive"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Not sent
            {onRetry && (
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => onRetry(message)}
                className="h-auto p-0 text-xs font-semibold"
              >
                Try again
              </Button>
            )}
            <Button
              type="button"
              variant="link"
              size="sm"
              onClick={() => onDelete(message)}
              className="h-auto p-0 text-xs text-muted-foreground"
            >
              Delete
            </Button>
          </p>
        )}

        {/*
         * Reactions, only when there are some.
         *
         * The old layout rendered an empty row plus an always-visible "add
         * reaction" button under every single message, which is a control most
         * messages never need and two rows of chrome per message in a thread of
         * two hundred. Adding one now lives in the hover toolbar and the menu.
         */}
        <AnimatePresence initial={false}>
          {!deleted && grouped.length > 0 && (
            <motion.div
              initial={reduced ? false : { opacity: 0, y: -4, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={transition.spring}
              className={cn(
                "-mt-1.5 flex flex-wrap items-center gap-1 px-1",
                isOwn && "justify-end",
              )}
            >
              {grouped.map((g) => (
                <motion.button
                  key={g.emoji}
                  layout={!reduced}
                  type="button"
                  onClick={() => react(g.emoji)}
                  aria-pressed={g.mine}
                  aria-label={`${g.count} reacted ${g.emoji}`}
                  whileTap={reduced ? undefined : { scale: 0.88 }}
                  className={cn(
                    "inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-xs transition-colors",
                    g.mine
                      ? "border-primary/40 bg-primary/10 font-medium text-primary"
                      : "border-border bg-background text-muted-foreground hover:bg-accent",
                  )}
                >
                  <span aria-hidden>{g.emoji}</span>
                  <span className="tabular-nums">{g.count}</span>
                </motion.button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence initial={false}>
          {showInfo && (
            <motion.dl
              initial={reduced ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={transition.base}
              className="mt-1.5 w-fit max-w-full overflow-hidden rounded-xl border border-border bg-muted/40 px-3 py-2 text-[0.6875rem] text-muted-foreground"
            >
              <div className="flex gap-2">
                <dt className="font-semibold text-foreground">Sent</dt>
                <dd>{fullTimestamp(message.created_at)}</dd>
              </div>
              {message.edited_at && (
                <div className="flex gap-2">
                  <dt className="font-semibold text-foreground">Edited</dt>
                  <dd>{fullTimestamp(message.edited_at)}</dd>
                </div>
              )}
              {isOwn && receipts && (
                <>
                  {receipts.read.length > 0 && (
                    <div className="flex gap-2">
                      <dt className="flex items-center gap-1 font-semibold text-foreground">
                        <CheckCheck className="h-3 w-3 text-[hsl(var(--chat-tick))]" /> Read by
                      </dt>
                      <dd>{receipts.read.join(", ")}</dd>
                    </div>
                  )}
                  {receipts.delivered.length > 0 && (
                    <div className="flex gap-2">
                      <dt className="flex items-center gap-1 font-semibold text-foreground">
                        <CheckCheck className="h-3 w-3" /> Delivered to
                      </dt>
                      <dd>{receipts.delivered.join(", ")}</dd>
                    </div>
                  )}
                  {receipts.pending.length > 0 && (
                    <div className="flex gap-2">
                      <dt className="flex items-center gap-1 font-semibold text-foreground">
                        <Check className="h-3 w-3" /> Sent, not yet received by
                      </dt>
                      <dd>{receipts.pending.join(", ")}</dd>
                    </div>
                  )}
                </>
              )}
            </motion.dl>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

/** The six quick reactions, plus the full picker behind a `+`. */
function QuickReactionRow({
  onPick,
  compact,
}: {
  onPick: (emoji: string) => void;
  compact?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <div className={cn("flex items-center gap-0.5 p-1", compact && "justify-between")}>
      {QUICK_REACTIONS.map((emoji) => (
        <motion.button
          key={emoji}
          type="button"
          onClick={() => onPick(emoji)}
          aria-label={`React ${emoji}`}
          whileHover={reduced ? undefined : { scale: 1.3, y: -2 }}
          whileTap={reduced ? undefined : { scale: 0.9 }}
          transition={transition.spring}
          className="rounded-lg px-1.5 py-1 text-xl leading-none"
        >
          <span aria-hidden>{emoji}</span>
        </motion.button>
      ))}
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="More reactions"
            className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-background text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <SmilePlus className="h-3.5 w-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="end">
          <EmojiPicker onPick={onPick} />
        </PopoverContent>
      </Popover>
    </div>
  );
}

/**
 * Sent, delivered and read ticks.
 *
 * Derived from the other members' marks, which the conversation already
 * stores, so this is real state, not decoration: a clock while it sends, one
 * tick once the row is in the database, two grey ticks once everyone else's
 * app has received it, two blue ticks once everyone else has read it.
 */
function DeliveryTicks({ state }: { state: DeliveryState | undefined }) {
  if (!state) return null;
  if (state === "sending") {
    return <Clock className="h-3 w-3" aria-label="Sending" />;
  }
  if (state === "failed") {
    return <AlertCircle className="h-3 w-3 text-destructive" aria-label="Not sent" />;
  }
  const label = state === "read" ? "Read" : state === "delivered" ? "Delivered" : "Sent";
  const Icon = state === "sent" ? Check : CheckCheck;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <motion.span
          key={state}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={transition.spring}
          className="inline-flex"
        >
          <Icon
            className={cn("h-3.5 w-3.5", state === "read" && "text-[hsl(var(--chat-tick))]")}
            aria-label={label}
          />
        </motion.span>
      </TooltipTrigger>
      <TooltipContent side="top">{label}</TooltipContent>
    </Tooltip>
  );
}

interface ReactionGroup {
  emoji: string;
  count: number;
  mine: boolean;
}

function groupReactions(m: ChatMessage, uid: string | undefined): ReactionGroup[] {
  const map = new Map<string, ReactionGroup>();
  for (const r of m.message_reactions ?? []) {
    const g = map.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false };
    g.count += 1;
    if (r.user_id === uid) g.mine = true;
    map.set(r.emoji, g);
  }
  // Quick reactions keep their palette order so the row doesn't reshuffle as
  // counts change; anything picked out of the full picker sorts after them.
  const rank = (e: string) => {
    const i = (QUICK_REACTIONS as readonly string[]).indexOf(e);
    return i === -1 ? QUICK_REACTIONS.length : i;
  };
  return [...map.values()].sort((a, b) => rank(a.emoji) - rank(b.emoji));
}

/**
 * Renders `@name` runs as accent-coloured text.
 *
 * The mention *targets* are the stored `mentions` uuids — this only styles the
 * text so the reader can see one happened. It is deliberately not a lookup that
 * could disagree with the stored ids: if someone renames themselves, the old
 * text stays and the notification still went to the right person.
 */
function MentionText({
  body,
  mentions,
  people,
  onOwnBubble,
}: {
  body: string;
  mentions: string[];
  people: PersonMap;
  /** Kept for callers; own messages are a light tint now, so one style serves both. */
  onOwnBubble: boolean;
}) {
  void onOwnBubble;
  const names = useMemo(() => {
    const set = new Set<string>();
    for (const id of mentions ?? []) {
      const n = people[id];
      if (n) set.add(displayName(n).toLowerCase());
    }
    return set;
  }, [mentions, people]);

  if (names.size === 0) return <>{body}</>;

  // Split on exactly the mentioned names, longest first, so the highlight
  // covers "@Ravi Sharma" and stops there instead of running on into the
  // sentence after it.
  const escaped = [...names]
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = body.split(new RegExp(`(@(?:${escaped.join("|")}))(?![\\w])`, "gi"));
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="rounded px-0.5 font-medium bg-primary/10 text-primary">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

/**
 * One attachment.
 *
 * The bucket is private, so there is no public URL: a signed one is minted on
 * demand and lasts an hour. Images render inline once that URL resolves;
 * everything else is a chip with its real filename and size, which is what a
 * reader needs to decide whether to open it.
 */
function Attachment({
  attachment,
  onOwnBubble,
}: {
  attachment: MessageAttachment;
  onOwnBubble: boolean;
}) {
  const { data: url, isLoading } = useAttachmentUrl(attachment.storage_path);
  const isImage = attachment.mime_type.startsWith("image/");
  const isAudio = attachment.mime_type.startsWith("audio/");

  if (isAudio) {
    return (
      <div className="flex min-w-[15rem] items-center gap-2 py-0.5">
        {url ? (
          <audio
            controls
            preload="metadata"
            src={url}
            aria-label={/^voice-/.test(attachment.file_name) ? "Voice message" : attachment.file_name}
            className="h-9 w-full max-w-[18rem]"
          />
        ) : (
          <span className="text-xs text-muted-foreground">
            {isLoading ? "Loading voice message…" : "Voice message unavailable"}
          </span>
        )}
      </div>
    );
  }

  if (isImage) {
    return (
      <a
        href={url ?? undefined}
        target="_blank"
        rel="noopener noreferrer"
        className="group/img block overflow-hidden rounded-2xl border border-border/40"
      >
        {url ? (
          <img
            src={url}
            alt={attachment.file_name}
            loading="lazy"
            className="max-h-80 w-auto max-w-full object-cover transition-transform duration-300 group-hover/img:scale-[1.02]"
          />
        ) : (
          <span className="flex h-36 w-52 items-center justify-center bg-muted/40 text-xs text-muted-foreground">
            {isLoading ? "Loading image…" : "Image unavailable"}
          </span>
        )}
      </a>
    );
  }

  return (
    <a
      href={url ?? undefined}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors",
        onOwnBubble
          ? "border-border/60 bg-background/50 hover:bg-background/80"
          : "border-border bg-muted/40 hover:bg-muted/70",
      )}
    >
      <span
        className={cn(
          "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
          "bg-card",
        )}
      >
        <FileText className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.8125rem] font-medium">
          {attachment.file_name}
        </span>
        <span className="block text-[0.6875rem] opacity-70">
          {fileSize(attachment.file_size)}
        </span>
      </span>
      <Download className="h-4 w-4 shrink-0 opacity-70" />
    </a>
  );
}
