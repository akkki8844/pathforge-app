import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { avatarImageSrc } from "@/lib/avatar/cache";
import { bucketFor, heightFor, peekAvatarBitmap, requestAvatarBitmap, workersUsable } from "@/lib/avatar/raster";
import { BG_COLORS, encodeAvatar, type AvatarConfig } from "@/lib/avatar/schema";

const whenIdle = (fn: () => void): number =>
  typeof requestIdleCallback === "function" ? requestIdleCallback(fn, { timeout: 2500 }) : window.setTimeout(fn, 600);
const cancelIdle = (id: number) => (typeof cancelIdleCallback === "function" ? cancelIdleCallback(id) : window.clearTimeout(id));

/*
 * One IntersectionObserver for every static avatar on the page: an avatar
 * is only painted once it is on screen or close to it. The editor repaints
 * a grid of tiles after every pick, and most of them are scrolled out of
 * sight below the options in view.
 */
const watchers = new Map<Element, (near: boolean) => void>();
let observer: IntersectionObserver | null | undefined;
function watchNear(el: Element, onChange: (near: boolean) => void): () => void {
  if (observer === undefined) {
    observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            for (const e of entries) watchers.get(e.target)?.(e.isIntersecting);
          }, { rootMargin: "300px" });
  }
  if (!observer) {
    onChange(true);
    return () => {};
  }
  watchers.set(el, onChange);
  observer.observe(el);
  return () => {
    watchers.delete(el);
    observer?.unobserve(el);
  };
}

/**
 * A static avatar.
 *
 * Normally a worker-painted bitmap drawn into a <canvas> (see
 * `src/lib/avatar/raster.ts`). Until the bitmap lands the slot is a plain
 * span in the avatar's own background colour, and only then does the canvas
 * appear. Making every canvas up front measured worse: a list of a hundred
 * people allocated a hundred canvases in one task. This way the work arrives
 * spread across the worker's replies, and each reply re-renders only its own
 * avatar. Where workers are unavailable it is an SVG image.
 *
 * It is painted only when on screen or near it, and when the avatar changes
 * the last picture stays up until the new one is ready, rather than
 * dropping back to the plain colour.
 */
export function AvatarImage({
  config,
  cssPx,
  viewBox,
  className,
  style,
  fixed = false,
}: {
  config: AvatarConfig;
  /**
   * Rendered size in CSS pixels, if known, used to pick the bitmap's
   * resolution. Otherwise the element is measured once.
   */
  cssPx?: number;
  /** Also pin the element to `cssPx` square, for callers that size by number rather than class. */
  fixed?: boolean;
  viewBox?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const slotRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [near, setNear] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // Stable refs: the element is only ever swapped for another, never just dropped.
  const canvasSlot = useCallback((el: HTMLCanvasElement | null) => {
    canvasRef.current = el;
    if (el) {
      slotRef.current = el;
      setSlot(el);
    }
  }, []);
  const spanSlot = useCallback((el: HTMLElement | null) => {
    if (el) {
      slotRef.current = el;
      setSlot(el);
    }
  }, []);
  const [measured, setMeasured] = useState<number | null>(null);
  const known = cssPx ?? measured;
  const px = bucketFor(known ?? 48);
  const code = encodeAvatar(config);
  const [bitmap, setBitmap] = useState<{ key: string; bmp: ImageBitmap | null } | null>(() => {
    const ready = known ? peekAvatarBitmap(config, viewBox, px) : undefined;
    return ready === undefined ? null : { key: `${code}|${viewBox}|${px}`, bmp: ready };
  });
  const key = `${code}|${viewBox}|${px}`;
  const usable = workersUsable();
  const fresh = bitmap?.key === key;
  // The latest picture, even if it is of the avatar as it was a moment ago.
  const shown = bitmap?.bmp;

  useEffect(() => (slot ? watchNear(slot, setNear) : undefined), [slot]);

  useLayoutEffect(() => {
    if (cssPx || !slotRef.current) return;
    const w = slotRef.current.getBoundingClientRect().width;
    if (w > 0) setMeasured(w);
  }, [cssPx]);

  useEffect(() => {
    if (!usable || !known) return;
    if (bitmap?.key === key) return;
    let live = true;
    // A picture already painted is used at once; a new one waits until the
    // avatar is on screen or close to it.
    const ready = peekAvatarBitmap(config, viewBox, px);
    if (ready !== undefined) {
      setBitmap({ key, bmp: ready });
      return;
    }
    const paint = () =>
      void requestAvatarBitmap(config, viewBox, px).then((bmp) => {
        if (live) setBitmap({ key, bmp });
      });
    // Off screen, it is painted when the page is next idle, after everything
    // in view, so scrolling to it later finds it ready.
    let idle: number | undefined;
    if (near) paint();
    else idle = whenIdle(paint);
    return () => {
      live = false;
      if (idle !== undefined) cancelIdle(idle);
    };
    // `key` stands in for config, viewBox and size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usable, known, near, key]);

  useLayoutEffect(() => {
    const c = canvasRef.current;
    if (!c || !shown) return;
    // CPU-backed: a list holds many small canvases, and a GPU surface for
    // each costs more than the drawing does.
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(shown, 0, 0, c.width, c.height);
  }, [shown]);

  const box: React.CSSProperties = { ...(fixed && cssPx ? { width: cssPx, height: cssPx } : null), ...style };

  // No workers, or painting failed for this avatar: the SVG image.
  if (!usable || (fresh && shown === null)) {
    return (
      <img
        src={avatarImageSrc(config, viewBox)}
        alt=""
        aria-hidden
        draggable={false}
        decoding="async"
        className={className}
        style={box}
      />
    );
  }

  if (shown) {
    return (
      <canvas
        ref={canvasSlot}
        width={px}
        height={heightFor(viewBox, px)}
        aria-hidden
        className={cn("block", className)}
        style={box}
      />
    );
  }

  return (
    <span
      ref={spanSlot}
      aria-hidden
      className={cn("block", className)}
      style={{ backgroundColor: BG_COLORS[config.bg]?.hex ?? "#e9e6df", ...box }}
    />
  );
}
