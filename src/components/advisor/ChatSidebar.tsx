import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Archive, ArrowLeft, MessageCircle, MoreHorizontal, PanelLeftClose, Pencil, RotateCcw, Search, SquarePen, Trash2, X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { useUsage } from "@/contexts/UsageContext";
import { SPRING_SNAPPY } from "@/components/landing/motion";
import type { ConversationGroup } from "@/hooks/useAdvisorHistory";

/**
 * The advisor's sidebar: your past chats, drawn as the chat list in the
 * landing page's laptop. New chat is a raised white key, the groups are small
 * capitals, each chat has a speech mark, and the open one sits on a white
 * card that slides from row to row. Your name and what is left of your
 * allowance sit at the foot.
 *
 * It used to be a workspace - Library, Skills, Plugins, Commands, Projects,
 * Archived, Settings and an account card - stacked around the chat list, so
 * the one thing a student comes to the sidebar for was the band that got
 * squeezed. Now it is a New chat button, a search box and the list, grouped
 * by when you last talked.
 *
 * Desktop: docked at 264px, and hidden entirely (not shrunk to an icon rail)
 * from the toggle in its header or the chat's top bar. The inner column keeps
 * its width while the outer one animates, so nothing reflows mid-slide.
 * Phone: the same contents in a left drawer.
 */

const WIDTH = 264;
const ICON = { size: 16, strokeWidth: 1.75 } as const;

export interface ChatSidebarProps {
  conversations: ConversationGroup[];
  archivedConversations: ConversationGroup[];
  currentConversationId: string | null;
  onNewChat: () => void;
  onSelect: (conv: ConversationGroup) => void;
  onRename: (conversationId: string, name: string) => void;
  onDelete: (conversationId: string) => void;
  onArchive: (conversationId: string, archived: boolean) => void;
  /** Desktop: docked or hidden. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Phone drawer. */
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
}

