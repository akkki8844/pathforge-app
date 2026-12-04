/**
 * The person on the other side of the call.
 *
 * Their profile picture on a plain tile, the way a video call shows someone
 * whose camera is off, with the call app's speaking ring round it while they
 * talk. That is deliberately all.
 *
 * It used to be a talking head: three stills crossfaded on the voice, and
 * optionally a streamed face. Both were the least human thing on the screen.
 * A face that almost moves right reads as a face that is wrong, and the eye
 * goes to it instead of to the conversation. A still picture with a ring that
 * pulses on the real waveform carries everything that matters (who is
 * talking, and when) and asks nothing of the uncanny valley.
 *
 * The ring and the bars run in one rAF loop writing straight to `style`. None
 * of it goes through React: this updates at 60Hz for the length of an
 * interview, and a component that re-rendered on every tick would spend the
 * whole call in reconciliation.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { InterviewerPersona } from "@/lib/interview/types";
import type { InterviewPhase } from "@/hooks/useInterviewSession";

const BARS = 3;

export function InterviewerStage({
  persona,
  levelRef,
  phase,
  className,
}: {
  persona: InterviewerPersona;
  levelRef: React.MutableRefObject<number>;
  phase: InterviewPhase;
  className?: string;
}) {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const barRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let raf = 0;
    // Smoothed, with a faster attack than release, so the ring jumps with a
    // syllable and settles between words instead of strobing on each one.
    let smooth = 0;
    let t = 0;

    const tick = () => {
      t += 1;
      const level = levelRef.current;
      smooth += (level - smooth) * (level > smooth ? 0.35 : 0.08);
      const on = smooth > 0.04;

      const ring = ringRef.current;
      if (ring) {
        ring.style.opacity = on ? String(Math.min(1, 0.55 + smooth * 1.4)) : "0";
      }
      const halo = haloRef.current;
      if (halo) {
        halo.style.opacity = String(Math.min(0.9, smooth * 1.8));
        halo.style.transform = `scale(${(1.04 + smooth * 0.16).toFixed(4)})`;
      }
      barRefs.current.forEach((bar, i) => {
        if (!bar) return;
        // Middle bar tallest, outer bars offset in time, like every call app.
        const wobble = on ? 0.55 + 0.45 * Math.abs(Math.sin(t * 0.18 + i * 1.7)) : 0;
        const weight = i === 1 ? 1 : 0.7;
        const h = on ? 0.25 + Math.min(1, smooth * 2.2) * wobble * weight : 0.25;
        bar.style.transform = `scaleY(${h.toFixed(3)})`;
      });

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [levelRef]);

  const initials = persona.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-[#1c1c1e]", className)}>
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          className="relative aspect-square"
          style={{ width: "clamp(120px, 28vmin, 216px)" }}
        >
          {/* Soft fill behind the picture that swells with the voice. */}
          <div
            ref={haloRef}
            aria-hidden
            style={{ opacity: 0 }}
            className="absolute inset-0 rounded-full bg-white/[0.07]"
          />
          {/* The active-speaker ring. */}
          <div
            ref={ringRef}
            aria-hidden
            style={{ opacity: 0 }}
            className="absolute -inset-[6px] rounded-full border-[3px] border-white/85 transition-opacity duration-150"
          />

          {failed ? (
            <div className="relative flex h-full w-full items-center justify-center rounded-full bg-stone-700 text-[clamp(2.25rem,8vmin,4rem)] font-semibold tracking-[-0.02em] text-white/90">
              {initials}
            </div>
          ) : (
            <img
              src={persona.frames.rest}
              alt={`${persona.name}, your interviewer`}
              draggable={false}
              onError={() => setFailed(true)}
              className="relative h-full w-full select-none rounded-full bg-stone-800 object-cover"
              style={{ objectPosition: "50% 28%" }}
            />
          )}
        </div>
      </div>

      {/* Name plate, with the speaking bars a call app puts beside it. Top
          corner on phones, where the bottom edge belongs to the controls. */}
      <div className="pointer-events-none absolute left-3 top-3 flex max-w-[55%] items-center gap-2 rounded-lg bg-black/45 px-2.5 py-1.5 sm:bottom-4 sm:left-4 sm:top-auto sm:max-w-[70%]">
        <span aria-hidden className="flex h-3.5 items-center gap-[2px]">
          {Array.from({ length: BARS }, (_, i) => (
            <span
              key={i}
              ref={(el) => { barRefs.current[i] = el; }}
              className="block h-full w-[3px] origin-center rounded-full bg-white/90"
              style={{ transform: "scaleY(0.25)" }}
            />
          ))}
        </span>
        <span className="truncate text-[13px] font-medium text-white/95">{persona.name}</span>
        {phase === "waiting" && (
          <span className="shrink-0 text-[12px] text-white/55">waiting</span>
        )}
      </div>
    </div>
  );
}
