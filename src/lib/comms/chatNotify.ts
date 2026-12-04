import { useSyncExternalStore } from "react";

/**
 * How this browser announces new chat messages.
 *
 * Two switches, kept per browser (not per account: a laptop on the desk and a
 * phone on the move want different answers):
 *  - `sound`: a short chime when a message arrives while the person is
 *    somewhere else in the app or has the tab in the background. On by default.
 *  - `desktop`: a system notification when the tab is in the background. Off
 *    until the person turns it on, because the browser only allows asking for
 *    that permission from a click.
 */
export interface ChatNotifyPrefs {
  sound: boolean;
  desktop: boolean;
}

const KEY = "pf-chat-notify";
const EVENT = "pf-chat-notify-change";
const DEFAULTS: ChatNotifyPrefs = { sound: true, desktop: false };

let cachedRaw: string | null | undefined;
let cached: ChatNotifyPrefs = DEFAULTS;

function readPrefs(): ChatNotifyPrefs {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return DEFAULTS;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  try {
    const parsed = raw ? (JSON.parse(raw) as Partial<ChatNotifyPrefs>) : {};
    cached = {
      sound: typeof parsed.sound === "boolean" ? parsed.sound : DEFAULTS.sound,
      desktop: typeof parsed.desktop === "boolean" ? parsed.desktop : DEFAULTS.desktop,
    };
  } catch {
    cached = DEFAULTS;
  }
  return cached;
}

export function setChatNotifyPrefs(patch: Partial<ChatNotifyPrefs>) {
  const next = { ...readPrefs(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage blocked: the choice lasts until the page is closed */
    cachedRaw = undefined;
    cached = next;
  }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function getChatNotifyPrefs(): ChatNotifyPrefs {
  return typeof window === "undefined" ? DEFAULTS : readPrefs();
}

export function useChatNotifyPrefs(): ChatNotifyPrefs {
  return useSyncExternalStore(subscribe, readPrefs, () => DEFAULTS);
}

/** The browser's current permission, or "unsupported" where there are no system notifications. */
export function desktopPermission(): NotificationPermission | "unsupported" {
  return typeof Notification === "undefined" ? "unsupported" : Notification.permission;
}

/**
 * Turn desktop notifications on. Must run from a click: that is the only place
 * a browser will show its permission prompt.
 */
export async function enableDesktopNotifications(): Promise<NotificationPermission | "unsupported"> {
  if (typeof Notification === "undefined") return "unsupported";
  let permission = Notification.permission;
  if (permission === "default") {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = "denied";
    }
  }
  if (permission === "granted") setChatNotifyPrefs({ desktop: true });
  return permission;
}

// -- The chime ---------------------------------------------------------------

let audio: AudioContext | null = null;
let lastChime = 0;

/** Two soft notes. Silent where the browser has not yet allowed audio, never an error. */
export function playChatChime() {
  const now = Date.now();
  if (now - lastChime < 2500) return;
  lastChime = now;
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    const ctx = audio;
    if (ctx.state === "suspended") void ctx.resume();
    if (ctx.state !== "running") return;
    const t0 = ctx.currentTime;
    [
      { f: 880, at: 0 },
      { f: 1318.5, at: 0.11 },
    ].forEach(({ f, at }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, t0 + at);
      gain.gain.exponentialRampToValueAtTime(0.07, t0 + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.32);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + at);
      osc.stop(t0 + at + 0.36);
    });
  } catch {
    /* audio is a courtesy */
  }
}
