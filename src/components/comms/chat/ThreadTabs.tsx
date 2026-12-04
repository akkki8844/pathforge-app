import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { FileText, FileImage, File as FileIcon, Paperclip, Pin, PinOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { transition } from "@/lib/motion";
import { displayName, type PersonMap } from "@/hooks/comms/usePeople";
import type { ChatMessage } from "@/hooks/comms/useMessages";
import { fileSize, listTimestamp, preview } from "@/lib/comms/format";
import { PersonAvatar } from "./PersonAvatar";

export type ThreadTab = "chat" | "pinned" | "files";

/**
 * Teams-style tabs under the conversation header: Chat, then the pinned
 * messages and the files shared in it. The active tab is underlined by one
 * marker that slides between them.
 */
export function ThreadTabs({
  tab,
  onChange,
  pinnedCount,
  fileCount,
}: {
  tab: ThreadTab;
  onChange: (tab: ThreadTab) => void;
  pinnedCount: number;
  fileCount: number;
}) {
  const reduced = useReducedMotion();
  const tabs: { id: ThreadTab; label: string; count?: number }[] = [
    { id: "chat", label: "Chat" },
    { id: "pinned", label: "Pinned", count: pinnedCount },
    { id: "files", label: "Files", count: fileCount },
  ];
  return (
    <div
      role="tablist"
      aria-label="Conversation views"
      className="flex shrink-0 items-end gap-5 border-b border-border/60 bg-card/90 px-4 backdrop-blur-md sm:px-6"
    >
      {tabs.map((t) => {
        const active = t.id === tab;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={cn(
              "relative inline-flex items-center gap-1.5 pb-2 pt-1.5 text-[0.8125rem] outline-none transition-colors focus-visible:text-foreground",
              active ? "font-semibold text-foreground" : "font-medium text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {!!t.count && (
              <span className="rounded-full bg-muted px-1.5 text-[0.625rem] font-semibold tabular-nums text-muted-foreground">
                {t.count}
              </span>
            )}
            {active && (
              <motion.span
                layoutId="thread-tab-underline"
                transition={reduced ? { duration: 0 } : transition.spring}
                className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-accent"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

interface FileEntry {
  id: string;
  name: string;
  mime: string;
  size: number;
  message: ChatMessage;
}

export function filesIn(messages: ChatMessage[]): FileEntry[] {
  const out: FileEntry[] = [];
  for (const m of messages) {
    if (m.deleted_at) continue;
    for (const a of m.message_attachments ?? []) {
      out.push({ id: a.id, name: a.file_name, mime: a.mime_type, size: a.file_size, message: m });
    }
  }
  return out.reverse();
}

function FileGlyph({ mime }: { mime: string }) {
  const Icon = mime.startsWith("image/") ? FileImage : mime.includes("pdf") || mime.startsWith("text/") ? FileText : FileIcon;
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-accent/[0.1] text-accent">
      <Icon className="h-4 w-4" />
    </span>
  );
}

/**
 * The Pinned and Files views. Laid over the message list rather than in place
 * of it, so going back to Chat keeps the reader exactly where they were.
 * Choosing an item goes back to Chat and jumps to the message it came from.
 */
export function ThreadShelf({
  tab,
  pinned,
  files,
  people,
  currentUserId,
  partial,
  onOpen,
  onUnpin,
}: {
  tab: ThreadTab;
  pinned: ChatMessage[];
  files: FileEntry[];
  people: PersonMap;
  currentUserId: string | undefined;
  /** Older messages are not loaded yet, so the files list may be incomplete. */
  partial: boolean;
  onOpen: (messageId: string) => void;
  onUnpin: (messageId: string) => void;
}) {
  const reduced = useReducedMotion();
  const who = (id: string) => (id === currentUserId ? "You" : displayName(people[id]));

  const list =
    tab === "pinned" ? (
      pinned.length === 0 ? (
        <Empty icon={Pin} title="Nothing pinned yet" text="Pin a message from its menu and it will be kept here for everyone." />
      ) : (
        pinned.map((m, i) => (
          <motion.li
            key={m.id}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...transition.base, delay: reduced ? 0 : Math.min(i * 0.03, 0.2) }}
            className="group flex items-start gap-3 rounded-lg border border-border/60 bg-card px-3.5 py-3 transition-colors hover:border-accent/40"
          >
            <PersonAvatar person={people[m.sender_id]} size="sm" />
            <button type="button" onClick={() => onOpen(m.id)} className="min-w-0 flex-1 text-left">
              <span className="flex items-baseline gap-2 text-xs">
                <span className="font-semibold text-foreground/90">{who(m.sender_id)}</span>
                <span className="tabular-nums text-muted-foreground">{listTimestamp(m.created_at)}</span>
              </span>
              <span className="mt-0.5 line-clamp-3 block text-sm text-foreground">
                {preview(m.body, 280) || "Attachment"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onUnpin(m.id)}
              aria-label="Unpin this message"
              className="shrink-0 rounded-full p-1.5 text-muted-foreground opacity-70 transition hover:bg-muted hover:text-foreground group-hover:opacity-100"
            >
              <PinOff className="h-3.5 w-3.5" />
            </button>
          </motion.li>
        ))
      )
    ) : files.length === 0 ? (
      <Empty
        icon={Paperclip}
        title="No files yet"
        text={partial ? "No files in the messages loaded so far." : "Files shared in this chat will be listed here."}
      />
    ) : (
      files.map((f, i) => (
        <motion.li
          key={f.id}
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...transition.base, delay: reduced ? 0 : Math.min(i * 0.03, 0.2) }}
        >
          <button
            type="button"
            onClick={() => onOpen(f.message.id)}
            className="aq-row flex w-full items-center gap-3 rounded-xl border border-border/60 bg-card px-3.5 py-2.5 text-left transition-colors hover:border-accent/40"
          >
            <FileGlyph mime={f.mime} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">{f.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {who(f.message.sender_id)} · {listTimestamp(f.message.created_at)} · {fileSize(f.size)}
              </span>
            </span>
          </button>
        </motion.li>
      ))
    );

  return (
    <AnimatePresence>
      {tab !== "chat" && (
        <motion.div
          key={tab}
          role="tabpanel"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduced ? undefined : { opacity: 0 }}
          transition={transition.fast}
          className="absolute inset-0 z-20 overflow-y-auto bg-card"
        >
          {/* The canvas wash is translucent, so it sits on an opaque card or the chat would show through. */}
          <div className="min-h-full bg-chat-canvas px-3 py-5 sm:px-7 lg:px-10">
            <ul className="mx-auto max-w-2xl space-y-2">{list}</ul>
            {tab === "files" && partial && files.length > 0 && (
              <p className="mx-auto mt-4 max-w-2xl text-center text-xs text-muted-foreground">
                Showing files from the messages loaded so far. Scroll up in Chat to load older ones.
              </p>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Empty({ icon: Icon, title, text }: { icon: typeof Pin; title: string; text: string }) {
  return (
    <li className="flex flex-col items-center px-6 py-16 text-center">
      <span className="grid h-11 w-11 place-items-center rounded-xl border border-border bg-card text-muted-foreground">
        <Icon className="h-5 w-5" />
      </span>
      <p className="mt-3 text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-xs text-xs text-muted-foreground">{text}</p>
    </li>
  );
}
