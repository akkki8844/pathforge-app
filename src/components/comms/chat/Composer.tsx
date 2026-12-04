import { useEffect, useMemo, useRef, useState } from "react";
import { ImageIcon, Loader2, Mic, Paperclip, Send, Smile, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { transition } from "@/lib/motion";
import { EmojiPicker } from "./EmojiPicker";
import { PersonAvatar } from "./PersonAvatar";
import { PollComposerButton } from "./PollCard";
import { PathbotAvatar } from "@/components/comms/pathbot/PathbotAvatar";
import { fileSize } from "@/lib/comms/format";
import { displayName, type Person, type PersonMap } from "@/hooks/comms/usePeople";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TYPES, type ChatMessage } from "@/hooks/comms/useMessages";

interface SendPayload {
  body: string;
  mentions: string[];
  files: File[];
  replyToId: string | null;
  poll?: { question: string; allowMultiple: boolean; options: string[] } | null;
}

/**
 * The composer.
 *
 * Three things it has to get right, in order of how often they bite:
 *
 * - **Enter sends, Shift+Enter breaks the line** on a pointer device, but on a
 *   touch device Enter must insert a newline, because a phone keyboard's return
 *   key is the only way to write a second line and there is a visible Send
 *   button right there.
 * - **Mentions resolve to ids at send time**, not at render time. The `@name`
 *   text is just text; what gets stored is the matched uuid, so a later rename
 *   cannot break the link and notification fan-out never has to parse prose.
 * - **Files are validated here as well as in the mutation**, so an oversized
 *   file is rejected before the user waits through an upload that the bucket
 *   was always going to refuse.
 */