/** When a conversation was last active: its newest message, not its first. */
function lastActive(c: ConversationGroup): number {
  const last = c.messages[c.messages.length - 1]?.timestamp ?? c.created_at;
  const t = new Date(last).getTime();
  return Number.isFinite(t) ? t : 0;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Today, Yesterday, Previous 7 days, Previous 30 days, then by month. */
function groupByDate(list: ConversationGroup[]): { label: string; items: ConversationGroup[] }[] {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const DAY = 86_400_000;
  const groups = new Map<string, ConversationGroup[]>();
  const sorted = [...list].sort((a, b) => lastActive(b) - lastActive(a));
  for (const c of sorted) {
    const t = lastActive(c);
    let label: string;
    if (t >= today) label = "Today";
    else if (t >= today - DAY) label = "Yesterday";
    else if (t >= today - 7 * DAY) label = "Previous 7 days";
    else if (t >= today - 30 * DAY) label = "Previous 30 days";
    else {
      const d = new Date(t);
      label = d.getFullYear() === now.getFullYear() ? MONTHS[d.getMonth()] : `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    }
    const bucket = groups.get(label);
    if (bucket) bucket.push(c);
    else groups.set(label, [c]);
  }
  return [...groups].map(([label, items]) => ({ label, items }));
}

function matches(c: ConversationGroup, q: string): boolean {
  if (c.name.toLowerCase().includes(q)) return true;
  return c.messages.some((m) => m.text.toLowerCase().includes(q));
}

function ChatRow({
  conv,
  active,
  archived,
  onSelect,
  onRename,
  onAskDelete,
  onArchive,
}: {
  conv: ConversationGroup;
  active: boolean;
  archived: boolean;
  onSelect: () => void;
  onRename: (name: string) => void;
  onAskDelete: () => void;
  onArchive: (archived: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(conv.name);
  const [menuOpen, setMenuOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) return;
    // After the menu has finished returning focus to its trigger.
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(id);
  }, [editing]);

  const commit = () => {
    const name = draft.trim();
    setEditing(false);
    if (name && name !== conv.name) onRename(name);
    else setDraft(conv.name);
  };

  if (editing) {
    return (
      <div className="flex h-9 items-center rounded-lg bg-[hsl(var(--adv-field))] px-2 ring-1 ring-[hsl(var(--adv-accent)/0.5)]">
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") {
              setDraft(conv.name);
              setEditing(false);
            }
          }}
          aria-label="Chat name"
          maxLength={80}
          className="min-w-0 flex-1 bg-transparent px-0.5 text-[13.5px] text-[hsl(var(--adv-ink))] outline-none"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "group/row relative flex h-9 items-center rounded-[10px] transition-colors duration-100",
        active
          ? "text-[hsl(var(--adv-ink))]"
          : "text-[hsl(var(--adv-ink-2))] hover:bg-[hsl(var(--adv-ink)/0.04)] hover:text-[hsl(var(--adv-ink))]",
        menuOpen && !active && "bg-[hsl(var(--adv-ink)/0.04)]",
      )}
    >
      {active && (
        <motion.span
          layoutId="adv-side-on"
          transition={SPRING_SNAPPY}
          aria-hidden
          className="absolute inset-0 rounded-[10px] bg-[hsl(var(--adv-field))] shadow-[0_0_0_1px_hsl(var(--adv-ink)/0.06),0_2px_6px_-3px_hsl(var(--adv-shadow)/0.3)]"
        />
      )}
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? "page" : undefined}
        title={conv.name}
        className="relative flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-[10px] pl-2.5 pr-8 text-left text-[13.5px] leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--adv-accent))]"
      >
        <MessageCircle
          aria-hidden
          size={15}
          strokeWidth={2}
          className={cn("shrink-0", active ? "text-[hsl(var(--adv-accent))]" : "text-[hsl(var(--adv-ink-3))]")}
        />
        <span className={cn("min-w-0 flex-1 truncate", active && "font-semibold")}>{conv.name}</span>
      </button>
      <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Options for ${conv.name}`}
            className={cn(
              "absolute right-1 flex h-7 w-7 items-center justify-center rounded-md text-[hsl(var(--adv-ink-3))] transition-opacity duration-100 hover:text-[hsl(var(--adv-ink))] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]",
              active || menuOpen ? "opacity-100" : "opacity-0 group-hover/row:opacity-100 max-md:opacity-100",
            )}
          >
            <MoreHorizontal {...ICON} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="right" sideOffset={6} className="advisor-shell w-44 rounded-xl p-1">
          {archived ? (
            <DropdownMenuItem onSelect={() => onArchive(false)} className="gap-2.5 rounded-lg py-2 text-[13px]">
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} /> Restore
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onSelect={() => {
                setDraft(conv.name);
                setEditing(true);
              }}
              className="gap-2.5 rounded-lg py-2 text-[13px]"
            >
              <Pencil className="h-4 w-4" strokeWidth={1.75} /> Rename
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={onAskDelete}
            className="gap-2.5 rounded-lg py-2 text-[13px] text-destructive focus:bg-destructive/10 focus:text-destructive"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/**
 * Who is signed in and how much of the allowance is left, as at the foot of
 * the landing page's chat list. The bar is the real allowance, not a mock-up.
 */
function AccountCard() {
  const { profile, onboardingData } = useAuth();
  const { unlimited, percentRemaining, periodLabel, usageData, loading } = useUsage();
  const name = (profile?.full_name || "").trim();
  const first = name.split(/\s+/)[0] || "";
  const grade = (onboardingData?.grade || "").trim();
  const left = Math.max(0, Math.min(100, Math.round(percentRemaining)));
  const known = !loading && (unlimited || !!usageData);
  const when = periodLabel === "monthly" ? "this month" : "today";

  return (
    <div className="shrink-0 p-3 pt-1">
      <div className="flex items-center gap-2.5 rounded-[12px] bg-[hsl(var(--adv-field))] px-2.5 py-2 shadow-[0_0_0_1px_hsl(var(--adv-ink)/0.06)]">
        <span
          aria-hidden
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--adv-ink))] text-[13px] font-semibold text-[hsl(var(--adv-canvas))]"
        >
          {(first[0] || "Y").toUpperCase()}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[13px] font-semibold text-[hsl(var(--adv-ink))]">
            {first || "You"}
            {grade && <span className="font-normal text-[hsl(var(--adv-ink-3))]">{` \u00b7 ${grade}`}</span>}
          </p>
          {known && (
            <div className="mt-1 flex items-center gap-2">
              {!unlimited && (
                <span
                  role="meter"
                  aria-label="Allowance left"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={left}
                  className="h-1 w-14 shrink-0 overflow-hidden rounded-full bg-[hsl(var(--adv-active))]"
                >
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      left > 20 ? "bg-[hsl(var(--adv-ok))]" : "bg-destructive",
                    )}
                    style={{ width: `${left}%` }}
                  />
                </span>
              )}
              <span className="truncate text-[11.5px] text-[hsl(var(--adv-ink-3))]">
                {unlimited ? "Unlimited messages" : `${left}% left ${when}`}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SidebarBody({
  props,
  where,
  onClose,
  afterAction,
}: {
  props: ChatSidebarProps;
  /** Which copy of the list this is; each keeps its own sliding card. */
  where: "dock" | "drawer";
  /** Hides the sidebar (desktop) or closes the drawer (phone). */
  onClose: () => void;
  /** Runs after picking a chat or starting one; closes the phone drawer. */
  afterAction?: () => void;
}) {
  const { conversations, archivedConversations, currentConversationId } = props;
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ConversationGroup | null>(null);
  const reduce = useReducedMotion();

  const q = query.trim().toLowerCase();
  const source = showArchived ? archivedConversations : conversations;
  const filtered = useMemo(() => (q ? source.filter((c) => matches(c, q)) : source), [source, q]);
  const groups = useMemo(() => groupByDate(filtered), [filtered]);

  // Nothing left in the archive: go back rather than sit on an empty view.
  useEffect(() => {
    if (showArchived && archivedConversations.length === 0) setShowArchived(false);
  }, [showArchived, archivedConversations.length]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2 pl-4 pr-2">
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em] text-[hsl(var(--adv-ink))]">
          Chats
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sidebar"
          title="Close sidebar"
          className="aq-btn flex h-8 w-8 items-center justify-center rounded-full text-[hsl(var(--adv-ink-3))] transition-colors hover:bg-[hsl(var(--adv-hover))] hover:text-[hsl(var(--adv-ink))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
        >
          <PanelLeftClose {...ICON} />
        </button>
      </div>

      <div className="shrink-0 space-y-1.5 px-3 pb-2">
        <button
          type="button"
          onClick={() => {
            props.onNewChat();
            afterAction?.();
          }}
          className="flex h-9 w-full items-center gap-2.5 rounded-[10px] bg-[hsl(var(--adv-field))] px-2.5 text-[13.5px] font-semibold text-[hsl(var(--adv-ink))] shadow-[0_0_0_1px_hsl(var(--adv-ink)/0.06),0_2px_6px_-3px_hsl(var(--adv-shadow)/0.3)] transition-[background-color,box-shadow] duration-100 hover:bg-[hsl(var(--adv-hover))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--adv-accent))]"
        >
          <SquarePen {...ICON} />
          New chat
        </button>
        <label className="flex h-9 items-center gap-2.5 rounded-[10px] px-2.5 text-[hsl(var(--adv-ink-3))] transition-colors focus-within:bg-[hsl(var(--adv-ink)/0.04)] focus-within:text-[hsl(var(--adv-ink))] hover:bg-[hsl(var(--adv-ink)/0.04)]">
          <Search {...ICON} className="shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                setQuery("");
              }
            }}
            placeholder={showArchived ? "Search archived" : "Search chats"}
            aria-label="Search chats"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-[hsl(var(--adv-ink))] outline-none placeholder:text-[hsl(var(--adv-ink-3))]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="aq-btn -mr-1 flex h-6 w-6 items-center justify-center rounded-full hover:bg-[hsl(var(--adv-active))]"
            >
              <X size={14} strokeWidth={1.75} />
            </button>
          )}
        </label>
      </div>

      <nav aria-label="Chats" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 [scrollbar-width:thin]">
        {showArchived && (
          <button
            type="button"
            onClick={() => setShowArchived(false)}
            className="aq-btn mb-1 mt-1 flex h-8 items-center gap-2 rounded-full px-2.5 text-[13px] font-medium text-[hsl(var(--adv-ink-2))] transition-colors hover:bg-[hsl(var(--adv-hover))] hover:text-[hsl(var(--adv-ink))]"
          >
            <ArrowLeft size={15} strokeWidth={1.75} /> Back to chats
          </button>
        )}
        <LayoutGroup id={`adv-side-${where}`}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={showArchived ? "archived" : "chats"}
            initial={reduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.12 }}
          >
            {groups.length === 0 ? (
              <p className="px-2.5 pt-6 text-[13px] leading-relaxed text-[hsl(var(--adv-ink-3))]">
                {q
                  ? `No chats match "${query.trim()}".`
                  : "Your conversations will show up here."}
              </p>
            ) : (
              groups.map((g) => (
                <section key={g.label} aria-label={g.label} className="pt-4 first:pt-2">
                  <h3 className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[hsl(var(--adv-ink-3))]">
                    {g.label}
                  </h3>
                  <ul className="space-y-0.5">
                    {g.items.map((c) => (
                      <li key={c.conversation_id}>
                        <ChatRow
                          conv={c}
                          active={c.conversation_id === currentConversationId}
                          archived={showArchived}
                          onSelect={() => {
                            props.onSelect(c);
                            afterAction?.();
                          }}
                          onRename={(name) => props.onRename(c.conversation_id, name)}
                          onAskDelete={() => setPendingDelete(c)}
                          onArchive={(a) => props.onArchive(c.conversation_id, a)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))
            )}
          </motion.div>
        </AnimatePresence>
        </LayoutGroup>
      </nav>

      {/* Chats archived before the archive left the menu stay reachable. The
          row only exists for someone who has any. */}
      {!showArchived && archivedConversations.length > 0 && (
        <div className="shrink-0 border-t border-[hsl(var(--adv-line))] px-3 py-2">
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setShowArchived(true);
            }}
            className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-[hsl(var(--adv-ink-3))] transition-colors hover:bg-[hsl(var(--adv-hover))] hover:text-[hsl(var(--adv-ink))]"
          >
            <Archive size={15} strokeWidth={1.75} />
            <span className="flex-1 text-left">Archived chats</span>
            <span className="tabular-nums">{archivedConversations.length}</span>
          </button>
        </div>
      )}

      <AccountCard />

      <AlertDialog open={!!pendingDelete} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent className="advisor-shell max-w-sm rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[17px] tracking-[-0.01em]">Delete this chat?</AlertDialogTitle>
            <AlertDialogDescription className="text-[13.5px] leading-relaxed">
              "{pendingDelete?.name}" will be deleted for good. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-lg">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (pendingDelete) props.onDelete(pendingDelete.conversation_id);
                setPendingDelete(null);
              }}
              className="rounded-lg bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function ChatSidebar(props: ChatSidebarProps) {
  const { open, onOpenChange, mobileOpen, onMobileOpenChange } = props;
  const reduce = useReducedMotion();
  // A hidden sidebar's rows must leave the tab order. React 18 has no `inert`
  // prop, so it is set on the element directly.
  const asideRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (asideRef.current) asideRef.current.inert = !open;
  }, [open]);

  return (
    <>
      <Sheet open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <SheetContent
          side="left"
          className="advisor-shell w-[86vw] max-w-[300px] border-r border-[hsl(var(--adv-line))] bg-[hsl(var(--adv-rail))] p-0 md:hidden [&>button]:hidden"
        >
          <SheetTitle className="sr-only">Chats</SheetTitle>
          <SidebarBody
            props={props}
            where="drawer"
            onClose={() => onMobileOpenChange(false)}
            afterAction={() => onMobileOpenChange(false)}
          />
        </SheetContent>
      </Sheet>

      <motion.aside
        initial={false}
        animate={{ width: open ? WIDTH : 0 }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 42, mass: 0.9 }}
        ref={asideRef}
        aria-hidden={!open}
        className={cn(
          "hidden shrink-0 overflow-hidden bg-[hsl(var(--adv-rail))] md:block",
          open && "border-r border-[hsl(var(--adv-line))]",
        )}
      >
        <div style={{ width: WIDTH }} className="h-full">
          <SidebarBody props={props} where="dock" onClose={() => onOpenChange(false)} />
        </div>
      </motion.aside>
    </>
  );
}
