import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { NAVBAR_MAIN_LINKS, NAVBAR_OTHER_GROUPS } from "@/components/layout/Navbar";
import { ROUTINE_DESTINATIONS } from "@/lib/routine/nav";
import { COMMUNICATIONS_DESTINATIONS } from "@/lib/comms/nav";
import { TEST_PREP_TESTS } from "@/lib/testprep/nav";
import { testPrepEnabled } from "@/lib/testprep/preview";
import { Burger, EASE, Mark, Roll } from "./parts";

type Group = { title: string; links: { href: string; label: string; disabled?: boolean }[] };

// Same pages as the site's navbar, regrouped. Signed-in-only departments are
// left out for guests, exactly as the navbar does.
function buildGroups(signedIn: boolean): Group[] {
  const explore: Group = {
    title: "Explore",
    links: [
      { href: "/universities", label: "Universities" },
      { href: "/explore/aid", label: "Financial Aid" },
    ],
  };
  if (!signedIn) return [explore, ...NAVBAR_OTHER_GROUPS];
  return [
    explore,
    {
      title: "Communications",
      links: COMMUNICATIONS_DESTINATIONS.filter((d) => d.href !== "/communications/chats").map((d) => ({
        href: d.href,
        label: d.label,
      })),
    },
    { title: "Routine", links: ROUTINE_DESTINATIONS.map((d) => ({ href: d.href, label: d.label })) },
    ...(testPrepEnabled()
      ? [{ title: "Test Prep", links: TEST_PREP_TESTS.map((t) => ({ href: t.href, label: t.label, disabled: !t.available })) }]
      : []),
    ...NAVBAR_OTHER_GROUPS,
  ];
}

const LEGAL = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/cookies", label: "Cookies" },
];

export function LaunchMenu({
  id,
  reduced,
  signedIn,
  ctaHref,
  onClose,
}: {
  id: string;
  reduced: boolean;
  signedIn: boolean;
  ctaHref: string;
  onClose: () => void;
}) {
  // The button under the panel starts as three lines and folds to a cross once
  // the panel has arrived.
  const [armed, setArmed] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const groups = buildGroups(signedIn);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setArmed(true));
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const dur = reduced ? 0 : 0.8;

  return (
    <>
      <motion.div
        className="lh-menu-trail"
        aria-hidden
        initial={{ y: "-100%" }}
        animate={{ y: 0 }}
        exit={{ y: "-100%", transition: { duration: dur, ease: EASE, delay: 0.1 } }}
        transition={{ duration: dur, ease: EASE }}
      />
      <motion.div
        id={id}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className="lh-menu"
        initial={{ y: "-100%" }}
        animate={{ y: 0 }}
        exit={{ y: "-100%", transition: { duration: dur, ease: EASE } }}
        transition={{ duration: dur, ease: EASE, delay: reduced ? 0 : 0.09 }}
      >
        <div className="lh-menu-bar">
          <Link to="/" aria-label="Pathforge" onClick={onClose}><Mark /></Link>
          <Burger open={armed} onClick={onClose} controls={id} buttonRef={closeRef} />
        </div>

        <div className="lh-menu-body">
          <nav className="lh-menu-main" aria-label="Main">
            <ul data-active={hover !== null}>
              {NAVBAR_MAIN_LINKS.map((l, i) => (
                <li key={l.href} className="lh-menu-item">
                  <motion.div
                    initial={reduced ? false : { y: "105%" }}
                    animate={{ y: 0 }}
                    transition={{ duration: 0.85, ease: EASE, delay: reduced ? 0 : 0.38 + i * 0.045 }}
                  >
                    <Link
                      to={l.href}
                      className={`lh-row lh-menu-row${hover === i ? " is-active" : ""}`}
                      onClick={onClose}
                      onPointerEnter={() => setHover(i)}
                      onPointerLeave={() => setHover(null)}
                      onFocus={() => setHover(i)}
                      onBlur={() => setHover(null)}
                    >
                      <Roll text={l.label} />
                      <sup>{String(i + 1).padStart(2, "0")}</sup>
                    </Link>
                  </motion.div>
                </li>
              ))}
            </ul>
          </nav>

          <nav className="lh-menu-groups" aria-label="More">
            {groups.map((g, gi) => (
              <motion.section
                key={g.title}
                className="lh-menu-group"
                initial={reduced ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.7, ease: EASE, delay: reduced ? 0 : 0.5 + gi * 0.06 }}
              >
                <h2>{g.title}</h2>
                <ul>
                  {g.links.map((l) =>
                    l.disabled ? (
                      <li key={l.href} className="is-off">{l.label}</li>
                    ) : (
                      <li key={l.href}>
                        <Link to={l.href} onClick={onClose}>
                          <span>{l.label}</span>
                        </Link>
                      </li>
                    ),
                  )}
                </ul>
              </motion.section>
            ))}
          </nav>
        </div>

        <div className="lh-menu-foot">
          <p>College prep, in one workspace</p>
          <div className="lh-menu-actions">
            {!signedIn && <Link to="/auth?role=student&view=login" onClick={onClose}>Sign in</Link>}
            <Link to={ctaHref} className="lh-menu-cta" onClick={onClose}>
              <span>{signedIn ? "Open workspace" : "Start free"}</span>
              <span aria-hidden className="lh-arrow">{"→"}</span>
            </Link>
          </div>
          <ul className="lh-menu-legal">
            {LEGAL.map((l) => (
              <li key={l.href}><Link to={l.href} onClick={onClose}>{l.label}</Link></li>
            ))}
          </ul>
        </div>
      </motion.div>
    </>
  );
}
