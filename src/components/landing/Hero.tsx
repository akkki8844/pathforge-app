import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Download, Maximize2, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { EASE, useCalm, useMounted, useStill } from "./motion";
import { MarkTile } from "./brand";
import { FOUNDERS_VIDEO, HERO_VIDEO } from "./heroVideo";
import { clipMax, openMax, useMax, type MaxItem } from "./maxStore";
import {
  BluebookSticker,
  EnvelopeSticker,
  FaceSticker,
  FolderSticker,
  BackedBySticker,
  ScoreSticker,
  StampSticker,
} from "./collegeStickers";
import "./hero.css";

/**
 * The opening, laid out like a desktop: the name set large in the middle of
 * a dotted desk, one line under it, the two ways in, and one big window
 * below. Around it lie small app windows with photos in them, a few
 * application stickers and text faces, each of which can be picked up and
 * moved. Phones get a handful of small pieces along the top only.
 */
export function Hero({
  workspaceHref,
  isReturning,
}: {
  workspaceHref: string;
  isReturning: boolean;
}) {
  const calm = useCalm();
  const mounted = useMounted();
  const deskRef = useRef<HTMLElement>(null);
  const openFounders = () => openMax(FOUNDERS_MAX);

  const rise = (i: number) => ({
    initial: { opacity: 0, y: calm ? 0 : 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.45, delay: 0.05 + i * 0.06, ease: "easeOut" as const },
  });

  return (
    <section
      ref={deskRef}
      aria-labelledby="lp-hero-title"
      className="lp-desk hero-desk relative px-5 pb-12 pt-[7.5rem] text-center sm:pt-[9rem] lg:pt-[13.9rem]"
    >
      {mounted && <HeroScatter bounds={deskRef} calm={calm} />}
      <button type="button" className="sr-only hidden xl:inline" onClick={openFounders}>
        {`Watch: ${FOUNDERS_VIDEO.title}`}
      </button>

      <div className="pointer-events-none relative z-[3]">
        <motion.h1 id="lp-hero-title" className="hero-title relative mx-auto w-fit" {...rise(0)}>
          pathforge
          <svg aria-hidden="true" className="hero-scribble" viewBox="0 0 600 40" preserveAspectRatio="none" fill="none">
            <motion.path
              d="M8 26 C 120 10, 260 8, 380 18 S 560 30, 592 14"
              stroke="#0b84ff"
              strokeWidth="7"
              strokeLinecap="round"
              initial={{ pathLength: calm ? 1 : 0, opacity: calm ? 0 : 1 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ pathLength: { duration: 0.9, delay: 0.55, ease: [0.65, 0, 0.35, 1] }, opacity: { duration: 0.3, delay: 0.55 } }}
            />
          </svg>
        </motion.h1>

        <motion.p className="hero-sub mx-auto mt-2 max-w-[40rem] text-balance" {...rise(1)}>
          an ai college guide that takes you from first club to decision day
        </motion.p>

        <motion.div
          className="hero-btns pointer-events-auto mt-8 flex flex-col items-center justify-center gap-4 sm:flex-row sm:items-start"
          {...rise(2)}
        >
          <div className="flex flex-col items-center gap-2">
            <Link
              to={workspaceHref}
              aria-label={isReturning ? "Open your Pathforge workspace" : "Create your free Pathforge account"}
              className="lp-aqua group"
            >
              <MarkTile className="size-7 ring-1 ring-white/40" rounded="rounded-full" />
              {isReturning ? "open your workspace" : "start free"}
            </Link>
            <span className="hero-note">free for every student, forever</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <Link to="/download" className="lp-aqua lp-aqua-white group">
              <Download aria-hidden="true" className="size-5 text-[#0b84ff]" strokeWidth={2.2} />
              get the desktop app
            </Link>
            <span className="hero-note">for mac, windows and linux</span>
          </div>
        </motion.div>
      </div>

      <motion.div
        className="relative z-[3] mx-auto mt-11 w-full max-w-[800px] lg:mt-10"
        initial={{ opacity: 0, y: calm ? 0 : 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.2, ease: EASE }}
      >
        <HeroVideo />
        <p className="hero-caption mt-2 text-[13px]">pathforge.mov</p>
        <button
          type="button"
          onClick={openFounders}
          className="hero-founders-link mx-auto mt-3 flex w-fit items-center gap-1.5 xl:hidden"
        >
          <Play aria-hidden="true" className="size-3 fill-current" strokeWidth={0} />
          meet the founders
        </button>
      </motion.div>
    </section>
  );
}

/* -- The scattered desk ---------------------------------------------------- */

