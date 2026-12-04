import { motion } from "framer-motion";
import pathforgeMark from "@/assets/pathforge-logo.webp";

export const EASE = [0.16, 1, 0.3, 1] as const;

// Solid silhouette of the logo, so the mark matches the one-colour type.
export function Mark({ className }: { className?: string }) {
  const mask = `url(${pathforgeMark})`;
  return <span aria-hidden className={`lh-mark ${className ?? ""}`} style={{ WebkitMaskImage: mask, maskImage: mask }} />;
}

// A masked line of type that rises into place.
export function Line({ children, delay = 0, reduced }: { children: string; delay?: number; reduced: boolean }) {
  return (
    <span className="lh-mask">
      <motion.span
        className="lh-line"
        initial={reduced ? false : { y: "110%" }}
        animate={{ y: 0 }}
        transition={{ duration: 0.85, ease: EASE, delay }}
      >
        {children}
      </motion.span>
    </span>
  );
}

// Each letter holds a second copy just below it; hovering the row rolls the
// copy up, letter by letter.
export function Roll({ text }: { text: string }) {
  return (
    <span className="lh-roll" aria-label={text}>
      {Array.from(text).map((c, k) => {
        const ch = c === " " ? " " : c;
        return (
          <span key={k} className="lh-ch" aria-hidden style={{ "--i": k } as React.CSSProperties}>
            <span data-c={ch}>{ch}</span>
          </span>
        );
      })}
    </span>
  );
}

// Three lines that fold into a cross. `open` is driven by the caller so the
// same button can sit under the menu and morph as the panel arrives.
export function Burger({
  open,
  onClick,
  controls,
  buttonRef,
}: {
  open: boolean;
  onClick: () => void;
  controls?: string;
  buttonRef?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`lh-burger${open ? " is-open" : ""}`}
      onClick={onClick}
      aria-expanded={open}
      aria-controls={controls}
      aria-label={open ? "Close menu" : "Open menu"}
    >
      <span className="lh-burger-label" aria-hidden>
        <span>Menu</span>
        <span>Close</span>
      </span>
      <span className="lh-lines" aria-hidden>
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}
