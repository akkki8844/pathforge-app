import { useChatNotifications } from "@/hooks/comms/useChatNotifications";

/** Renders nothing: keeps chat sounds, system notifications and the tab-title count running. */
export default function ChatNotifier() {
  useChatNotifications();
  return null;
}
