import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { EASE_OUT_EXPO } from "@/lib/motion";

/**
 * The pricing page's blue sky, behind the whole Chats page.
 *
 * Portalled to <body> and fixed to the viewport: the page transition wraps the
 * routes in a transformed element, which would otherwise pin a fixed layer to
 * that box instead of the screen. At z-5 it sits above the app's grey desk
 * (z-0) and below the navbar and page (z-10), so only the ground changes.
 * The clouds drift very slowly as an ambient layer; reduced motion holds still.
 */
export function ChatSky() {
  const reduced = useReducedMotion();
  if (typeof document === "undefined") return null;
  return createPortal(
    <motion.div
      aria-hidden
      className="chat-sky pointer-events-none fixed inset-0 z-[5] overflow-hidden"
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
    >
      <motion.div
        className="chat-sky-clouds absolute -inset-10"
        animate={reduced ? undefined : { x: [0, -28, 0] }}
        transition={{ duration: 90, ease: "easeInOut", repeat: Infinity }}
      />
      <div className="chat-sky-wash absolute inset-0" />
    </motion.div>,
    document.body,
  );
}
