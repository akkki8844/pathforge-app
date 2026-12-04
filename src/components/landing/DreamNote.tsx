import { useRef } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { EASE, useCalm, useMounted } from "./motion";
import { Caret } from "./motionKit";
import { DragSticker, FaceSticker, NoteSticker, StampSticker } from "./collegeStickers";
import { NotoSticker } from "./emoji";
import { MemeWindow } from "./memes";
import { clipMax, openMax } from "./maxStore";

/**
 * Why Pathforge exists, as a note from a founder in a notes window. Behind it,
 * two long trails of envelopes (all the college mail a student sends and
 * gets) sweep out from either side of the window and fade away.
 */

type Trail = { from: string; to: string; side: "left" | "right" };

const TRAILS: Trail[] = [
  { side: "left", from: "#7fb0ff", to: "#d9b4ff" },
  { side: "right", from: "#6fdcc1", to: "#ffd56b" },
];

const COUNT = 17;

/** Mix two #rrggbb colours. */
function mix(a: string, b: string, t: number) {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const c = [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function Envelope({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 72 50" className="block h-auto w-full" aria-hidden="true">
      <rect x="1" y="1" width="70" height="48" rx="5" fill={color} />
      <path d="M2 4l34 24L70 4" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinejoin="round" />
      <path d="M2 47l24-20M70 47L46 27" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1.5" />
      <rect x="1" y="1" width="70" height="48" rx="5" fill="none" stroke="rgba(0,0,0,0.08)" />
    </svg>
  );
}

function EnvelopeTrail({ trail }: { trail: Trail }) {
  const calm = useCalm();
  const left = trail.side === "left";
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {Array.from({ length: COUNT }).map((_, i) => {
        const t = i / (COUNT - 1);
        // From beside the window, out and up a little, then down and away.
        const x = 37 - 31 * t;
        const y = 30 - 14 * Math.sin(t * Math.PI * 0.55) + 52 * t * t;
        const fade = t > 0.62 ? 1 - (t - 0.62) / 0.42 : 1;
        return (
          <motion.span
            key={i}
            className="absolute w-[4.6rem] xl:w-[5.2rem]"
            style={{
              [left ? "left" : "right"]: `${x}%`,
              top: `${y}%`,
              zIndex: COUNT - i,
            }}
            initial={{ opacity: 0, x: calm ? 0 : left ? 40 : -40 }}
            whileInView={{ opacity: Math.max(0.12, fade), x: 0 }}
            viewport={{ once: true, margin: "0px 0px -10% 0px" }}
            transition={{ duration: 0.55, delay: 0.15 + i * 0.035, ease: EASE }}
          >
            <span className="block" style={{ transform: `rotate(${(left ? -1 : 1) * (6 - t * 16)}deg)` }}>
              <Envelope color={mix(trail.from, trail.to, t)} />
            </span>
          </motion.span>
        );
      })}
    </div>
  );
}

export function DreamNote() {
  const ref = useRef<HTMLElement>(null);
  const mounted = useMounted();
  const calm = useCalm();

  return (
    <section
      ref={ref}
      aria-labelledby="lp-dream-title"
      className="relative mx-auto mt-[3rem] max-w-[96rem] overflow-hidden px-5 pb-[7rem] pt-[2rem] sm:px-6 lg:mt-[4rem]"
    >
      <div className="absolute inset-0 hidden md:block">
        {TRAILS.map((t) => (
          <EnvelopeTrail key={t.side} trail={t} />
        ))}
      </div>

      {mounted && (
        <>
        <div className="pointer-events-none absolute inset-0 z-[19] hidden lg:block [&>*]:pointer-events-auto">
          <DragSticker bounds={ref} label="cockatoo clip" className="left-[2%] top-[5rem] xl:left-[6%]" rotate={-5} delay={0.35} hoverScale={1.1} onTap={() => openMax(clipMax("cockatoo", "me leaving for college"))}>
            <MemeWindow name="cockatoo" caption="me leaving for college" file="move-in-day.mp4" w={120} h={160} />
          </DragSticker>
          <DragSticker bounds={ref} label="chickens clip" className="right-[2%] top-[24rem] xl:right-[5%]" rotate={4} delay={0.45} hoverScale={1.1} onTap={() => openMax(clipMax("chickens", "the group chat on decision day"))}>
            <MemeWindow name="chickens" caption="the group chat on decision day" file="decision-day-chat.mp4" w={176} h={126} />
          </DragSticker>
        </div>
        <div className="pointer-events-none absolute inset-0 hidden xl:block [&>*]:pointer-events-auto">
          <DragSticker bounds={ref} label="stamp" className="left-[27%] top-[9rem]" rotate={-12} delay={0.3}>
            <StampSticker />
          </DragSticker>
          <DragSticker bounds={ref} label="sticky note" className="right-[24%] top-[31rem]" rotate={5} delay={0.4}>
            <NoteSticker>dream school list: started</NoteSticker>
          </DragSticker>
          <DragSticker bounds={ref} label="face" className="left-[25%] top-[36rem]" rotate={0} delay={0.5}>
            <FaceSticker>\(^o^)/</FaceSticker>
          </DragSticker>
          <DragSticker bounds={ref} label="rocket" className="right-[27%] top-[8rem]" rotate={10} delay={0.45}>
            <NotoSticker code="1f680" size={64} />
          </DragSticker>
          <DragSticker bounds={ref} label="holding back tears" className="left-[30%] top-[24rem]" rotate={-6} delay={0.55}>
            <NotoSticker code="1f979" size={60} />
          </DragSticker>
        </div>
        </>
      )}

      <div className="relative z-[20] mx-auto flex max-w-[30rem] flex-col items-center">
        <span
          id="lp-dream-title"
          className="rounded-full border border-black/25 px-3 py-1 text-[0.75rem] font-medium uppercase tracking-[0.04em] text-[#3a3a3c]"
        >
          the dream
        </span>

        <motion.article
          className="mt-6 w-full overflow-hidden rounded-[0.6rem] border border-black/[0.18] bg-white shadow-[0_1.5rem_3rem_-1.6rem_rgba(15,23,42,0.45)]"
          initial={{ opacity: 0, y: calm ? 0 : 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "0px 0px -10% 0px" }}
          transition={{ duration: 0.7, ease: EASE }}
        >
          <div className="relative flex h-8 items-center border-b border-black/[0.1] bg-gradient-to-b from-[#f3ecd2] to-[#e7deba] px-3">
            <span aria-hidden="true" className="flex gap-1.5">
              <span className="size-2.5 rounded-full bg-[#ff5f57]" />
              <span className="size-2.5 rounded-full bg-[#febc2e]" />
              <span className="size-2.5 rounded-full bg-[#28c840]" />
            </span>
            <span className="absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5 text-[0.78rem] text-[#6e6e73]">
              <span aria-hidden="true" className="inline-block h-3 w-3 rounded-[2px] border border-[#d8b84a] bg-[#fff6c7]" />
              notes
            </span>
          </div>

          <div className="space-y-4 px-6 pb-7 pt-6 text-[1.06rem] leading-[1.6] text-[#6e6e73] sm:text-[1.12rem]">
            <p>
              every student applying to college gets the same deadlines, the same forms and the same blank essay
              box. very few get someone to walk them through it.
            </p>
            <p>we just believe that's a guidance problem, not a talent problem.</p>
            <p>
              so we're building pathforge to give every student what the lucky few get:{" "}
              <mark className="rounded-[2px] bg-[#fff3a0] px-0.5 text-[#1d1d1f]">
                a guide that knows your story and shows you one clear next step at a time.
              </mark>
            </p>
            <p>it will never write your essays for you. it will make sure you're never stuck wondering what to do next.</p>
            <p>
              it's free for every student, forever. try it and tell us what you think.
              <Caret className="ml-0.5 inline-block h-[1.1em] w-px translate-y-[0.2em] bg-[#1d1d1f]" />
            </p>

            <div className="flex items-end justify-between gap-4 pt-6">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/landing/founder-govind.webp"
                  alt="Govind Mulchandani"
                  width={44}
                  height={44}
                  loading="lazy"
                  decoding="async"
                  className="size-11 rounded-full object-cover ring-2 ring-white shadow-[0_0.3rem_0.7rem_-0.2rem_rgba(15,23,42,0.4)]"
                />
                <span className="leading-tight">
                  <span className="block text-[0.95rem] text-[#1d1d1f]">govind,</span>
                  <span className="block whitespace-nowrap text-[0.9rem]">co-founder</span>
                </span>
              </div>
              <span
                aria-hidden="true"
                className={cn("-rotate-6 whitespace-nowrap text-[1.55rem] leading-none text-[#111] sm:text-[2.1rem]")}
                style={{ fontFamily: "\"Segoe Script\", \"Bradley Hand\", \"Snell Roundhand\", \"Brush Script MT\", cursive" }}
              >
                pathforge
              </span>
            </div>
          </div>
        </motion.article>
      </div>
    </section>
  );
}
