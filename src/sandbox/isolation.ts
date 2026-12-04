/**
 * Walls the sandbox page off from the real app before any app code loads
 * (main.tsx imports this first).
 *
 * 1. Storage. The sandbox runs the real student app on the same origin as
 *    the real site, so without this it would read and write the counsellor's
 *    own localStorage (theme, caches, saved state). localStorage and
 *    sessionStorage are replaced with views that keep every key under a
 *    "pf-sandbox:" prefix, so the two never see each other's keys.
 * 2. Network. The app's Supabase client is swapped for an in-memory one at
 *    build time; a few features also call Supabase with fetch directly. Any
 *    request to a Supabase host is answered here, so nothing from the
 *    sandbox ever reaches the real backend.
 */
import { hasSandboxPass } from "@/lib/sandboxPass";

const PREFIX = "pf-sandbox:";

const realLocal = window.localStorage;

/** Read before storage is namespaced: the pass lives in the real storage. */
export const passValid = hasSandboxPass(realLocal);

class PrefixedStorage implements Storage {
  constructor(private readonly base: Storage) {}
  private keys(): string[] {
    const out: string[] = [];
    for (let i = 0; i < this.base.length; i++) {
      const k = this.base.key(i);
      if (k && k.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
    }
    return out;
  }
  get length(): number {
    return this.keys().length;
  }
  key(index: number): string | null {
    return this.keys()[index] ?? null;
  }
  getItem(key: string): string | null {
    return this.base.getItem(PREFIX + key);
  }
  setItem(key: string, value: string): void {
    this.base.setItem(PREFIX + key, String(value));
  }
  removeItem(key: string): void {
    this.base.removeItem(PREFIX + key);
  }
  clear(): void {
    for (const k of this.keys()) this.base.removeItem(PREFIX + k);
  }
}

function install(name: "localStorage" | "sessionStorage") {
  const base = window[name];
  const view = new PrefixedStorage(base);
  Object.defineProperty(window, name, { configurable: true, get: () => view });
}

install("localStorage");
install("sessionStorage");

// A reset (?reset=1, set by the sandbox bar) wipes the sandbox's storage on a
// fresh load, before any app code can write to it again.
if (new URLSearchParams(window.location.search).has("reset")) {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", window.location.pathname + window.location.hash);
}

/** Starts the demo over: every change made in the sandbox is dropped. */
export function resetSandbox() {
  window.location.assign("/sandbox/?reset=1#/dashboard");
}

// --- Network ---------------------------------------------------------------

function isSupabaseHost(url: string): boolean {
  try {
    const host = new URL(url, window.location.href).hostname;
    const configured = String(import.meta.env.VITE_SUPABASE_URL ?? "");
    const configuredHost = configured ? new URL(configured).hostname : "";
    return host.endsWith(".supabase.co") || host.endsWith(".supabase.in") || (!!configuredHost && host === configuredHost);
  } catch {
    return false;
  }
}

const realFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (isSupabaseHost(url)) {
    return Promise.resolve(
      new Response(JSON.stringify({ error: "Not available in the sandbox: it runs on made-up data." }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    );
  }
  return realFetch(input, init);
};

const RealWebSocket = window.WebSocket;
window.WebSocket = class extends RealWebSocket {
  constructor(url: string | URL, protocols?: string | string[]) {
    if (isSupabaseHost(String(url))) throw new Error("Not available in the sandbox");
    super(url, protocols);
  }
} as typeof WebSocket;

if (navigator.sendBeacon) {
  const realBeacon = navigator.sendBeacon.bind(navigator);
  navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) =>
    isSupabaseHost(String(url)) ? false : realBeacon(url, data);
}
