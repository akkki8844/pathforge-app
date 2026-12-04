import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { ArrowLeft, ChevronDown, Copy, Loader2, MoreVertical, Send, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { badgeVariants } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import type { usePathbotChat } from "@/hooks/comms/usePathbot";
import { PATHBOT_STARTERS } from "@/lib/comms/pathbot";
import { crossesDay, dayLabel, messageTime } from "@/lib/comms/format";
import { transition } from "@/lib/motion";
import { PathbotAvatar } from "./PathbotAvatar";
import { ActionReceipts, PathbotText, PathbotTyping } from "./PathbotParts";

/**
 * The person's own chat with Pathbot, pinned at the top of the chat list.
 *
 * It looks like any other chat on purpose: Pathbot is a contact you message,
 * not a tool you open. Ask it something and it answers; ask it to do
 * something ("tell Maya I'll be late", "add a task to finish my essay on
 * Friday", "mute the robotics group") and it does it and says what it did,
 * each with an Undo.
 */
export function PathbotChat({
  bot,
  onBack,
  showBackButton,
  onOpenChat,
}: {
  /** The page owns the hook, so the chat list row sees the same turns. */
  bot: ReturnType<typeof usePathbotChat>;
  onBack: () => void;
  showBackButton: boolean;
  onOpenChat: (conversationId: string) => void;
}) {
  const { entries, isLoading, ask, clear, removeOne, thinking } = bot;
  const [text, setText] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const reduced = useReducedMotion();
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Newest at the bottom, always: this chat is short and every turn matters.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length, thinking]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const send = (value: string) => {
    const v = value.trim();
    if (!v || thinking) return;
    ask.mutate(v);
    setText("");
  };

  const isTouch =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  return (
    <div className="flex h-full min-h-0 flex-col" data-pathbot>
      <header className="flex shrink-0 items-center gap-3 border-b border-border bg-background px-3 py-2.5 sm:px-4">
        {showBackButton && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onBack}
            aria-label="Back to chats"
            className="-ml-1 h-9 w-9 shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
        )}
        <PathbotAvatar className="size-10" />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 truncate text-[0.975rem] font-semibold tracking-tight text-foreground">
            Pathbot
            <span className={cn(badgeVariants({ variant: "secondary" }), "rounded-md px-1.5 py-0 text-[0.625rem] font-medium")}>
              AI
            </span>
          </h2>
          <p className="truncate text-xs text-muted-foreground">
            {thinking ? "typing\u2026" : "Your assistant. Ask, or tell it what to do."}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Pathbot options"
              className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem
              disabled={entries.length === 0}
              onSelect={() => setConfirmClear(true)}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="mr-2 h-4 w-4" /> Clear chat
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div ref={scrollRef} className="chat-wall min-h-0 flex-1 overflow-y-auto px-3 py-5 sm:px-6">
        <div className="mx-auto flex w-full max-w-[52rem] flex-col">
          {isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : entries.length === 0 ? (
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={transition.base}
              className="mx-auto mt-4 w-full max-w-md rounded-lg border border-border bg-card p-6 text-left shadow-sm"
            >
              <PathbotAvatar className="size-10" />
              <h3 className="mt-4 text-base font-semibold tracking-tight text-foreground">Hi, I'm Pathbot</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                I live in your chats. Ask me anything, or tell me what to do: I can message people,
                start chats and groups, add tasks to your planner, and pin, mute or archive chats.
                In any chat, type <span className="font-medium text-foreground">@Pathbot</span> and
                I'll answer there.
              </p>
              <div className="mt-5 flex flex-wrap gap-1.5">
                {PATHBOT_STARTERS.map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    onClick={() => {
                      // Starters that need a name finish in the box.
                      if (/\s$/.test(s.prompt)) {
                        setText(s.prompt);
                        requestAnimationFrame(() => inputRef.current?.focus());
                      } else send(s.prompt);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground shadow-sm transition-colors hover:bg-accent active:scale-[0.98]"
                  >
                    <Sparkles className="h-3 w-3" />
                    {s.label}
                  </button>
                ))}
              </div>
            </motion.div>
          ) : (
            <AnimatePresence initial={false}>
              {entries.map((e, i) => {
                const prev = entries[i - 1];
                const mine = e.role === "user";
                const newDay = crossesDay(prev?.created_at, e.created_at);
                return (
                  <motion.div
                    key={e.id}
                    initial={reduced ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={transition.base}
                    className={cn(prev && prev.role === e.role && !newDay ? "mt-1" : "mt-3")}
                  >
                    {newDay && (
                      <div className="my-3 flex justify-center">
                        <span className="rounded-md border border-border bg-background px-2.5 py-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                          {dayLabel(e.created_at)}
                        </span>
                      </div>
                    )}
                    <div className={cn("group/msg flex items-start gap-1", mine ? "flex-row-reverse justify-start" : "justify-start")}>
                      <div
                        className={cn(
                          "max-w-[min(36rem,85%)] rounded-[1.05rem] px-3 pb-1.5 pt-2 border border-border/70",
                          mine
                            ? "rounded-tr-[0.3rem] bg-[hsl(var(--chat-out))] text-[hsl(var(--chat-out-ink))]"
                            : "rounded-tl-[0.3rem] bg-[hsl(var(--chat-in))] text-foreground",
                          e.pending && "opacity-70",
                        )}
                      >
                        {mine ? (
                          <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-[1.5]">{e.body}</p>
                        ) : (
                          <>
                            <PathbotText text={e.body} />
                            <ActionReceipts actions={e.actions} ownerId={e.owner_id} onOpenChat={onOpenChat} />
                          </>
                        )}
                        <span className="mt-1 block text-right text-[0.625rem] tabular-nums text-muted-foreground">
                          {e.pending ? "sending\u2026" : messageTime(e.created_at)}
                          {e.local && " \u00b7 on this device"}
                        </span>
                      </div>
                      {!e.pending && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Message actions"
                              className="mt-1 h-7 w-7 shrink-0 text-muted-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover/msg:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100"
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align={mine ? "end" : "start"} className="w-44">
                            <DropdownMenuItem
                              onSelect={() => {
                                void navigator.clipboard.writeText(e.body);
                                toast.success("Copied");
                              }}
                            >
                              <Copy className="mr-2 h-4 w-4" /> Copy text
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onSelect={() => removeOne.mutate(e)}
                            >
                              <Trash2 className="mr-2 h-4 w-4" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}

          {thinking && (
            <div className="mt-3 flex justify-start">
              <span className="rounded-[1.05rem] rounded-tl-[0.3rem] bg-[hsl(var(--chat-in))] px-4 py-2 border border-border/70">
                <PathbotTyping />
              </span>
            </div>
          )}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="shrink-0 border-t border-border bg-background px-3 py-3 sm:px-4"
      >
        <div className="mx-auto flex w-full max-w-[52rem] items-end gap-1 rounded-lg border border-input bg-background p-1.5 shadow-sm transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20">
          <div className="flex min-w-0 flex-1 items-end px-1.5">
            <Textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !isTouch) {
                  e.preventDefault();
                  send(text);
                }
              }}
              rows={1}
              maxLength={1500}
              placeholder="Ask Pathbot or tell it what to do"
              aria-label="Message Pathbot"
              className="min-h-[36px] resize-none rounded-none border-0 bg-transparent px-1 py-2 text-[0.9375rem] shadow-none placeholder:text-muted-foreground focus-visible:ring-0"
            style={{ boxShadow: "none" }}
            />
          </div>
          <button
            type="submit"
            disabled={!text.trim() || thinking}
            aria-label="Send to Pathbot"
            className={cn(
              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors active:scale-[0.98]",
              text.trim() && !thinking
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "cursor-not-allowed bg-muted text-muted-foreground",
            )}
          >
            {thinking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
      </form>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear your chat with Pathbot?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the conversation for good. Anything Pathbot already did (messages sent,
              tasks added) stays as it is.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                clear.mutate();
                setConfirmClear(false);
              }}
            >
              Clear chat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
