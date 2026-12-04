import type { ReactNode } from "react";
import { motion, type MotionValue } from "framer-motion";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { EASE, useCalm } from "./motion";
import type { Photo } from "./photos";

/**
 * The sticker kit the page is decorated with: real photographs cut out as
 * stickers, a calendar page, a small progress card and the glossy blue text
 * bubble. All of it is decoration, so none of it is announced to a screen
 * reader; anything that matters is also said in the page's text.
 */

export function PhotoSticker({ photo, className, sizes = "12rem" }: { photo: Photo; className?: string; sizes?: string }) {
  return (
    <img
      src={photo.src}
      srcSet={photo.srcSet}
      sizes={sizes}
      alt=""
      width={320}
      height={320}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn("lp-sticker block size-[5.4rem] object-cover", className)}
    />
  );
}

export function CalendarSticker({ month = "JAN", day = "1", className }: { month?: string; day?: string; className?: string }) {
  return (
    <span className={cn("lp-sticker flex h-[5.5rem] w-[5.1rem] flex-col overflow-hidden bg-white text-center", className)}>
      <span className="bg-[#ff3b30] py-[0.2rem] text-[0.7rem] font-semibold tracking-[0.12em] text-white">{month}</span>
      <span className="lp-serif grid flex-1 place-items-center pb-[0.2rem] text-[2.9rem] leading-none tracking-[-0.04em] text-[#030003]">
        {day}
      </span>
    </span>
  );
}

/**
 * A white card with a quest and its progress, as the Journey shows it. `tick`
 * puts the green done mark in front; leave it off where the card should read
 * as plain type.
 */
export function QuestSticker({
  title,
  meta,
  progress,
  tick = true,
  className,
}: {
  title: string;
  meta: string;
  progress: number;
  tick?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("lp-sticker block w-[15.5rem] rounded-[1.1rem] bg-white p-3 text-left", className)}>
      <span className="flex items-center gap-2.5">
        {tick && (
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#34c759] text-white">
            <Check className="size-4" strokeWidth={3} />
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-[0.84rem] font-semibold leading-tight text-[#030003]">{title}</span>
          <span className="block text-[0.72rem] leading-tight text-[#8e8e93]">{meta}</span>
        </span>
      </span>
      <span className="mt-2.5 block h-[0.3rem] overflow-hidden rounded-full bg-black/[0.07]">
        <span className="block h-full rounded-full bg-[#0b84ff]" style={{ width: `${progress}%` }} />
      </span>
    </span>
  );
}

/** The glossy blue text bubble, its tail on the left or the right. */
export function Gloss({
  children,
  tail = "left",
  className,
}: {
  children: ReactNode;
  tail?: "left" | "right";
  className?: string;
}) {
  return (
    <span className={cn("lp-gloss block", tail === "right" && "lp-gloss-r", className)}>
      {children}
      <svg aria-hidden="true" viewBox="0 0 18 15" className="lp-gloss-tail">
        <path d="M8 0V7.5C8 10.5 5.5 13.2 0.6 14.4C5 14.9 10 14.6 14 14.4H18V0Z" fill="#abcffb" />
        <path d="M8 7.5C8 10.5 5.5 13.2 0.6 14.4C5 14.9 10 14.6 14 14.4" fill="none" stroke="#7ba6db" strokeWidth="1" />
      </svg>
    </span>
  );
}

/**
 * Places a sticker absolutely and pops it in once, then it stays put: no
 * bobbing and no scroll drift (`y`, `bob` and `period` are accepted for old
 * callers and ignored). With reduced motion it simply fades in.
 */
export function Float({
  children,
  className,
  y,
  rotate = 0,
  delay = 0,
  bob = 7,
  period = 6,
}: {
  children: ReactNode;
  className?: string;
  y?: MotionValue<number>;
  rotate?: number;
  delay?: number;
  bob?: number;
  period?: number;
}) {
  const calm = useCalm();
  return (
    <motion.div aria-hidden="true" className={cn("pointer-events-none absolute", className)} >
      <motion.div
        initial={{ opacity: 0, scale: calm ? 1 : 0.8, rotate: calm ? rotate : rotate - 6 }}
        animate={{ opacity: 1, scale: 1, rotate }}
        transition={{ delay, type: "spring", stiffness: 220, damping: 22, opacity: { duration: 0.3, delay } }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Same as Float, but it appears when scrolled into view instead of on load. */
export function FloatInView(props: Parameters<typeof Float>[0]) {
  const calm = useCalm();
  const { children, className, y, rotate = 0, delay = 0, bob = 6, period = 6 } = props;
  return (
    <motion.div aria-hidden="true" className={cn("pointer-events-none absolute", className)} >
      <motion.div
        initial={{ opacity: 0, scale: calm ? 1 : 0.8, rotate: calm ? rotate : rotate - 6 }}
        whileInView={{ opacity: 1, scale: 1, rotate }}
        viewport={{ once: true, margin: "0px 0px -8% 0px" }}
        transition={{ delay, type: "spring", stiffness: 220, damping: 22, opacity: { duration: 0.3, delay, ease: EASE } }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
