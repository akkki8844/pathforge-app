import { useReducedMotionConfig } from "framer-motion";

/**
 * Whether to cut motion, the way the nearest <MotionConfig> decides it.
 *
 * Framer Motion's `useReducedMotion()` only reads the operating-system
 * setting. The app wraps everything in a MotionConfig (App.tsx
 * MobileMotionGate: "always" on phones, "user" elsewhere), and that setting
 * only reaches transforms Framer animates itself; every component that checked
 * `useReducedMotion()` to skip opacity, height or JS-driven motion never saw
 * it. `useReducedMotionConfig()` reads the config first ("always" / "never")
 * and falls back to the system setting for "user". Import this, not Framer's.
 */
export function useReducedMotion(): boolean {
  return useReducedMotionConfig() === true;
}
