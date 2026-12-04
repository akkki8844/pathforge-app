import { useState } from "react";
import {
  Archive,
  ArrowUpRight,
  BellOff,
  CheckCheck,
  ListTodo,
  Loader2,
  MessageCircle,
  Pin,
  Send,
  Undo2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import {
  actionChatId,
  canUndo,
  undoneLabel,
  undoPathbotAction,
  type PathbotDone,
} from "@/lib/comms/pathbot";

/**
 * Pathbot's text: paragraphs and "- " bullets, nothing more. Its replies are
 * kept short and plain on purpose, so a full markdown renderer would only be
 * a way for chat text to restyle the page.
 */
export function PathbotText({ text, className }: { text: string; className?: string }) {
  const blocks: React.ReactNode[] = [];
  let bullets: string[] = [];
  const flush = (key: string) => {
    if (!bullets.length) return;
    blocks.push(
      <ul key={key} className="ml-4 list-disc space-y-0.5 marker:text-muted-foreground">
        {bullets.map((b, i) => (
          <li key={i}>{b}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    const bullet = /^[-*\u2022]\s+(.*)$/.exec(line);
    if (bullet) {
      bullets.push(bullet[1]);
      return;
    }
    flush(`ul-${i}`);
    if (line) blocks.push(<p key={`p-${i}`}>{line}</p>);
  });
  flush("ul-end");
  return (
    <div className={cn("space-y-1.5 whitespace-pre-wrap break-words text-[0.9375rem] leading-[1.5]", className)}>
      {blocks}
    </div>
  );
}

const ICON: Record<PathbotDone["kind"], React.ComponentType<{ className?: string }>> = {
  send_message: Send,
  start_chat: MessageCircle,
  create_group: Users,
  create_task: ListTodo,
  pin_chat: Pin,
  mute_chat: BellOff,
  archive_chat: Archive,
  mark_read: CheckCheck,
  pin_message: Pin,
  open_chat: MessageCircle,
};

/**
 * What Pathbot did on this turn, one line each, with Open (for anything about
 * a chat) and Undo. Undo runs as the person, the same write they could make by
 * hand, and only the person who asked sees the buttons.
 */
export function ActionReceipts({
  actions,
  ownerId,
  onOpenChat,
  compact,
}: {
  actions: PathbotDone[];
  /** Who asked; only they can undo. */
  ownerId: string;
  onOpenChat?: (conversationId: string) => void;
  compact?: boolean;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [state, setState] = useState<Record<number, "busy" | "undone">>({});
  if (!actions.length) return null;
  const mine = !!user?.id && user.id === ownerId;

  const undo = async (a: PathbotDone, i: number) => {
    if (!user?.id) return;
    setState((s) => ({ ...s, [i]: "busy" }));
    try {
      await undoPathbotAction(a, user.id);
      setState((s) => ({ ...s, [i]: "undone" }));
      void qc.invalidateQueries({ queryKey: ["comms"] });
      void qc.invalidateQueries({ queryKey: ["routine"] });
    } catch (e) {
      setState((s) => {
        const next = { ...s };
        delete next[i];
        return next;
      });
      toast.error(e instanceof Error ? e.message : "Could not undo that.");
    }
  };

  return (
    <ul className={cn("mt-2 space-y-1", compact && "mt-1.5")} aria-label="What Pathbot did">
      {actions.map((a, i) => {
        const Icon = ICON[a.kind] ?? CheckCheck;
        const chatId = actionChatId(a);
        const st = state[i];
        return (
          <li
            key={i}
            className={cn(
              "flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-[0.8125rem]",
              st === "undone" && "opacity-60",
            )}
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-border text-muted-foreground">
              <Icon className="h-3.5 w-3.5" />
            </span>
            <span className={cn("min-w-0 flex-1 truncate", st === "undone" && "line-through")}>
              {st === "undone" ? undoneLabel(a) : a.label}
            </span>
            {chatId && onOpenChat && a.kind !== "create_task" && st !== "undone" && (
              <button
                type="button"
                onClick={() => onOpenChat(chatId)}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-2 py-0.5 text-xs font-medium text-primary hover:bg-accent"
              >
                Open <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
            {mine && canUndo(a) && st !== "undone" && (
              <button
                type="button"
                onClick={() => void undo(a, i)}
                disabled={st === "busy"}
                aria-label={`Undo: ${a.label}`}
                className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-60"
              >
                {st === "busy" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Undo2 className="h-3 w-3" />}
                Undo
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Pathbot thinking: three dots in its bubble. */
export function PathbotTyping({ label = "Pathbot is typing" }: { label?: string }) {
  return (
    <span role="status" aria-label={label} className="inline-flex items-center gap-1 py-1">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/70 motion-reduce:animate-none"
          style={{ animationDelay: `${i * 140}ms` }}
        />
      ))}
    </span>
  );
}
