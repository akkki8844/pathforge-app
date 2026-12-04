import { encodeAvatar, type AvatarConfig } from "./schema";

/**
 * Avatars painted in a worker and shown as bitmaps.
 *
 * Every avatar outside the live preview used to be an SVG data URI in an
 * `<img>`. The browser builds a whole SVG document on the main thread to show
 * each distinct one (about 3ms of fixed cost before any drawing, 5 to 18ms in
 * all), so a list of thirty different people stalled the page on first paint
 * and three hundred froze it for three seconds. `raster.worker.ts` replays the
 * same drawing onto an OffscreenCanvas from just the avatar's code, and
 * transfers the result back as an ImageBitmap, which a <canvas> on the page
 * draws without decoding anything.
 *
 * Where a worker or OffscreenCanvas is unavailable, or the worker fails,
 * everything falls back to the SVG image: slower, but the same picture.
 */

type Reply = { id: number; bitmap?: ImageBitmap; error?: string };

/*
 * One worker per two cores, up to four: they paint on the CPU (see
 * raster.worker.ts), so an editor grid that changes after a pick fills in
 * as quickly as it did on the GPU, without taking every core of a phone.
 * Jobs go round-robin.
 */
let pool: Worker[] | null | undefined;
let turn = 0;
let nextId = 1;
const jobs = new Map<number, (b: ImageBitmap | null) => void>();

function getPool(): Worker[] | null {
  if (pool !== undefined) return pool;
  try {
    if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined" || typeof ImageBitmap === "undefined") {
      return (pool = null);
    }
    const size = Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2)));
    pool = Array.from({ length: size }, () => {
      const w = new Worker(new URL("./raster.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<Reply>) => {
        const resolve = jobs.get(e.data.id);
        jobs.delete(e.data.id);
        if (resolve) deliver(() => resolve(e.data.bitmap ?? null));
      };
      w.onerror = () => {
        // A worker that cannot start (a blocking policy, an old browser)
        // fails every job it holds, and from then on the SVG image is used.
        pool?.forEach((x) => x.terminate());
        pool = null;
        for (const resolve of jobs.values()) resolve(null);
        jobs.clear();
      };
      return w;
    });
  } catch {
    pool = null;
  }
  return pool;
}

/*
 * Replies are handed over in small batches, one batch per frame. Each reply is
 * its own task, and delivering them one at a time made React commit, and the
 * list re-lay itself out, once per avatar. Delivering everything that arrived
 * at once swung too far the other way: a hundred canvases appearing in one
 * frame is one long frame. A dozen per frame keeps every frame short and still
 * fills a screenful of avatars within a few frames.
 */
const PER_FRAME = 12;
let queued: (() => void)[] = [];
let flushScheduled = false;
function deliver(fn: () => void) {
  queued.push(fn);
  scheduleFlush();
}
function scheduleFlush() {
  if (flushScheduled || queued.length === 0) return;
  flushScheduled = true;
  const flush = () => {
    flushScheduled = false;
    const run = queued.slice(0, PER_FRAME);
    queued = queued.slice(PER_FRAME);
    run.forEach((f) => f());
    scheduleFlush();
  };
  if (typeof requestAnimationFrame === "function" && document.visibilityState === "visible") requestAnimationFrame(flush);
  else setTimeout(flush, 16);
}

const getWorker = () => {
  const p = getPool();
  return p ? p[turn++ % p.length] : null;
};
const workersUsable = () => getPool() !== null;

const MAX = 600;
/** key -> bitmap, or null when painting failed for that key. */
const done = new Map<string, ImageBitmap | null>();
const inflight = new Map<string, Promise<ImageBitmap | null>>();
function remember(key: string, bmp: ImageBitmap | null) {
  done.set(key, bmp);
  if (done.size > MAX) {
    const [oldKey, oldBmp] = done.entries().next().value as [string, ImageBitmap | null];
    done.delete(oldKey);
    // Canvases that already drew it keep their pixels; only this copy goes.
    oldBmp?.close();
  }
}

/** Snap sizes to a few buckets, so one person shown in two places shares a bitmap. */
const BUCKETS = [64, 96, 128, 192, 256, 384, 512];
export function bucketFor(cssPx: number): number {
  const dpr = typeof window === "undefined" ? 1 : Math.min(window.devicePixelRatio || 1, 3);
  const want = Math.ceil(cssPx * dpr);
  return BUCKETS.find((b) => b >= want) ?? 512;
}

/** Height of a bitmap `px` wide for a viewBox: tall tiles are drawn tall, not cropped. */
export function heightFor(viewBox: string | undefined, px: number): number {
  if (!viewBox) return px;
  const [, , w, h] = viewBox.split(/\s+/).map(Number);
  return w > 0 && h > 0 ? Math.round((px * h) / w) : px;
}

function keyOf(config: AvatarConfig, viewBox: string | undefined, px: number) {
  return `${encodeAvatar(config)}|${viewBox ?? ""}|${px}`;
}

export function requestAvatarBitmap(config: AvatarConfig, viewBox: string | undefined, px: number): Promise<ImageBitmap | null> {
  const key = keyOf(config, viewBox, px);
  if (done.has(key)) return Promise.resolve(done.get(key)!);
  const running = inflight.get(key);
  if (running) return running;
  const w = getWorker();
  if (!w) return Promise.resolve(null);
  const id = nextId++;
  const p = new Promise<ImageBitmap | null>((resolve) => {
    jobs.set(id, resolve);
    w.postMessage({ id, code: encodeAvatar(config), viewBox, size: px, height: heightFor(viewBox, px) });
  }).then((bmp) => {
    inflight.delete(key);
    remember(key, bmp);
    return bmp;
  });
  inflight.set(key, p);
  return p;
}

/** A bitmap already painted for this avatar and size; undefined if not yet. */
export function peekAvatarBitmap(config: AvatarConfig, viewBox: string | undefined, px: number): ImageBitmap | null | undefined {
  const key = keyOf(config, viewBox, px);
  return done.has(key) ? done.get(key) : undefined;
}

export { workersUsable };

/**
 * Start the workers before the first list needs them. Spinning one up costs
 * the main thread a few hundred milliseconds once, which is better spent in
 * idle time after the page has loaded than in the middle of showing a list.
 */
export function warmAvatarWorkers() {
  if (typeof window === "undefined") return;
  const start = () => void getPool();
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(start, { timeout: 4000 });
  else window.setTimeout(start, 1500);
}