/**
 * One item on the desk. `x`/`y` are where it sits in a 1440px-wide frame
 * (y measured from the top of the section) and `w` its rough width; items
 * on the right half are pinned from the right edge so narrower screens pull
 * them in rather than cut them off.
 */
interface Spot {
  key: string;
  label: string;
  x: number;
  y: number;
  w: number;
  rotate?: number;
  /** Only from 1280px up. */
  xl?: boolean;
  /** Only from 1400px up, where it clears the big window. */
  wide?: boolean;
  /** Only between 1024px and 1279px, a second place for a piece that would hit the title there. */
  lgOnly?: boolean;
  /** A click (not a drag) opens this, maximized. */
  max?: () => MaxItem;
  node: ReactNode;
}

const FRAME = 1440;

/** Section-relative y = page y in the reference minus the 52px menubar. */
const SPOTS: Spot[] = [
  { key: "winB", label: "submitting at 11:59", x: 528, y: 27, w: 182, max: () => clipMax("keaton", "me hitting submit at 11:59 pm"), node: <HeroWindow video="keaton" name="submitted-at-1159.mp4" meme="me hitting submit at 11:59 pm" w={172} h={110} kb={0} /> },
  { key: "winC", label: "racing the deadline", x: 997, y: 60, w: 246, max: () => clipMax("horse", "me sprinting to the ed deadline"), node: <HeroWindow video="horse" name="ed-deadline-speedrun.mp4" meme="me sprinting to the ed deadline" w={236} h={136} kb={0} /> },
  { key: "commonapp", label: "Common App", x: 1062, y: 268, w: 136, rotate: -6, xl: true, node: <CommonAppLogo /> },
  { key: "bluebookLogo", label: "Bluebook", x: 904, y: 186, w: 76, rotate: 6, xl: true, node: <BluebookLogo /> },
  { key: "bluebookLogoLg", label: "Bluebook", x: 1300, y: 420, w: 76, rotate: 6, lgOnly: true, node: <BluebookLogo /> },
  { key: "commonappLg", label: "Common App", x: 40, y: 396, w: 136, rotate: -6, lgOnly: true, node: <CommonAppLogo /> },
  { key: "winF", label: "meet the founders", x: 1244, y: 256, w: 186, xl: true, max: () => FOUNDERS_MAX, node: <HeroWindow video="founders" name="meet-the-founders.mov" play w={176} h={99} kb={0} /> },
  { key: "winA", label: "how it works", x: 126, y: 76, w: 124, max: () => ({ kind: "node", title: "How Pathforge works", node: <HeroReel /> }), node: <HeroWindow reel name="how-it-works.mov" w={114} h={196} kb={0} /> },
  { key: "toast", label: "notification", x: 22, y: 352, w: 236, xl: true, node: <HeroToast /> },
  { key: "backed", label: "Backed by Indus International School Pune", x: 292, y: 18, w: 190, rotate: 3, node: <BackedBySticker /> },
  { key: "face1", label: "face", x: 380, y: 126, w: 60, node: <FaceSticker className="hero-face">^ {"\u03c9"} ^</FaceSticker> },
  { key: "print1", label: "photo", x: 18, y: 70, w: 100, rotate: -5, xl: true, node: <HeroPrint src="/assets/landing/stickers/lawn.webp" w={92} h={64} /> },
  { key: "folder1", label: "folder", x: 300, y: 222, w: 60, node: <FolderSticker label="essays" /> },
  { key: "face2", label: "face", x: 866, y: 82, w: 70, xl: true, node: <FaceSticker className="hero-face">{"\u00af\\_(\u30c4)_/\u00af"}</FaceSticker> },
  { key: "stamp", label: "stamp", x: 872, y: 118, w: 54, rotate: -8, xl: true, node: <StampSticker className="w-[54px]" /> },
  { key: "score", label: "score report", x: 1240, y: 142, w: 62, rotate: 7, node: <ScoreSticker className="w-[62px]" /> },
  { key: "print2", label: "photo", x: 1322, y: 40, w: 100, rotate: 4, xl: true, node: <HeroPrint src="/assets/landing/stickers/hall.webp" w={92} h={64} /> },
  { key: "envelope", label: "admit envelope", x: 272, y: 300, w: 76, rotate: -7, xl: true, node: <EnvelopeSticker className="w-[76px]" /> },
  { key: "face3", label: "face", x: 292, y: 466, w: 50, wide: true, node: <FaceSticker className="hero-face">({"\u00ac"}_{"\u00ac"})</FaceSticker> },
  { key: "face4", label: "face", x: 1180, y: 400, w: 60, wide: true, node: <FaceSticker className="hero-face">{"{ ^-^ }"}</FaceSticker> },
  { key: "folder2", label: "folder", x: 1150, y: 478, w: 60, wide: true, node: <FolderSticker label="rec letters" /> },
  { key: "bluebook", label: "exam booklet", x: 214, y: 600, w: 64, rotate: -12, wide: true, node: <BluebookSticker className="w-[64px]" /> },
];

