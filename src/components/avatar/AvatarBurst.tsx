import { useEffect, useRef, type CSSProperties } from "react";
import { burstAnimation, type BurstKind } from "@/lib/avatar/lottie-bursts";
import { loadLottie } from "@/lib/avatar/lottie-player";

export type { BurstKind };

/**
 * One burst of hearts, stars or confetti over the avatar, played once and
 * then removed. Larger than the avatar so the pieces can fly out past its
 * edge; never takes pointer events.
 */
export function AvatarBurst({
  id, kind, onDone, style,
}: {
  id: number;
  kind: BurstKind;
  onDone: (id: number) => void;
  /** Where to play it, when not centred on the avatar (round the head of a full figure). */
  style?: CSSProperties;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    let anim: { destroy: () => void } | null = null;
    // However the player fares, the burst is gone in a few seconds.
    const safety = window.setTimeout(() => onDone(id), 3000);
    loadLottie()
      .then((lottie) => {
        if (cancelled || !box.current) return;
        const a = lottie.loadAnimation({
          container: box.current,
          renderer: "svg",
          loop: false,
          autoplay: true,
          animationData: burstAnimation(kind, id),
          rendererSettings: { preserveAspectRatio: "xMidYMid meet", hideOnTransparent: true },
        });
        a.addEventListener("complete", () => onDone(id));
        anim = a;
      })
      .catch(() => onDone(id));
    return () => {
      cancelled = true;
      window.clearTimeout(safety);
      anim?.destroy();
    };
  }, [id, kind, onDone]);
  return (
    <div
      ref={box}
      aria-hidden
      style={style}
      className={style ? "pointer-events-none absolute z-10 [will-change:transform]" : "pointer-events-none absolute -inset-1/4 z-10 [will-change:transform]"}
    />
  );
}
