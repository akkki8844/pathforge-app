/**
 * Pathbot, the assistant that lives inside Chats (as Meta AI lives inside
 * WhatsApp and Instagram).
 *
 * - Its own chat, pinned at the top of the chat list: ask it anything, or ask
 *   it to do something ("tell Ravi I'll be late", "remind me to send the
 *   essay on Friday", "mute the robotics group"). It does it straight away
 *   and says what it did; every action has an Undo.
 * - In any chat, type "@Pathbot ..." and it answers in that chat, where
 *   everyone in the chat can see the answer.
 *
 * The work happens in the `pathbot` edge function, under the person's own
 * session, so Pathbot can only ever do what the person could do themselves.
 */
import { supabase } from "@/integrations/supabase/client";
import { readEdgeError } from "@/lib/edgeFunctionError";

/** Something Pathbot did. Mirrors `Done` in supabase/functions/pathbot. */
export type PathbotDone =
  | { kind: "send_message"; label: string; conversationId: string; messageId: string; chat: string }
  | { kind: "start_chat"; label: string; conversationId: string; chat: string; messageId: string | null }
  | { kind: "create_group"; label: string; conversationId: string; chat: string }
  | {
      kind: "create_task";
      label: string;
      objectiveId: string;
      routineTaskId: string | null;
      title: string;
      dueAt: string | null;
    }
  | {
      kind: "pin_chat" | "mute_chat" | "archive_chat";
      label: string;
      conversationId: string;
      chat: string;
      on: boolean;
    }
  | { kind: "mark_read"; label: string; conversationId: string; chat: string }
  | { kind: "pin_message"; label: string; conversationId: string; messageId: string }
  | { kind: "open_chat"; label: string; conversationId: string; chat: string };

/** One line in a Pathbot conversation (its own chat, or inside a chat). */
export interface PathbotEntry {
  id: string;
  owner_id: string;
  conversation_id: string | null;
  reply_to_message_id: string | null;
  role: "user" | "assistant";
  body: string;
  actions: PathbotDone[];
  created_at: string;
  /** Client only: still on its way. */
  pending?: boolean;
  /** Client only: kept on this device because the server could not store it. */
  local?: boolean;
}

export interface PathbotReply {
  id: string | null;
  created_at: string;
  reply: string;
  actions: PathbotDone[];
  /** False when the server answered but could not store the turn. */
  persisted: boolean;
  /** True when Pathbot chose not to answer; there is nothing to show. */
  skipped?: boolean;
}

export class PathbotUnavailableError extends Error {}

export const PATHBOT_NAME = "Pathbot";

