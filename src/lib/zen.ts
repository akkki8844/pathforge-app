import { useCallback, useSyncExternalStore } from "react";

/**
 * Zen mode: one switch that takes the app away and leaves a place to work.
 *
 * On, the whole interface, nav bar included, is covered by the study in
 * components/zen: an interactive 3D room that is the dashboard, simplified,
 * with each block (today, the college list, progress, documents, news, the
 * weekly check-in) and a few extras (focus timer, plan, sound, a breathing
 * break) placed in it as objects (see ZenHost and ZenStudio). The
 * trimmed-down chrome below it (folded nav, hidden dock and banners) stays as
 * a fallback for the moments the room is not up yet.
 *
 * The state lives on <html data-zen> as well as in React, so CSS can hide
 * anything without every component subscribing. It is never remembered:
 * every page load starts in the normal site, and Zen begins only when the
 * student presses the Zen button in the nav bar (or Ctrl/Cmd + .).
 */

const TIME_KEY = "pf-zen-time";

export type ZenTime = "day" | "night";

/**
 * Whether the study is sunlit or lamp-lit. The student's own choice if they
 * made one in the room; otherwise it follows the app's theme, so a dark app
 * opens onto the room at night and a light one onto the room by day.
 */
export function zenTime(): ZenTime {
  try {
    const v = localStorage.getItem(TIME_KEY);
    if (v === "day" || v === "night") return v;
  } catch {
    /* private mode: fall through to the theme */
  }
  if (typeof document !== "undefined" && document.documentElement.classList.contains("dark")) return "night";
  return "day";
}

export function setZenTime(t: ZenTime) {
  try {
    localStorage.setItem(TIME_KEY, t);
  } catch {
    /* private mode: this visit only */
  }
}

/** The colour behind the room while it builds: the day room's paper, or the night's ink. */
export const ZEN_GROUND: Record<ZenTime, string> = { day: "#f3f1ec", night: "#070a14" };
const EVENT = "pf-zen-change";

function apply(on: boolean) {
  if (typeof document === "undefined") return;
  if (on) document.documentElement.setAttribute("data-zen", "");
  else document.documentElement.removeAttribute("data-zen");
}

// Zen never survives a page load: start every load in the normal site.
if (typeof window !== "undefined") apply(false);

export function setZen(on: boolean) {
  apply(on);
  window.dispatchEvent(new Event(EVENT));
}

export function toggleZen() {
  setZen(!document.documentElement.hasAttribute("data-zen"));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

const snapshot = () => typeof document !== "undefined" && document.documentElement.hasAttribute("data-zen");

export function useZenMode(): [boolean, (on?: boolean) => void] {
  const on = useSyncExternalStore(subscribe, snapshot, () => false);
  const set = useCallback((next?: boolean) => setZen(next ?? !snapshot()), []);
  return [on, set];
}

/** Ctrl + . on Windows and Linux, Cmd + . on a Mac. */
export function isZenShortcut(e: KeyboardEvent): boolean {
  return (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === ".";
}
