import { useSyncExternalStore, type ReactNode } from "react";

/**
 * Maximized view for the landing page's videos. Every clip on the page plays
 * on its own, muted and looping; clicking one opens it here, large, over the
 * page. One viewer serves the whole page (mounted once in Index), so any
 * window, sticker or the hero's big window can open it with openMax().
 */
export type MaxItem =
  /** A real video with sound (the commercial, the founders' intro). */
  | { kind: "film"; title: string; src: string; poster?: string; startAt?: number }
  /** A short silent clip, looped like a gif, with its meme caption. */
  | { kind: "clip"; title: string; src: string; poster?: string; caption?: string }
  /** Anything else that plays, such as the photo reel. */
  | { kind: "node"; title: string; node: ReactNode };

let current: MaxItem | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function openMax(item: MaxItem) {
  current = item;
  emit();
}

export function closeMax() {
  current = null;
  emit();
}

export function useMax(): MaxItem | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => null,
  );
}

/** A clip in public/assets/landing/gifs, maximized. */
export function clipMax(name: string, caption?: string): MaxItem {
  return {
    kind: "clip",
    title: caption ?? name,
    src: `/assets/landing/gifs/${name}.mp4`,
    poster: `/assets/landing/gifs/${name}.jpg`,
    caption,
  };
}
