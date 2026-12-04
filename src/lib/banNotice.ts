import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Ban notice. A banned account is refused by Supabase Auth itself
 * (`user_banned`), so the person never gets a session. When a sign-in is
 * refused for that reason we keep a notice in this browser and the app shows
 * a popup over every page until they choose to use a different account.
 */

export const APPEAL_EMAIL = "support@pathforge.co.in";

export type BanNotice = {
  /** Cause recorded by the admin; null when it is not known in this browser. */
  reason: string | null;
};

const KEY = "pf-ban-notice";
const EVENT = "pf:ban-notice";

function read(): BanNotice | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { reason?: unknown };
    return { reason: typeof v.reason === "string" && v.reason.trim() ? v.reason.trim() : null };
  } catch {
    return null;
  }
}

let cached: BanNotice | null = typeof window === "undefined" ? null : read();

export function setBanNotice(notice: BanNotice) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ reason: notice.reason, at: new Date().toISOString() }));
  } catch {
    /* storage full or blocked: the popup still shows for this page load */
  }
  cached = { reason: notice.reason?.trim() || null };
  window.dispatchEvent(new Event(EVENT));
}

export function clearBanNotice() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  cached = null;
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cached = read();
      cb();
    }
  };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useBanNotice(): BanNotice | null {
  return useSyncExternalStore(
    subscribe,
    () => cached,
    () => null,
  );
}

/** True when Supabase Auth refused the request because the account is banned. */
export function isBannedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown };
  if (e.code === "user_banned") return true;
  return typeof e.message === "string" && /user (is )?banned/i.test(e.message);
}

/**
 * The recorded cause, asked of the server with the same email and password
 * (`ban_notice`, migration 20261203120000). Null when the function is not
 * there yet or the password does not match.
 */
export async function fetchBanReason(email: string, password: string): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("ban_notice" as never, { _email: email, _password: password } as never);
    const reason: unknown = data;
    if (error || typeof reason !== "string") return null;
    return reason.trim() || null;
  } catch {
    return null;
  }
}

/**
 * OAuth returns land back on the site with the refusal in the URL
 * (`error_code=user_banned` in the query or the hash). Returns true when the
 * current URL says so, and strips those parameters.
 */
export function takeBannedRedirect(): boolean {
  if (typeof window === "undefined") return false;
  const { search, hash, pathname } = window.location;
  const q = new URLSearchParams(search);
  const h = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const says = (p: URLSearchParams) =>
    p.get("error_code") === "user_banned" || /user (is )?banned/i.test(p.get("error_description") ?? "");
  if (!says(q) && !says(h)) return false;
  for (const p of [q, h]) {
    p.delete("error");
    p.delete("error_code");
    p.delete("error_description");
  }
  const qs = q.toString();
  const hs = h.toString();
  window.history.replaceState(window.history.state, "", `${pathname}${qs ? `?${qs}` : ""}${hs ? `#${hs}` : ""}`);
  return true;
}
