/** The chat list's filters, shared by the list and the Chats page's filter menu. */
export type ConversationFilter = "all" | "unread" | "groups" | "teams";

export const CONVERSATION_FILTERS: { id: ConversationFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "unread", label: "Unread" },
  { id: "groups", label: "Groups" },
  { id: "teams", label: "Teams" },
];
