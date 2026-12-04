import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Burger, EASE, Line, Mark, Roll } from "./parts";
import { LaunchMenu } from "./LaunchMenu";
import "./launch-hero.css";
const FIRST_MS = 1300;
const CUT_MS = 780;
const WIPE_S = 0.62;
const AUTO_FIRST_MS = 2200;
const AUTO_STEP_MS = 2600;

// Free-licence photos (Unsplash License), served from /public.
const PHOTOS = {
  archway: { src: "/assets/launch/archway.webp", credit: "Brelyn Bashrum" },
  library: { src: "/assets/launch/library.webp", credit: "Zoshua Colah" },
  campus: { src: "/assets/launch/campus.webp", credit: "Zoshua Colah" },
  desk: { src: "/assets/launch/desk.webp", credit: "Yen Vu" },
  caps: { src: "/assets/launch/caps.webp", credit: "RUT MIIT" },
};

// Order of the intro cuts, each wiping in from a different edge.
const SLIDES = [
  { photo: PHOTOS.archway, pos: "50% 40%", from: "inset(100% 0% 0% 0%)" },
  { photo: PHOTOS.library, pos: "62% 50%", from: "inset(0% 0% 0% 100%)" },
  { photo: PHOTOS.campus, pos: "50% 50%", from: "inset(0% 0% 100% 0%)" },
  { photo: PHOTOS.desk, pos: "50% 62%", from: "inset(0% 100% 0% 0%)" },
  { photo: PHOTOS.caps, pos: "50% 48%", from: "inset(100% 0% 0% 0%)" },
];
const INTRO_MS = FIRST_MS + CUT_MS * (SLIDES.length - 1);

const ROWS = [
  { label: "Essays", to: "/essays", note: "Draft, get feedback, and read essays that got in.", photo: PHOTOS.desk, pos: "50% 72%" },
  { label: "Test prep", to: "/test-prep", note: "SAT, PSAT, ACT, PreACT and CLT practice and full exams.", photo: PHOTOS.library, pos: "30% 50%" },
  { label: "Universities", to: "/universities", note: "Explore schools with real federal data.", photo: PHOTOS.campus, pos: "50% 50%" },
  { label: "Financial aid", to: "/explore/aid", note: "A checklist of every aid form and deadline, school by school.", photo: PHOTOS.archway, pos: "50% 40%" },
  { label: "Scholarships", to: "/scholarships", note: "Find awards and track the ones you apply to.", photo: PHOTOS.caps, pos: "50% 48%" },
  { label: "Advisor", to: "/advisor", note: "Ask anything about admissions and get a straight recommendation.", photo: PHOTOS.desk, pos: "50% 28%" },
  { label: "Planner", to: "/weekly-planner", note: "Turn deadlines into a weekly plan.", photo: PHOTOS.library, pos: "80% 50%" },
];

