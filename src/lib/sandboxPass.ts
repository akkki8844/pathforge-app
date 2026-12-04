/**
 * The counsellor sandbox (a demo student dashboard on made-up data, served
 * as its own page at /sandbox/) opens from the counsellor dashboard. Opening
 * it leaves a pass in this browser's storage; the sandbox page reads it and
 * otherwise points people back to the counsellor dashboard.
 *
 * This is not a security boundary: the sandbox holds no real data and never
 * talks to the backend. The pass only keeps the page from being a stray
 * public demo.
 */
export const SANDBOX_PASS_KEY = "pf-sandbox-pass";
export const SANDBOX_URL = "/sandbox/";

/** How long one opening keeps the sandbox available in this browser. */
const PASS_HOURS = 12;

export function grantSandboxPass(): void {
  try {
    localStorage.setItem(SANDBOX_PASS_KEY, String(Date.now() + PASS_HOURS * 3600 * 1000));
  } catch {
    /* storage blocked: the sandbox page will show its pointer back */
  }
}

export function hasSandboxPass(storage: Storage): boolean {
  try {
    const until = Number(storage.getItem(SANDBOX_PASS_KEY));
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

/** Opens the sandbox in a new tab (granting the pass first). */
export function openSandbox(): void {
  grantSandboxPass();
  window.open(SANDBOX_URL, "_blank", "noopener");
}