export function Composer({
  members,
  people,
  replyTo,
  onCancelReply,
  onSend,
  onTyping,
  isSending,
  disabled,
  placeholder = "Message",
  pathbot = false,
  seed,
  showHint = true,
}: {
  /** Ids of everyone in this conversation, for mention autocomplete. */
  members: string[];
  people: PersonMap;
  replyTo: ChatMessage | null;
  onCancelReply: () => void;
  onSend: (payload: SendPayload) => void;
  onTyping: () => void;
  isSending: boolean;
  disabled?: boolean;
  placeholder?: string;
  /** Offer @Pathbot first in the mention list (Pathbot answers in the chat). */
  pathbot?: boolean;
  /** Put this text in the box and focus it; a new nonce repeats it. */
  seed?: { text: string; nonce: number } | null;
  /** The keyboard hint line under the box. */
  showHint?: boolean;
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const candidates = useMemo<Candidate[]>(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    const list: Candidate[] = members
      .map((id) => people[id])
      .filter((p): p is Person => !!p)
      .filter(
        (p) =>
          q === "" || displayName(p).toLowerCase().includes(q),
      )
      .slice(0, 6);
    // Pathbot first, the way Meta AI heads WhatsApp's @ list.
    if (pathbot && "pathbot".startsWith(q.trim())) list.unshift(PATHBOT_CANDIDATE);
    return list;
  }, [mentionQuery, members, people, pathbot]);

  // Seeded text (the header's Pathbot button puts "@Pathbot " here).
  useEffect(() => {
    if (!seed) return;
    setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${seed.text}` : seed.text));
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      el?.focus();
      const end = el?.value.length ?? 0;
      el?.setSelectionRange(end, end);
    });
  }, [seed]);

  useEffect(() => setActiveIndex(0), [mentionQuery]);

  // Grow with the content, up to a ceiling — past that the thread above would
  // be squeezed out of view, which matters more than seeing the whole draft.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  useEffect(() => {
    if (replyTo) textareaRef.current?.focus();
  }, [replyTo]);

  const updateText = (value: string) => {
    setText(value);
    onTyping();
    const caret = textareaRef.current?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    // Only trigger at a word boundary, so an email address doesn't open the
    // mention list halfway through typing it.
    const match = /(?:^|\s)@([\w .'-]{0,40})$/.exec(before);
    setMentionQuery(match ? match[1] : null);
  };

  const applyMention = (person: Candidate) => {
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret);
    const after = text.slice(caret);
    const label = isPathbot(person) ? "Pathbot" : displayName(person);
    const replaced = before.replace(/@([\w .'-]{0,40})$/, `@${label} `);
    const next = replaced + after;
    setText(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = replaced.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  /** Match `@…` runs in the final text back to member ids. */
  const resolveMentions = (value: string): string[] => {
    const ids = new Set<string>();
    for (const id of members) {
      const p = people[id];
      if (!p) continue;
      const forms = [displayName(p)].filter(Boolean) as string[];
      for (const form of forms) {
        const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp(`(^|\\s)@${escaped}(\\b|$)`, "i").test(value)) {
          ids.add(id);
          break;
        }
      }
    }
    return [...ids];
  };

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const accepted: File[] = [];
    for (const f of Array.from(incoming)) {
      if (f.size > ATTACHMENT_MAX_BYTES) {
        toast.error(`${f.name} is larger than 25 MB.`);
        continue;
      }
      if (f.type && !ATTACHMENT_TYPES.includes(f.type)) {
        toast.error(`${f.name} is not a file type this chat accepts.`);
        continue;
      }
      accepted.push(f);
    }
    if (accepted.length) setFiles((prev) => [...prev, ...accepted].slice(0, 5));
  };

  const canSend = (text.trim().length > 0 || files.length > 0) && !isSending && !disabled;

  // -- Voice messages --------------------------------------------------------
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const keepRef = useRef(false);
  const [recording, setRecording] = useState(false);
  const [recordStart, setRecordStart] = useState(0);
  const [recordSecs, setRecordSecs] = useState(0);
  const canRecord =
    typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia;

  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => setRecordSecs(Math.floor((Date.now() - recordStart) / 1000)), 250);
    return () => window.clearInterval(t);
  }, [recording, recordStart]);

  // Leaving the chat mid-recording stops the microphone without sending.
  useEffect(
    () => () => {
      keepRef.current = false;
      const r = recorderRef.current;
      if (r && r.state !== "inactive") r.stop();
    },
    [],
  );

  const startRecording = async () => {
    if (!canRecord || disabled) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find(
        (t) => MediaRecorder.isTypeSupported?.(t),
      );
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      chunksRef.current = [];
      keepRef.current = false;
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        if (!keepRef.current) return;
        const mime = (rec.mimeType || type || "audio/webm").split(";")[0];
        const blob = new Blob(chunksRef.current, { type: mime });
        if (blob.size < 800) return;
        const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });
        onSend({ body: "", mentions: [], files: [file], replyToId: replyTo?.id ?? null });
        onCancelReply();
      };
      recorderRef.current = rec;
      rec.start();
      setRecordStart(Date.now());
      setRecordSecs(0);
      setRecording(true);
    } catch {
      toast.error("Pathforge can't use your microphone. Allow it in your browser to send voice messages.");
    }
  };

  const stopRecording = (keep: boolean) => {
    keepRef.current = keep;
    const r = recorderRef.current;
    if (r && r.state !== "inactive") r.stop();
    else setRecording(false);
  };

  const submit = () => {
    if (!canSend) return;
    onSend({
      body: text,
      mentions: resolveMentions(text),
      files,
      replyToId: replyTo?.id ?? null,
    });
    setText("");
    setFiles([]);
    setMentionQuery(null);
    onCancelReply();
  };

  const isTouch =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  const reduced = useReducedMotion();

  /**
   * Drop text in at the caret rather than appending it.
   *
   * Appending is what makes an emoji picker feel like a toy: you go back to fix
   * a word, pick a 🎉, and it lands at the end of the paragraph instead of
   * where you were looking.
   */
  const insertAtCaret = (value: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? start;
    const next = text.slice(0, start) + value + text.slice(end);
    setText(next);
    onTyping();
    requestAnimationFrame(() => {
      el?.focus();
      const pos = start + value.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  return (
    <div
      // Dropping a file on the composer is how every desktop messenger takes an
      // attachment, and it is the gesture people try first. `dragging` is
      // counted off `dragleave` on the container only, so moving the pointer
      // over a child element does not flicker the highlight off and on.
      onDragOver={(e) => {
        if (disabled) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setDragging(false);
      }}
      onDrop={(e) => {
        if (disabled) return;
        e.preventDefault();
        setDragging(false);
        addFiles(e.dataTransfer?.files ?? null);
      }}
      className={cn(
        "relative shrink-0 border-t border-border bg-background px-3 py-3 transition-colors sm:px-4",
        dragging && "bg-primary/[0.08]",
      )}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-background/90 text-sm font-medium text-primary">
          Drop to attach
        </div>
      )}
      {replyTo && (
        <div className="mx-auto mb-2 flex w-full max-w-[62rem] items-start gap-2 rounded-md border border-l-[3px] border-border border-l-primary bg-muted/50 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-primary">
              Replying to {displayName(people[replyTo.sender_id])}
            </p>
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
              {replyTo.deleted_at ? "Message deleted" : replyTo.body}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="rounded-md p-1 text-muted-foreground hover:bg-background hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {files.length > 0 && (
        <ul className="mx-auto mb-2 flex w-full max-w-[62rem] flex-wrap gap-1.5">
          {files.map((f, i) => (
            <li
              key={`${f.name}-${i}`}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-2 py-1 text-xs"
            >
              <span className="max-w-[160px] truncate">{f.name}</span>
              <span className="text-muted-foreground">{fileSize(f.size)}</span>
              <button
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}
                aria-label={`Remove ${f.name}`}
                className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative">
        {candidates.length > 0 && (
          <ul
            role="listbox"
            aria-label="Mention someone"
            className="absolute bottom-full left-0 z-20 mb-2 w-64 overflow-hidden rounded-md border border-border bg-popover p-1 shadow-md"
          >
            {candidates.map((p, i) => (
              <li key={isPathbot(p) ? "pathbot" : p.user_id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === activeIndex}
                  onMouseEnter={() => setActiveIndex(i)}
                  onClick={() => applyMention(p)}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm",
                    i === activeIndex ? "bg-accent text-accent-foreground" : "hover:bg-accent/60",
                  )}
                >
                  {isPathbot(p) ? (
                    <>
                      <PathbotAvatar className="size-6" />
                      <span className="min-w-0 flex-1 truncate">
                        Pathbot <span className="text-xs text-muted-foreground">AI assistant</span>
                      </span>
                    </>
                  ) : (
                    <>
                      <PersonAvatar person={p} size="xs" />
                      <span className="truncate">{displayName(p)}</span>
                    </>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mx-auto flex w-full max-w-[62rem] items-end gap-1 rounded-lg border border-input bg-background p-1.5 shadow-sm transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={ATTACHMENT_TYPES.join(",")}
            className="sr-only"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Insert an emoji"
                disabled={disabled}
                className="mb-0.5 h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
              >
                <Smile className="h-[1.15rem] w-[1.15rem]" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              side="top"
              align="start"
              className="w-auto p-0"
              onOpenAutoFocus={(e) => e.preventDefault()}
            >
              <EmojiPicker onPick={insertAtCaret} />
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Attach a file"
            disabled={disabled || files.length >= 5}
            onClick={() => fileInputRef.current?.click()}
            className="mb-0.5 h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
          >
            <Paperclip className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Attach an image"
            disabled={disabled || files.length >= 5}
            onClick={() => fileInputRef.current?.click()}
            className="mb-0.5 hidden h-9 w-9 shrink-0 sm:inline-flex text-muted-foreground hover:text-foreground"
          >
            <ImageIcon className="h-4 w-4" />
          </Button>
          <PollComposerButton
            disabled={disabled || isSending}
            onCreate={(poll) => {
              onSend({ body: "", mentions: [], files: [], replyToId: replyTo?.id ?? null, poll });
              onCancelReply();
            }}
          />

          <Textarea
            ref={textareaRef}
            aria-hidden={recording || undefined}
            value={text}
            onChange={(e) => updateText(e.target.value)}
            // A screenshot in the clipboard is an attachment, not text. Only
            // intercepted when the paste actually carries files, so pasting a
            // copied message still pastes as text.
            onPaste={(e) => {
              const files = e.clipboardData?.files;
              if (files && files.length > 0) {
                e.preventDefault();
                addFiles(files);
              }
            }}
            onKeyDown={(e) => {
              if (candidates.length > 0) {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActiveIndex((i) => (i + 1) % candidates.length);
                  return;
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActiveIndex((i) => (i - 1 + candidates.length) % candidates.length);
                  return;
                }
                if (e.key === "Enter" || e.key === "Tab") {
                  e.preventDefault();
                  applyMention(candidates[activeIndex]);
                  return;
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  setMentionQuery(null);
                  return;
                }
              }
              // Escape drops the reply you're attached to, the same as every
              // other client. Only reachable once the mention list has closed,
              // which is handled by the branch above.
              if (e.key === "Escape" && replyTo) {
                e.preventDefault();
                onCancelReply();
                return;
              }
              if (e.key === "Enter" && !e.shiftKey && !isTouch) {
                e.preventDefault();
                submit();
              }
            }}
            rows={1}
            maxLength={8000}
            disabled={disabled}
            placeholder={placeholder}
            aria-label="Message"
            className={cn("min-h-[40px] resize-none border-0 bg-transparent px-2 py-2.5 text-[0.9375rem] shadow-none placeholder:text-muted-foreground/70 focus-visible:ring-0", recording && "hidden")}
            style={{ boxShadow: "none" }}
          />

          {/* The send button grows into its colour the moment there is
              something to send, which is the one bit of feedback that tells you
              Enter will do anything. */}
          {recording ? (
            <div className="flex min-h-[40px] flex-1 items-center gap-3 px-2" role="status" aria-live="polite">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
              <span className="text-sm tabular-nums text-foreground">
                {Math.floor(recordSecs / 60)}:{String(recordSecs % 60).padStart(2, "0")}
              </span>
              <span className="truncate text-xs text-muted-foreground">Recording voice message</span>
              <button
                type="button"
                onClick={() => stopRecording(false)}
                aria-label="Cancel voice message"
                className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {!recording && !canSend && canRecord && files.length === 0 ? (
            <motion.button
              type="button"
              onClick={() => void startRecording()}
              disabled={disabled || isSending}
              aria-label="Record a voice message"
              whileTap={reduced ? undefined : { scale: 0.9 }}
              transition={transition.spring}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {isSending ? <Loader2 className="h-[1.15rem] w-[1.15rem] animate-spin" /> : <Mic className="h-4 w-4" />}
            </motion.button>
          ) : (
          <motion.button
            type="button"
            onClick={recording ? () => stopRecording(true) : submit}
            disabled={recording ? false : !canSend}
            aria-label={recording ? "Send voice message" : "Send message"}
            animate={reduced ? undefined : { scale: canSend ? 1 : 0.88 }}
            whileTap={canSend && !reduced ? { scale: 0.9 } : undefined}
            transition={transition.spring}
            className={cn(
              "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md transition-colors",
              canSend || recording
                ? "bg-primary text-primary-foreground hover:bg-primary/90"
                : "cursor-not-allowed bg-muted text-muted-foreground",
            )}
          >
            {isSending ? (
              <Loader2 className="h-[1.15rem] w-[1.15rem] animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </motion.button>
          )}
        </div>
      </div>

      {showHint && (
      <p className="mx-auto mt-2 w-full max-w-[62rem] px-3 text-[0.625rem] text-muted-foreground">
        {isTouch
          ? "Use @ to mention someone · swipe a message right to reply"
          : "Enter to send · Shift + Enter for a new line · @ to mention · double-click a message to reply"}
      </p>
      )}
    </div>
  );
}

/** The mention list holds people, plus Pathbot where it is offered. */
const PATHBOT_CANDIDATE = { pathbot: true } as const;
type Candidate = Person | typeof PATHBOT_CANDIDATE;
function isPathbot(c: Candidate): c is typeof PATHBOT_CANDIDATE {
  return (c as { pathbot?: boolean }).pathbot === true;
}
