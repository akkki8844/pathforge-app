import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { EASE, useCalm } from "./motion";

/**
 * Fade and rise a short way into place the first time the element scrolls
 * into view. Kept small and quick on purpose: it should read as the page
 * settling, not as a show. The same properties are animated whatever the
 * motion setting, so a setting that changes after the first render (it does
 * on phones) cannot leave an element stuck half way.
 */
export function Reveal({
  children,
  className,
  delay = 0,
  y = 14,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  const calm = useCalm();
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: calm ? 0 : y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.6, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}