/** Phones and tablets: four small pieces along the top, clear of the words. */
const PHONE_SPOTS: { key: string; label: string; style: CSSProperties; rotate?: number; node: ReactNode }[] = [
  { key: "p2", label: "face", style: { left: "27%", top: 40 }, node: <FaceSticker className="hero-face text-[15px]">^ {"\u03c9"} ^</FaceSticker> },
  { key: "p3", label: "Bluebook", style: { right: "27%", top: 16 }, rotate: 6, node: <BluebookLogo small /> },
  { key: "p4", label: "score report", style: { right: "4%", top: 16 }, rotate: 7, node: <ScoreSticker className="w-[46px]" /> },
];

function HeroScatter({ bounds, calm }: { bounds: RefObject<HTMLElement>; calm: boolean }) {
  return (
    <div className="hero-stage">
      <div className="hidden lg:contents">
        {SPOTS.map((s, i) => {
          const right = s.x + s.w / 2 > FRAME / 2;
          const style: CSSProperties = right
            ? { right: `${((FRAME - s.x - s.w) / FRAME) * 100}%`, top: s.y }
            : { left: `${(s.x / FRAME) * 100}%`, top: s.y };
          return (
            <HeroDrag
              key={s.key}
              bounds={bounds}
              label={s.label}
              style={style}
              rotate={s.rotate}
              delay={0.11 + i * 0.05}
              calm={calm}
              anchorRight={right}
              onTap={s.max ? () => openMax(s.max!()) : undefined}
              className={s.lgOnly ? "xl:hidden" : s.wide ? "hidden min-[1400px]:block" : s.xl ? "hidden xl:block" : undefined}
            >
              {s.node}
            </HeroDrag>
          );
        })}
      </div>
      <div className="contents lg:hidden">
        {PHONE_SPOTS.map((s, i) => (
          <HeroDrag
            key={s.key}
            bounds={bounds}
            label={s.label}
            style={s.style}
            rotate={s.rotate}
            delay={0.11 + i * 0.05}
            calm={calm}
            anchorRight={"right" in s.style}
          >
            {s.node}
          </HeroDrag>
        ))}
      </div>
    </div>
  );
}

/**
 * A piece on the desk that can be picked up and dropped anywhere inside
 * `bounds`, without momentum. It enters like the rest of the desk (fade
 * and an 8px rise, staggered) rather than popping in, and a piece that has
 * been moved stays on top.
 */
function HeroDrag({
  children,
  bounds,
  label,
  style,
  rotate = 0,
  delay,
  calm,
  anchorRight,
  onTap,
  className,
}: {
  children: ReactNode;
  bounds: RefObject<HTMLElement>;
  label: string;
  style: CSSProperties;
  rotate?: number;
  delay: number;
  calm: boolean;
  anchorRight?: boolean;
  /** Runs on a click that did not move the piece. */
  onTap?: () => void;
  className?: string;
}) {
  // 0 at rest, 1 while held, 2 once moved.
  const [lift, setLift] = useState(0);
  return (
    <div
      className={cn("hero-spot", calm ? "hero-in-fade" : "hero-in", className)}
      style={{ ...style, ["--enter-delay" as string]: `${delay}s`, zIndex: lift === 1 ? 30 : lift === 2 ? 20 : 2 }}
    >
      <motion.div
        aria-hidden="true"
        title={label}
        className="hero-item"
        style={{ rotate, ...(anchorRight ? { left: "auto", right: 0 } : null), ...(onTap ? { cursor: "zoom-in" } : null) }}
        onTap={onTap}
        drag
        dragConstraints={bounds}
        dragElastic={0.08}
        dragMomentum={false}
        onDragStart={() => setLift(1)}
        onDragEnd={() => setLift(2)}
        whileHover={calm ? undefined : { scale: onTap ? 1.1 : 1.04 }}
        whileDrag={{ scale: 1.08, rotate: rotate * 0.4 }}
        transition={{ type: "spring", stiffness: 420, damping: 30 }}
      >
        {children}
      </motion.div>
    </div>
  );
}

