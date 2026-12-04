import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion, type Variants } from "framer-motion";
import { cn } from "@/lib/utils";
import { EASE, SPRING_SNAPPY, useCalm } from "./motion";

/**
 * Every looping or pointer-driven movement on the landing page, written with
 * Framer Motion. Each one checks useCalm() and holds still when the visitor
 * (or the phone-wide MotionConfig) asks for less motion.
 */

const MotionLink = motion.create(Link);

/** Hover and press states shared by the black pill buttons. */
export const PRESS: Variants = {
  rest: { scale: 1 },
  hover: { scale: 1.03, transition: SPRING_SNAPPY },
  press: { scale: 0.97, transition: SPRING_SNAPPY },
};

/** The Pathforge mark inside a button tips and grows while the button is hovered. */
export const MARK_TIP: Variants = {
  rest: { rotate: 0, scale: 1 },
  hover: { rotate: -14, scale: 1.1, transition: { type: "spring", stiffness: 320, damping: 16 } },
  press: { rotate: -8, scale: 1.02 },
};

/** A router link that presses like a button. Children can use the same variant names. */
export function PressLink({
  to,
  className,
  children,
  ...rest
}: {
  to: string;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const calm = useCalm();
  return (
    <MotionLink
      to={to}
      className={className}
      initial="rest"
      animate="rest"
      whileHover={calm ? undefined : "hover"}
      whileTap={calm ? undefined : "press"}
      variants={PRESS}
      {...rest}
    >
      {children}
    </MotionLink>
  );
}

/** Wraps the mark so it follows the button's hover and press. */
export function TipMark({ children }: { children: ReactNode }) {
  return (
    <motion.span className="inline-flex" variants={MARK_TIP}>
      {children}
    </motion.span>
  );
}

/** The slow up-and-down a waiting sticker makes. */
export function Bob({
  children,
  bob = 7,
  period = 6,
  delay = 0,
}: {
  children: ReactNode;
  bob?: number;
  period?: number;
  delay?: number;
}) {
  const calm = useCalm();
  if (calm) return <div>{children}</div>;
  return (
    <motion.div
      // A transform string (not `y`) lets Framer hand the loop to the
      // compositor, so it costs no main-thread time while the page scrolls.
      style={{ willChange: "transform" }}
      animate={{ transform: ["translateY(0px)", `translateY(${-bob}px)`, "translateY(0px)"] }}
      transition={{ duration: period, delay, ease: "easeInOut", repeat: Infinity }}
    >
      {children}
    </motion.div>
  );
}

/** One of the three "thinking" dots: rises and brightens in turn. */
export function TypingDot({ index, className }: { index: number; className?: string }) {
  const calm = useCalm();
  return (
    <motion.span
      className={cn("block", className)}
      initial={{ opacity: calm ? 0.6 : 0.3, transform: "translateY(0em)" }}
      animate={calm ? undefined : { opacity: [0.3, 1, 0.3], transform: ["translateY(0em)", "translateY(-0.22em)", "translateY(0em)"] }}
      transition={{ duration: 0.9, delay: index * 0.15, ease: "easeInOut", repeat: Infinity, times: [0, 0.4, 1] }}
    />
  );
}

/** The composer's blinking caret. */
export function Caret({ className }: { className?: string }) {
  const calm = useCalm();
  return (
    <motion.span
      className={className}
      animate={calm ? undefined : { opacity: [1, 1, 0, 0] }}
      transition={{ duration: 1, ease: "linear", repeat: Infinity, times: [0, 0.49, 0.5, 1] }}
    />
  );
}

/** The small pulsing dot beside the conversation that is playing. */
export function LiveDot({ className }: { className?: string }) {
  const calm = useCalm();
  return (
    <motion.span
      className={className}
      animate={calm ? undefined : { opacity: [1, 0.3, 1] }}
      transition={{ duration: 1.2, ease: "easeInOut", repeat: Infinity }}
    />
  );
}

/** One word of a streamed answer arriving. */
export function WordIn({ children, delay }: { children: ReactNode; delay: number }) {
  return (
    <motion.span
      className="inline-block"
      initial={{ opacity: 0, y: "0.3em" }}
      animate={{ opacity: 1, y: "0em" }}
      transition={{ duration: 0.32, delay, ease: EASE }}
    >
      {children}
    </motion.span>
  );
}

/** A photograph that eases in a little closer while its card is hovered. */
export const PHOTO_ZOOM: Variants = {
  rest: { scale: 1 },
  hover: { scale: 1.045, transition: { duration: 0.6, ease: EASE } },
};