export function LaunchHero() {
  const reduced = !!useReducedMotion();
  const { user, loading } = useAuth();
  const returning = !loading && !!user;
  const ctaHref = returning ? "/dashboard" : "/auth?role=student&view=signup";

  const [slide, setSlide] = useState(0);
  const [intro, setIntro] = useState(!reduced);
  const [active, setActive] = useState<number | null>(null);
  const [auto, setAuto] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const burger = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => setMenu(false), []);

  const skip = useCallback(() => setIntro(false), []);

  // Anything stacked above the hero (the sandbox banner) shouldn't push the
  // bottom of the stage off-screen.
  const stage = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => {
      const top = Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY));
      el.style.setProperty("--lh-top", `${top}px`);
    };
    measure();
    // The banner mounts after this does, which resizes the body.
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, []);

  // While the menu is open nothing behind it should take focus; when it
  // closes, focus goes back to the button that opened it.
  const wasOpen = useRef(false);
  useEffect(() => {
    const list = stage.current?.querySelector(".lh-listwrap");
    if (menu) list?.setAttribute("inert", "");
    else list?.removeAttribute("inert");
    if (wasOpen.current && !menu) burger.current?.focus({ preventScroll: true });
    wasOpen.current = menu;
  }, [menu]);

  // Decode every photo up front so the cuts and hovers never flash.
  useEffect(() => {
    Object.values(PHOTOS).forEach((p) => {
      const img = new Image();
      img.src = p.src;
    });
  }, []);

  // Cut through the photos, then lift the curtain.
  useEffect(() => {
    if (!intro) return;
    const id = window.setTimeout(
      () => (slide < SLIDES.length - 1 ? setSlide(slide + 1) : setIntro(false)),
      slide === 0 ? FIRST_MS : CUT_MS,
    );
    return () => window.clearTimeout(id);
  }, [intro, slide]);

  useEffect(() => {
    if (!intro) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && skip();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [intro, skip]);

  // Attract mode: with nobody pointing at the list, walk down the rows by
  // themselves so the page is never still (and phones get the hover state).
  useEffect(() => {
    if (intro || reduced || menu || active !== null) {
      setAuto(null);
      return;
    }
    const id = window.setTimeout(
      () => setAuto((a) => (a === null ? 0 : (a + 1) % ROWS.length)),
      auto === null ? AUTO_FIRST_MS : AUTO_STEP_MS,
    );
    return () => window.clearTimeout(id);
  }, [intro, reduced, menu, active, auto]);

  // Photo layers lean away from the pointer.
  const px = useSpring(useMotionValue(0), { stiffness: 90, damping: 20, mass: 0.6 });
  const py = useSpring(useMotionValue(0), { stiffness: 90, damping: 20, mass: 0.6 });
  const onMove = (e: React.PointerEvent) => {
    if (reduced) return;
    px.set((e.clientX / window.innerWidth - 0.5) * -26);
    py.set((e.clientY / window.innerHeight - 0.5) * -18);
  };

  // The button leans toward the pointer.
  const mx = useSpring(useMotionValue(0), { stiffness: 220, damping: 16, mass: 0.4 });
  const my = useSpring(useMotionValue(0), { stiffness: 220, damping: 16, mass: 0.4 });
  const onCtaMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced) return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - (r.left + r.width / 2)) * 0.28);
    my.set((e.clientY - (r.top + r.height / 2)) * 0.4);
  };
  const onCtaLeave = () => {
    mx.set(0);
    my.set(0);
  };

  const shown = active ?? auto;
  const current = SLIDES[slide];

  return (
    <section ref={stage} className="lh" aria-label="Pathforge" onPointerMove={onMove}>
      <div className="lh-listwrap" data-active={shown !== null}>
        <motion.div className="lh-hover" style={{ x: px, y: py }} aria-hidden>
          <AnimatePresence initial={false}>
            {shown !== null && (
              <motion.div
                key={shown}
                className="lh-photo lh-duo"
                initial={{ clipPath: "inset(100% 0% 0% 0%)" }}
                animate={{ clipPath: "inset(0% 0% 0% 0%)" }}
                exit={{ opacity: 0, transition: { duration: 0.45, ease: "easeOut", delay: 0.2 } }}
                transition={{ duration: 0.7, ease: EASE }}
              >
                <motion.img
                  src={ROWS[shown].photo.src}
                  alt=""
                  style={{ objectPosition: ROWS[shown].pos }}
                  initial={{ scale: 1.25 }}
                  animate={{ scale: 1.05 }}
                  transition={{ duration: 1.8, ease: EASE }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        <div className="lh-bar">
          <Link to="/" aria-label="Pathforge"><Mark /></Link>
          <div className="lh-bar-right">
            <Link to={returning ? "/dashboard" : "/auth?role=student&view=login"}>
              {returning ? "Open workspace" : "Sign in"}
            </Link>
            <Burger open={false} onClick={() => setMenu(true)} controls="lh-menu" buttonRef={burger} />
          </div>
        </div>

        <ul className="lh-list" data-active={shown !== null}>
          {ROWS.map((row, i) => (
            <motion.li
              key={row.label}
              className="lh-item"
              initial={reduced ? false : { y: "70%", opacity: 0 }}
              animate={intro ? { y: "70%", opacity: 0 } : { y: 0, opacity: 1 }}
              transition={{ duration: 0.8, ease: EASE, delay: intro ? 0 : 0.35 + i * 0.05 }}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
            >
              <Link to={row.to} className={`lh-row${shown === i ? " is-active" : ""}`} tabIndex={intro ? -1 : 0}>
                <Roll text={row.label} />
                <sup>{String(i + 1).padStart(2, "0")}</sup>
              </Link>
              <AnimatePresence initial={false}>
                {shown === i && (
                  <motion.p
                    className="lh-note"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.3, ease: EASE }}
                  >
                    <span>{row.note}</span>
                  </motion.p>
                )}
              </AnimatePresence>
            </motion.li>
          ))}
        </ul>

        <div className="lh-cta" onPointerMove={onCtaMove} onPointerLeave={onCtaLeave}>
          <motion.div style={{ x: mx, y: my }}>
            <Link to={ctaHref} tabIndex={intro ? -1 : 0}>
              <span>{returning ? "Open workspace" : "Start free"}</span>
              <span aria-hidden className="lh-arrow">{"→"}</span>
            </Link>
          </motion.div>
        </div>
      </div>

      <AnimatePresence>
        {menu && (
          <LaunchMenu id="lh-menu" reduced={reduced} signedIn={returning} ctaHref={ctaHref} onClose={closeMenu} />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {intro && (
          <motion.div
            key="curtain"
            className="lh-curtain"
            exit={{ y: "-100%" }}
            transition={{ duration: 0.95, ease: EASE, delay: 0.14 }}
          />
        )}
        {intro && (
          <motion.div
            key="intro"
            className="lh-intro"
            exit={{ y: "-100%" }}
            transition={{ duration: 0.95, ease: EASE }}
          >
            <motion.div className="lh-photos" style={{ x: px, y: py }}>
              {SLIDES.slice(0, slide + 1).map((s, i) => (
                <motion.div
                  key={s.photo.src}
                  className="lh-photo lh-duo"
                  style={{ zIndex: i }}
                  initial={{ clipPath: s.from }}
                  animate={{ clipPath: "inset(0% 0% 0% 0%)" }}
                  transition={{ duration: WIPE_S, ease: EASE }}
                >
                  <motion.img
                    src={s.photo.src}
                    alt=""
                    style={{ objectPosition: s.pos }}
                    initial={{ scale: 1.3 }}
                    animate={{ scale: 1.04 }}
                    transition={{ duration: 1.5, ease: EASE }}
                  />
                </motion.div>
              ))}
            </motion.div>
            <div className="lh-grain" />

            <div className="lh-type">
              <h1 className="lh-huge">
                <Line reduced={reduced} delay={0.1}>Pathforge</Line>
                <Line reduced={reduced} delay={0.18}>{"Class©2027"}</Line>
              </h1>
              <div className="lh-meta">
                <Mark />
                <p>College prep, in one workspace</p>
              </div>
              <p className="lh-big" aria-hidden>
                <Line reduced={reduced} delay={0.35}>Find your</Line>
                <Line reduced={reduced} delay={0.43}>way in.</Line>
              </p>
            </div>

            <div className="lh-foot">
              <button type="button" onClick={skip}>Skip intro</button>
              <span className="lh-count" aria-hidden>
                {String(slide + 1).padStart(2, "0")} / {String(SLIDES.length).padStart(2, "0")}
              </span>
              <span className="lh-credit">Photo: {current.photo.credit} / Unsplash</span>
            </div>

            <motion.div
              className="lh-progress"
              aria-hidden
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: INTRO_MS / 1000, ease: "linear" }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
