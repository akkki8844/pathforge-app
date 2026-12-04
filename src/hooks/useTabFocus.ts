/**
 * Whether the candidate is still in the call window.
 *
 * A real interviewer cannot see your tabs, but they can see your eyes leave
 * the screen and your answer change pace while you read something. Leaving
 * the call window is the browser-side version of that tell, and it is the
 * one integrity signal a mock interview can measure exactly.
 *
 * "Away" means the page is hidden (another tab, minimised) or the window has
 * lost focus (another app on top). Brief blips are ignored: alt-tabbing past
 * the window, or a notification stealing focus for a moment, is not
 * something an interviewer would notice.
 */
import { useEffect, useRef, useState } from "react";

export interface TabFocusStats {
  /** Times they left the call window for longer than a blip. */
  switches: number;
  /** Total milliseconds spent outside the call window. */
  awayMs: number;
}

export interface TabFocus {
  /** True from the moment they leave until they come back. */
  away: boolean;
  /** When the current absence started, in `Date.now()` time. */
  awaySinceRef: React.MutableRefObject<number | null>;
  /** The most recent completed absence that counted. Changes identity per return. */
  lastReturn: { ms: number; at: number } | null;
  statsRef: React.MutableRefObject<TabFocusStats>;
}

/** Shorter than this is a blip, not a tab switch. */
const BLIP_MS = 1500;

export function useTabFocus(active: boolean): TabFocus {
  const [away, setAway] = useState(false);
  const [lastReturn, setLastReturn] = useState<TabFocus["lastReturn"]>(null);
  const awaySinceRef = useRef<number | null>(null);
  const statsRef = useRef<TabFocusStats>({ switches: 0, awayMs: 0 });

  useEffect(() => {
    if (!active) {
      awaySinceRef.current = null;
      setAway(false);
      return;
    }

    const isAway = () => document.visibilityState === "hidden" || !document.hasFocus();

    const sync = () => {
      const nowAway = isAway();
      if (nowAway && awaySinceRef.current == null) {
        awaySinceRef.current = Date.now();
        setAway(true);
      } else if (!nowAway && awaySinceRef.current != null) {
        const ms = Date.now() - awaySinceRef.current;
        awaySinceRef.current = null;
        setAway(false);
        if (ms >= BLIP_MS) {
          statsRef.current.switches += 1;
          statsRef.current.awayMs += ms;
          setLastReturn({ ms, at: Date.now() });
        }
      }
    };

    sync();
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("blur", sync);
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("blur", sync);
      window.removeEventListener("focus", sync);
    };
  }, [active]);

  return { away, awaySinceRef, lastReturn, statsRef };
}
