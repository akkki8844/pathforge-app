import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { MarkTile } from "./brand";
import { EASE, useCalm } from "./motion";
import "./hero.css";

interface NavItem {
  label: string;
  to: string;
  /** An anchor on this page rather than a route. */
  hash?: boolean;
}

const LINKS: NavItem[] = [
  { label: "explore", to: "#departments", hash: true },
  { label: "pricing", to: "/pricing" },
  { label: "counsellors", to: "/teacher/auth" },
  { label: "faq", to: "#faq", hash: true },
  { label: "about", to: "/about" },
  { label: "download the app", to: "/download" },
];

/**
 * The landing header: the mark and the name on the left, and on the right
 * the call to action and a three-line menu button, all in liquid glass. The
 * menu opens as a glass panel under the button with every link as its own
 * glass button. It closes on a pick, on Escape and on a click outside.
 */
export function LandingNav({ workspaceHref, isReturning }: { workspaceHref: string; isReturning: boolean }) {
  const calm = useCalm();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const cta = isReturning ? "open workspace" : "start free";
  const ctaLabel = isReturning ? "Open your Pathforge workspace" : "Create your free Pathforge account";
  const items: NavItem[] = isReturning ? LINKS : [...LINKS, { label: "log in", to: "/auth" }];

  // Close on Escape (focus back to the button) and on a click outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  // Move focus into the menu when it opens.
  useEffect(() => {
    if (open) panelRef.current?.querySelector<HTMLElement>("a")?.focus({ preventScroll: true });
  }, [open]);

  const press = calm ? undefined : { scale: 0.96 };
  const lift = calm ? undefined : { scale: 1.03 };

  return (
    <header className="nav-wrap sticky top-0 z-40 w-full">
      <div className="flex items-center justify-between gap-3 px-3 py-3 sm:px-5">
        <motion.div whileHover={lift} whileTap={press} transition={{ type: "spring", stiffness: 420, damping: 28 }}>
          <Link to="/" aria-label="Pathforge home" className="nav-glass nav-logo flex items-center gap-2.5 py-1.5 pl-1.5 pr-4">
            <NavMark />
            <span className="nav-name">pathforge</span>
          </Link>
        </motion.div>

        <div ref={wrapRef} className="relative flex items-center gap-2">
          <motion.div whileHover={lift} whileTap={press} transition={{ type: "spring", stiffness: 420, damping: 28 }}>
            <Link to={workspaceHref} aria-label={ctaLabel} className="nav-glass nav-cta whitespace-nowrap">
              {cta}
            </Link>
          </motion.div>

          <motion.button
            ref={toggleRef}
            type="button"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((v) => !v)}
            className="nav-glass nav-burger"
            whileHover={lift}
            whileTap={press}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
          >
            <span aria-hidden="true" className="nav-lines">
              <motion.i animate={open ? { y: 6, rotate: 45 } : { y: 0, rotate: 0 }} transition={{ duration: 0.28, ease: EASE }} />
              <motion.i animate={open ? { opacity: 0, scaleX: 0.4 } : { opacity: 1, scaleX: 1 }} transition={{ duration: 0.2, ease: EASE }} />
              <motion.i animate={open ? { y: -6, rotate: -45 } : { y: 0, rotate: 0 }} transition={{ duration: 0.28, ease: EASE }} />
            </span>
          </motion.button>

          <AnimatePresence>
            {open && (
              <motion.div
                ref={panelRef}
                id={menuId}
                key="menu"
                className="nav-glass nav-panel"
                style={{ transformOrigin: "top right" }}
                initial={{ opacity: 0, scale: calm ? 1 : 0.9, y: calm ? 0 : -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: calm ? 1 : 0.95, y: calm ? 0 : -4, transition: { duration: 0.16 } }}
                transition={calm ? { duration: 0.15 } : { type: "spring", stiffness: 380, damping: 30 }}
              >
                <nav aria-label="Primary navigation">
                  <ul className="flex flex-col gap-1.5">
                    {items.map((item, i) => (
                      <motion.li
                        key={item.label}
                        initial={{ opacity: 0, x: calm ? 0 : 10 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.3, delay: calm ? 0 : 0.04 + i * 0.035, ease: EASE }}
                      >
                        {item.hash ? (
                          <a href={item.to} className="nav-item" onClick={() => setOpen(false)}>
                            {item.label}
                          </a>
                        ) : (
                          <Link to={item.to} className="nav-item" onClick={() => setOpen(false)}>
                            {item.label}
                          </Link>
                        )}
                      </motion.li>
                    ))}
                  </ul>
                </nav>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}

/** The mark, squashing twice every seven seconds and glancing about on hover. */
function NavMark() {
  return (
    <span className="nav-squish">
      <span className="nav-look">
        <MarkTile className="size-[30px]" rounded="rounded-full" />
      </span>
    </span>
  );
}
