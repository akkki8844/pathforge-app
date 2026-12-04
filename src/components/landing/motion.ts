import { useEffect, useState } from "react";
import { useReducedMotionConfig } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** Decelerating curve used for everything that arrives on screen. */
export const EASE = [0.16, 1, 0.3, 1] as const;
/** Quick spring for pointer feedback and the tab underline. */
export const SPRING_SNAPPY = { type: "spring" as const, stiffness: 420, damping: 34 };
/** Springy pop for stickers and small cards landing in place. */
export const SPRING_POP = { type: "spring" as const, stiffness: 260, damping: 19 };

/**
 * True when movement should be dropped and only fades kept.
 *
 * Two separate signals feed it. The app wraps everything in a MotionConfig
 * that forces reduced motion on phones, which the config hook reports. On
 * desktop that config says "never", so the operating system preference has to
 * be read on its own or it would be ignored.
 */
export function useCalm(): boolean {
  const config = useReducedMotionConfig();
  const os = useReducedMotion();
  return Boolean(config) || Boolean(os);
}

/** True only when the visitor has asked the operating system for less motion. */
export function useStill(): boolean {
  return Boolean(useReducedMotion());
}

/**
 * False on the server and on the first browser render, true after. Purely
 * decorative layers wait for it, so the prerendered page carries the words
 * and not the stickers around them.
 */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}