/** A small mac window with a photo in it, slowly zooming, and its file name. */
function HeroWindow({
  src,
  video,
  meme,
  memeTop,
  play,
  reel,
  name,
  w,
  h,
  kb,
}: {
  src?: string;
  /** A clip in public/assets/landing/gifs (mp4 + jpg poster), looped like a gif. */
  video?: string;
  /** Meme caption over the clip. */
  meme?: string;
  /** Put the meme caption at the top (when the action is at the bottom of the clip). */
  memeTop?: boolean;
  /** A small play badge over the clip (the window opens a video). */
  play?: boolean;
  /** The photo reel with its captions, sized for a small window. */
  reel?: boolean;
  name: string;
  w: number;
  h: number;
  kb: number;
}) {
  return (
    <span className="hero-win-wrap">
      <span className="hero-win">
        <span className="hero-win-bar">
          <span className="hero-dots">
            <span className="hero-dot" />
            <span className="hero-dot" />
            <span className="hero-dot" />
          </span>
          <svg className="hero-win-x" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round">
            <path d="M1 1l6 6M7 1L1 7" />
          </svg>
        </span>
        <span className={cn("hero-screen block", (video || reel) && "hero-screen-clip")} style={{ width: w, height: h }}>
          {reel ? (
            <HeroReel compact />
          ) : video ? (
            <HeroClip name={video} />
          ) : (
            <img
              src={src}
              alt=""
              width={w}
              height={h}
              draggable={false}
              decoding="async"
              style={{ ["--kb-delay" as string]: `${kb}s` }}
            />
          )}
          {meme ? <span className={cn("hero-meme", memeTop && "hero-meme-top")}>{meme}</span> : null}
          {play ? (
            <span className="hero-play">
              <Play className="size-3 fill-current" strokeWidth={0} />
              play
            </span>
          ) : null}
        </span>
      </span>
      <span className="hero-caption">{name}</span>
    </span>
  );
}

/** The founders' video, full size with sound, in the page's maximized viewer. */
const FOUNDERS_MAX: MaxItem = {
  kind: "film",
  title: FOUNDERS_VIDEO.title,
  src: FOUNDERS_VIDEO.src,
  poster: FOUNDERS_VIDEO.poster,
};

/** A loose photo print with a white border. */
function HeroPrint({ src, w, h }: { src: string; w: number; h: number }) {
  return (
    <span className="hero-print">
      <img src={src} alt="" width={w} height={h} draggable={false} decoding="async" style={{ width: w, height: h }} />
    </span>
  );
}

/* -- The big window -------------------------------------------------------- */

/**
 * The one video. A light, silent copy of the commercial plays in the window at
 * all times (looped); hovering grows the window a little and clicking opens
 * the full version with sound, maximized, from the same moment.
 */
function HeroVideo() {
  const ref = useRef<HTMLVideoElement>(null);
  const still = useStill();
  const open = useMax();
  const has = !!HERO_VIDEO.src && !!HERO_VIDEO.loop;

  // Rest the loop while the maximized copy is on screen; pick it up after.
  useEffect(() => {
    const v = ref.current;
    if (!v || still) return;
    if (open) v.pause();
    else void v.play().catch(() => {});
  }, [open, still]);

  if (!has) {
    return (
      <div className="hero-bigwin aspect-[800/440] w-full">
        <HeroReel />
      </div>
    );
  }

  return (
    <motion.button
      type="button"
      onClick={() =>
        openMax({
          kind: "film",
          title: HERO_VIDEO.title,
          src: HERO_VIDEO.src!,
          poster: HERO_VIDEO.poster ?? undefined,
          startAt: ref.current?.currentTime ?? 0,
        })
      }
      aria-label={`Watch with sound: ${HERO_VIDEO.title}`}
      className="hero-bigwin group block aspect-video w-full cursor-zoom-in bg-black p-0 text-left"
      whileHover={still ? undefined : { scale: 1.03 }}
      whileTap={still ? undefined : { scale: 0.99 }}
      transition={{ type: "spring", stiffness: 320, damping: 28 }}
    >
      <video
        ref={ref}
        src={HERO_VIDEO.loop!}
        poster={HERO_VIDEO.poster ?? undefined}
        autoPlay={!still}
        loop
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        className="absolute inset-0 size-full object-cover"
      />
      <span
        aria-hidden="true"
        className="lp-play lp-play-dark absolute bottom-[4%] right-[3%] z-[1] inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[0.8rem] font-medium text-white sm:gap-2 sm:px-4 sm:py-2 sm:text-[0.95rem]"
      >
        <Maximize2 className="size-3.5 sm:size-4" strokeWidth={2.2} />
        watch with sound
      </span>
    </motion.button>
  );
}