/** "@Pathbot" at a word boundary, anywhere in the message. */
const MENTION_RE = /(^|[\s(])@pathbot\b/i;

export function mentionsPathbot(body: string | null | undefined): boolean {
  return !!body && MENTION_RE.test(body);
}

/** The question without the "@Pathbot" that summoned it. */
export function stripPathbotMention(body: string): string {
  return body.replace(/(^|[\s(])@pathbot\b[,:]?\s*/gi, "$1").trim();
}

/** Starters shown in Pathbot's own chat before the first message. */
export const PATHBOT_STARTERS: { label: string; prompt: string }[] = [
  { label: "What did I miss?", prompt: "Catch me up on my unread chats" },
  { label: "Add a task", prompt: "Remind me to finish my Common App essay draft by Friday" },
  { label: "Message someone", prompt: "Tell " },
  { label: "Make a group", prompt: "Make a group called Study group with " },
  { label: "Plan my week", prompt: "Help me plan my week around my college deadlines" },
  { label: "Tidy my chats", prompt: "Mute and archive the group chats I haven't opened lately" },
];

export async function askPathbot(input: {
  mode: "private" | "chat";
  message: string;
  conversationId?: string;
  /** The chat message that summoned Pathbot (an @Pathbot). */
  messageId?: string;
  readMark?: string | null;
  /** Only used when the server cannot read stored history. */
  history?: { role: "user" | "assistant"; content: string }[];
}): Promise<PathbotReply> {
  const result = await supabase.functions.invoke("pathbot", {
    body: {
      mode: input.mode,
      message: input.message,
      conversationId: input.conversationId ?? null,
      messageId: input.messageId ?? null,
      readMark: input.readMark ?? null,
      history: input.history ?? [],
    },
  });
  const failure = await readEdgeError(result);
  if (failure) {
    // No status is a network failure, and a 404 that is not our own
    // "Conversation not found" is the platform saying the function is not
    // there (not deployed yet). Both mean "Pathbot is unreachable".
    if (
      failure.status === null ||
      (failure.status === 404 && !/conversation/i.test(failure.message))
    ) {
      throw new PathbotUnavailableError("Pathbot isn't reachable right now. Try again in a little while.");
    }
    throw new Error(failure.message);
  }
  const data = (result.data ?? {}) as Partial<PathbotReply>;
  if (typeof data.reply !== "string") {
    throw new PathbotUnavailableError("Pathbot isn't reachable right now. Try again in a little while.");
  }
  return {
    id: typeof data.id === "string" ? data.id : null,
    created_at: typeof data.created_at === "string" ? data.created_at : new Date().toISOString(),
    reply: data.reply,
    actions: Array.isArray(data.actions) ? (data.actions as PathbotDone[]) : [],
    persisted: data.persisted !== false,
    skipped: (data as { skipped?: boolean }).skipped === true,
  };
}

/** Whether an action can be taken back. */
export function canUndo(a: PathbotDone): boolean {
  if (a.kind === "mark_read" || a.kind === "open_chat") return false;
  if (a.kind === "start_chat") return !!a.messageId;
  return true;
}

/** The conversation an action is about, for an "Open" link. */
export function actionChatId(a: PathbotDone): string | null {
  return "conversationId" in a ? a.conversationId : null;
}

/**
 * Untyped table access for the few writes below. The typed clients do not
 * know the new `archived` column, and every write here is one the person can
 * already make by hand; row-level security is the guard, not the types.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string): any => (supabase as unknown as { from: (t: string) => unknown }).from(name);

/**
 * Take back something Pathbot did. Runs as the person (row-level security
 * applies), the same writes they could make by hand.
 */
export async function undoPathbotAction(a: PathbotDone, userId: string): Promise<void> {
  const now = new Date().toISOString();
  const check = (r: { error: { message?: string } | null }) => {
    if (r.error) throw new Error(r.error.message || "Could not undo that.");
  };
  switch (a.kind) {
    case "send_message":
      return check(await table("messages").update({ deleted_at: now }).eq("id", a.messageId).eq("sender_id", userId));
    case "start_chat":
      if (!a.messageId) return;
      return check(await table("messages").update({ deleted_at: now }).eq("id", a.messageId).eq("sender_id", userId));
    case "create_group":
      return check(await table("conversations").delete().eq("id", a.conversationId));
    case "create_task":
      check(await table("objectives").delete().eq("id", a.objectiveId));
      if (a.routineTaskId) check(await table("routine_tasks").delete().eq("id", a.routineTaskId));
      return;
    case "pin_chat":
    case "mute_chat":
    case "archive_chat": {
      const col = a.kind === "pin_chat" ? "pinned" : a.kind === "mute_chat" ? "muted" : "archived";
      return check(
        await table("conversation_members")
          .update({ [col]: !a.on })
          .eq("conversation_id", a.conversationId)
          .eq("user_id", userId),
      );
    }
    case "pin_message":
      return check(
        await table("message_pins").delete().eq("conversation_id", a.conversationId).eq("message_id", a.messageId),
      );
    default:
      return;
  }
}

/** What an action reads as once undone. */
export function undoneLabel(a: PathbotDone): string {
  switch (a.kind) {
    case "send_message":
    case "start_chat":
      return "Message deleted";
    case "create_group":
      return "Group removed";
    case "create_task":
      return "Task removed";
    case "pin_message":
      return "Unpinned";
    default:
      return "Undone";
  }
}
