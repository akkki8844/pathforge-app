import { useEffect, useSyncExternalStore } from "react";

/*
 * The break at the tea counter in the commons.
 *
 * The focus timer's quiet twin: a short countdown to step away, stored as an
 * end timestamp so it survives a reload and cannot drift. While it runs the
 * tea steams; when it ends the room chimes and the panel says the break is
 * over. Leaving Zen does not stop it.
 */

export type RestState = "idle" | "running" | "done";

type Stored = { minutes: number; endsAt: number | null; finishedAt: number | null; breaksToday: number; day: string };

export type RestSnapshot = { minutes: number; state: RestState; remaining: number; progress: number; breaksToday: number };

const KEY = "pf-zen-rest";
export const REST_PRESETS = [5, 10, 15] as const;
const today = () => new Date().toLocaleDateString("en-CA");

function read(): Stored {
  const fresh: Stored = { minutes: 5, endsAt: null, finishedAt: null, breaksToday: 0, day: today() };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh;
    const s = { ...fresh, ...(JSON.parse(raw) as Partial<Stored>) };
    if (s.day !== today()) {
      s.day = today();
      s.breaksToday = 0;
    }
    return s;
  } catch {
    return fresh;
  }
}

let current = read();
let rev = 0;
const listeners = new Set<() => void>();

function write(next: Stored) {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: it still runs for this visit */
  }
  rev++;
  listeners.forEach((l) => l());
}

export function restSnapshot(now = Date.now()): RestSnapshot {
  const total = current.minutes * 60_000;
  let state: RestState = "idle";
  let remaining = total;
  if (current.endsAt !== null) {
    state = "running";
    remaining = Math.max(0, current.endsAt - now);
  } else if (current.finishedAt !== null) {
    state = "done";
    remaining = 0;
  }
  return {
    minutes: current.minutes,
    state,
    remaining,
    progress: total > 0 ? 1 - remaining / total : 0,
    breaksToday: current.breaksToday,
  };
}

export const rest = {
  start() {
    write({ ...current, endsAt: Date.now() + current.minutes * 60_000, finishedAt: null });
  },
  stop() {
    write({ ...current, endsAt: null, finishedAt: null });
  },
  setMinutes(minutes: number) {
    write({ ...current, minutes, endsAt: null, finishedAt: null });
  },
  /** True on the tick a break completes. */
  tick(now = Date.now()) {
    if (current.endsAt !== null && now >= current.endsAt) {
      write({ ...current, endsAt: null, finishedAt: now, breaksToday: current.breaksToday + 1 });
      return true;
    }
    return false;
  },
};

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
const version = () => rev;

/** Re-renders on every change, and every quarter second while a break runs. */
export function useRest(onDone?: () => void): RestSnapshot {
  useSyncExternalStore(subscribe, version, version);
  const s = restSnapshot();
  useEffect(() => {
    if (s.state !== "running") return;
    const id = window.setInterval(() => {
      if (rest.tick()) onDone?.();
      else {
        rev++;
        listeners.forEach((l) => l());
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [s.state, onDone]);
  return s;
}