/** A slow reel of campus photographs with one caption at a time: in a small
 * desk window (compact), and in the big window if no video is set. */
const REEL = [
  { src: "/assets/landing/explore.webp", line: "tell it what you already do." },
  { src: "/assets/landing/build.webp", line: "it plans one clear next step." },
  { src: "/assets/landing/prove.webp", line: "it reads your essay. it never writes it." },
  { src: "/assets/landing/apply.webp", line: "it keeps every deadline in view." },
  { src: "/assets/landing/caps.webp", line: "all the way to decision day." },
];

function HeroReel({ compact = false }: { compact?: boolean }) {
  const calm = useCalm();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (calm) return;
    const id = window.setInterval(() => setI((n) => (n + 1) % REEL.length), 3600);
    return () => window.clearInterval(id);
  }, [calm]);
  const shot = REEL[i];
  return (
    <div className="absolute inset-0 overflow-hidden bg-[#0f1c3a]" role="img" aria-label="Campus photographs with Pathforge captions">
      <AnimatePresence initial={false}>
        <motion.img
          key={shot.src}
          src={shot.src}
          alt=""
          decoding="async"
          className="absolute inset-0 size-full object-cover"
          initial={{ opacity: 0, scale: calm ? 1 : 1.08 }}
          animate={{ opacity: 1, scale: calm ? 1 : 1.0 }}
          exit={{ opacity: 0 }}
          transition={{ opacity: { duration: 0.9, ease: EASE }, scale: { duration: 4.5, ease: "linear" } }}
        />
      </AnimatePresence>
      <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={shot.line}
          aria-hidden="true"
          className={cn(
            "absolute font-semibold text-white",
            compact
              ? "bottom-2 left-2 right-2 text-[12px] leading-[1.1] tracking-[-0.01em] [text-shadow:0_1px_6px_rgba(0,0,0,0.55)]"
              : "bottom-[8%] left-[6%] right-[6%] text-[clamp(1.4rem,4.2vw,3rem)] leading-[1.05] tracking-[-0.03em] [text-shadow:0_2px_18px_rgba(0,0,0,0.35)]",
          )}
          initial={{ opacity: 0, y: calm ? 0 : 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: calm ? 0 : -8 }}
          transition={{ duration: 0.55, ease: EASE }}
        >
          {shot.line}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

/** A short clip, looped and muted like a gif. Plays at all times unless the
 * visitor's system asks for reduced motion. */
function HeroClip({ name }: { name: string }) {
  const still = useStill();
  return (
    <video
      src={`/assets/landing/gifs/${name}.mp4`}
      poster={`/assets/landing/gifs/${name}.jpg`}
      autoPlay={!still}
      loop
      muted
      playsInline
      preload="auto"
      draggable={false}
      aria-hidden="true"
      className="absolute inset-0 size-full object-cover"
    />
  );
}

/** The official Common App logo on a white sticker. */
function CommonAppLogo() {
  return (
    <span className="hero-logo-sticker">
      <img src="/assets/landing/logos/common-app.svg" alt="" width={112} height={45} draggable={false} />
    </span>
  );
}

/** The official Bluebook app icon, labelled like an app on a desktop. */
function BluebookLogo({ small }: { small?: boolean }) {
  const size = small ? 40 : 58;
  return (
    <span className="hero-appicon">
      <img
        src="/assets/landing/logos/bluebook.webp"
        alt=""
        width={size}
        height={size}
        draggable={false}
        style={{ width: size, height: size, borderRadius: size * 0.225 }}
      />
      {small ? null : <span className="hero-appicon-label">Bluebook</span>}
    </span>
  );
}

/** A desktop notification that slides in a moment after the page opens. */
function HeroToast() {
  const calm = useCalm();
  return (
    <motion.span
      className="hero-toast"
      initial={{ opacity: 0, x: calm ? 0 : 36 }}
      animate={{ opacity: 1, x: 0 }}
      transition={calm ? { duration: 0.3, delay: 1.2 } : { type: "spring", stiffness: 260, damping: 22, delay: 1.4 }}
    >
      <span className="hero-toast-icon">
        <img src="/assets/landing/logos/common-app.svg" alt="" draggable={false} />
      </span>
      <span className="hero-toast-text">
        <span className="hero-toast-head">
          common app <span className="hero-toast-time">now</span>
        </span>
        <span className="hero-toast-body">application submitted to 6 colleges. go to sleep.</span>
      </span>
    </motion.span>
  );
}
