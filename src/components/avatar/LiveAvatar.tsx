import {
  forwardRef, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState,
  type CSSProperties,
} from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { cn } from "@/lib/utils";
import { figureGeo, fitX, FLOOR, legY, torsoY } from "@/lib/avatar/body";
import {
  AVATAR_VIEWBOX, BUST_BOX, FULL_VIEWBOX, renderAvatarLayers, type AvatarExpression, type AvatarLayers, type Box,
} from "@/lib/avatar/render";
import { BUILDS, encodeAvatar, type AvatarConfig, type AvatarField } from "@/lib/avatar/schema";
import { AvatarBurst, type BurstKind } from "./AvatarBurst";
import { loadLottie } from "@/lib/avatar/lottie-player";
import "./avatar.css";

export type AvatarReaction = "hop" | "nudge" | "spin" | "wave" | AvatarExpression;

/** Set once any live avatar has drawn its reaction layers; see the warm-up. */
let warmedPage = false;

/** What successive taps do: say hi first, then work through the faces. */
const TAP_CYCLE: AvatarReaction[] = ["wave", "wink", "wow", "love", "joy"];

export interface LiveAvatarHandle {
  react: (kind?: AvatarReaction) => void;
}

interface Props {
  config: AvatarConfig;
  /**
   * The trait that just changed. The part it belongs to animates in its own
   * way (a hat drops on, glasses slide down) and the character reacts to it.
   */
  pop?: AvatarField | null;
  className?: string;
  /** Eyes and head follow the pointer. Fine pointers only. */
  trackPointer?: boolean;
  /**
   * Tapping the avatar makes it react (a wave, then a wink, a gasp, heart
   * eyes, a laugh), and now and then it pulls a face on its own.
   */
  playful?: boolean;
  /**
   * Pull a face now and then without being tapped. Off in the editor, where a
   * face that changes by itself would look like the wrong option was picked.
   */
  fidget?: boolean;
  /**
   * Hold still. For an avatar covered by a dialog: it is not off screen, so
   * the visibility check keeps it running, and every frame it animates under
   * a full-screen backdrop blur makes the browser redo that blur.
   */
  paused?: boolean;
  /**
   * Head and shoulders, or the whole figure. A full figure draws its arms as
   * jointed planes, so it waves and cheers with real arms, and hops off the
   * ground over its own shadow.
   */
  figure?: "bust" | "full";
  /**
   * What part of the drawing fills the frame, as a viewBox with the same
   * aspect as the element. The editor moves in on the face while eyes are
   * being chosen and back out for the whole outfit.
   */
  framing?: string;
  /**
   * The widest view the camera will show, as a viewBox: the backdrop is
   * drawn to cover it and no more. Defaults to the starting framing.
   */
  backdrop?: string;
  label?: string;
}

/* ------------------------------------------------------------------ slots */

/**
 * The drawing is a stack of slots, each one plane of the character. A slot
 * keeps its element for the life of the component, so the looping motion on
 * it (the head's sway, breathing) never restarts when the character changes;
 * only the drawing inside a slot is swapped, and only when it differs.
 */
type SlotKey =
  | "bg" | "bgFx" | "shadow" | "back" | "backSwing" | "legs" | "body"
  | "armL" | "foreL" | "handL" | "palmL" | "armR" | "foreR" | "handR" | "palmR"
  | "headA" | "eyes" | "eyesClosed" | "brows" | "mouth"
  | "nose" | "glassesBack" | "hairFront" | "earFront" | "glasses" | "hat" | "hatSwing";

type SwapKind = "fade" | "face" | "feature" | "hair" | "specs" | "hat" | "body" | "legs" | "none";

const SWAP: Record<SlotKey, SwapKind> = {
  bg: "fade", bgFx: "fade", shadow: "none", back: "hair", backSwing: "hair", legs: "legs", body: "body",
  armL: "body", foreL: "body", handL: "fade", palmL: "none", armR: "body", foreR: "body", handR: "fade", palmR: "none",
  headA: "face", eyes: "feature", eyesClosed: "none", brows: "feature", mouth: "feature", nose: "feature",
  glassesBack: "specs", hairFront: "hair", earFront: "hair", glasses: "specs", hat: "hat", hatSwing: "hat",
};

/** Points in the drawing that motion pivots on, as CSS variables. */
const PIVOTS: Record<string, [number, number]> = {
  neck: [100, 150], shoulders: [100, torsoY(205)], tail: [122, 40], tassel: [147, 44], rays: [100, 110],
  wrist: [166, 160], hat: [100, 66], face: [100, 100], eyes: [100, 96], brows: [100, 80],
  mouth: [100, 124], nose: [100, 110], waist: [100, torsoY(300)], ground: [100, FLOOR], legs: [100, legY(430)],
};

/** Each slot's pivot for its own swap animation. */
const SLOT_PIVOT: Partial<Record<SlotKey, string>> = {
  eyes: "eyes", brows: "brows", mouth: "mouth", nose: "nose", hat: "hat", hatSwing: "hat",
  hairFront: "hat", back: "hat", glasses: "eyes", glassesBack: "eyes", body: "shoulders", legs: "legs",
};

const parseBox = (vb: string) => vb.split(/\s+/).map(Number) as [number, number, number, number];

/**
 * The entrance animation playing on each drawn part. Kept here rather than
 * read back with getAnimations(), which makes the browser recompute styles
 * on every call: on a full figure, where one change swaps half a dozen
 * planes, that alone cost a frame.
 */
const entering = new WeakMap<Element, Animation>();

/** How a motion drawn for the head-and-shoulders frame scales into another frame. */
const BUST_H = 172;

interface Enter {
  frames: Keyframe[];
  duration: number;
  easing: string;
}

/**
 * How a new part arrives. Short, decelerating, and in the part's own
 * character: hair settles, glasses slide down onto the nose, a hat drops on,
 * squashes as it lands and springs back. Distances are in percent of the
 * head-and-shoulders frame and scaled by `k` to the current framing.
 */
function enterFor(kind: Exclude<SwapKind, "none">, k: number): Enter {
  const y = (v: number) => `translateY(${(v * k).toFixed(3)}%)`;
  switch (kind) {
    case "fade":
      return { frames: [{ opacity: 0 }, { opacity: 1 }], duration: 340, easing: "cubic-bezier(0.4, 0, 0.2, 1)" };
    case "face":
      return { frames: [{ opacity: 0 }, { opacity: 1 }], duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)" };
    case "feature":
      return {
        frames: [
          { opacity: 0, transform: "scale(0.9)" },
          { opacity: 1, transform: "scale(1.04)", offset: 0.55 },
          { opacity: 1, transform: "scale(1)" },
        ],
        duration: 320,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      };
    case "hair":
      return {
        frames: [
          { opacity: 0, transform: `${y(-2.4)} scale(1.035)` },
          { opacity: 1, offset: 0.45 },
          { opacity: 1, transform: `${y(0)} scale(1)` },
        ],
        duration: 440,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      };
    case "specs":
      return {
        frames: [
          { opacity: 0, transform: y(-7) },
          { opacity: 1, transform: y(0.6), offset: 0.62 },
          { opacity: 1, transform: y(0) },
        ],
        duration: 460,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      };
    case "hat":
      return {
        frames: [
          { opacity: 0, transform: `${y(-20)} scale(1, 1)`, easing: "cubic-bezier(0.55, 0, 0.9, 0.55)" },
          { opacity: 1, transform: `${y(0.9)} scale(1.045, 0.93)`, offset: 0.5, easing: "cubic-bezier(0.2, 0, 0, 1)" },
          { opacity: 1, transform: `${y(-1.1)} scale(0.98, 1.03)`, offset: 0.76, easing: "cubic-bezier(0.4, 0, 0.6, 1)" },
          { opacity: 1, transform: `${y(0)} scale(1, 1)` },
        ],
        duration: 640,
        easing: "linear",
      };
    case "legs":
      return {
        frames: [
          { opacity: 0, transform: y(3) },
          { opacity: 1, offset: 0.5 },
          { opacity: 1, transform: y(0) },
        ],
        duration: 420,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      };
    case "body":
    default:
      return {
        frames: [
          { opacity: 0, transform: y(5) },
          { opacity: 1, offset: 0.5 },
          { opacity: 1, transform: y(0) },
        ],
        duration: 460,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      };
  }
}

/** How the old part leaves: lifted off, slid off, or held until the new one covers it. */
function exitFor(kind: SwapKind, enter: number, k: number): Enter {
  const y = (v: number) => `translateY(${(v * k).toFixed(3)}%)`;
  if (kind === "hat")
    return { frames: [{ opacity: 1, transform: y(0) }, { opacity: 0, transform: y(-12) }], duration: 300, easing: "cubic-bezier(0.4, 0, 1, 1)" };
  if (kind === "specs")
    return { frames: [{ opacity: 1, transform: y(0) }, { opacity: 0, transform: y(4) }], duration: 240, easing: "cubic-bezier(0.4, 0, 1, 1)" };
  // Stay fully drawn until the new part is nearly opaque over it, then go:
  // fading both at once would let the background show through mid-swap.
  return { frames: [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], duration: enter, easing: "linear" };
}

/**
 * How far each kind of plane moves as the head turns, in percent of the
 * head-and-shoulders frame at a full turn. The features move most and the
 * backdrop the other way, which is what makes a flat drawing turn like a
 * head. Hair, hats and the face sit close in depth: drawn to meet at their
 * edges, they would part and show the backdrop between them if they slid far
 * apart.
 */
const DEPTH: Record<string, number> = {
  "pfa-d-bg": -0.5, "pfa-d-back": 0.55, "pfa-d-body": 0.25, "pfa-d-legs": 0.08, "pfa-d-face": 0.9,
  "pfa-d-feat": 1.45, "pfa-d-hair": 1.05, "pfa-d-specs": 1.7, "pfa-d-hat": 1.1,
};
const depthCache = new WeakMap<HTMLElement, number>();
function depthOf(el: HTMLElement): number {
  let d = depthCache.get(el);
  if (d === undefined) {
    d = 0;
    for (const c of el.classList) if (c in DEPTH) d = DEPTH[c];
    depthCache.set(el, d);
  }
  return d;
}

/* ---------------------------------------------------------------- springs */

interface Spring {
  x: number;
  v: number;
}
/**
 * Advances a damped spring toward `to` by `dt` seconds, in steps of at most
 * a quarter of a 60Hz frame. One big step after a slow frame overshoots a
 * stiff spring further each time until it flies off; small fixed steps keep
 * it stable however long the frame was.
 */
function stepSpring(s: Spring, to: number, k: number, c: number, dt: number) {
  for (let left = dt; left > 1e-6; left -= 1 / 240) {
    const h = Math.min(left, 1 / 240);
    s.v += (k * (to - s.x) - c * s.v) * h;
    s.x += s.v * h;
  }
  s.x = Math.max(-1.5, Math.min(1.5, s.x));
}

/**
 * The avatar, alive: breathing, blinking, glancing around and watching your
 * cursor, with depth. Used for the one avatar a person is looking at on
 * purpose (their Settings preview and the editor stage), never for lists.
 *
 * Cost control, since this is the only avatar that animates:
 *   - Looping motion is CSS on transform or opacity of whole planes, so the
 *     compositor runs it without repainting the drawing.
 *   - The head turn is a spring in requestAnimationFrame that writes each
 *     plane's own `translate`, and the loop stops whenever the spring rests.
 *   - A change to the character repaints only the planes that changed.
 *   - Off screen, an IntersectionObserver pauses everything.
 *   - Reduced motion turns all of it off, including the reactions.
 */
export const LiveAvatar = forwardRef<LiveAvatarHandle, Props>(function LiveAvatar(
  {
    config, pop = null, className, trackPointer = true, playful = true, fidget = true, label = "Your avatar",
    paused = false, figure = "bust", framing, backdrop,
  },
  ref,
) {
  const full = figure === "full";
  const frame0 = framing ?? (full ? FULL_VIEWBOX : AVATAR_VIEWBOX);
  const rawId = useId();
  const baseUid = `p${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const code = encodeAvatar(config);
  const stageRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<HTMLDivElement>(null);
  const figRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const [bursts, setBursts] = useState<{ id: number; kind: BurstKind }[]>([]);
  const taps = useRef(0);
  const faceAnims = useRef<Animation[]>([]);
  const armAnims = useRef<Animation[]>([]);
  /** The pose's resting turn of each arm, as the arm planes hold it. */
  const restPose = useRef<{ L: [number, number]; R: [number, number] }>({ L: [0, 0], R: [0, 0] });
  const expressionUntil = useRef(0);

  // What is drawn now: the layers of the latest render, the slot contents
  // (with the uid stripped, to compare) and the render generation.
  const drawn = useRef<{ L: AvatarLayers | null; uid: string; gen: number; norm: Partial<Record<SlotKey, string>> }>({
    L: null, uid: "", gen: 0, norm: {},
  });
  const framingNow = useRef(frame0);
  // A pattern laid over a whole stage costs thousands of shapes; cover just
  // the widest framing, with a margin for the head turn's parallax.
  const stageBox = (() => {
    if (!full) return BUST_BOX;
    const [x, y, w, h] = parseBox(backdrop ?? frame0);
    const m = Math.max(w, h) * 0.04;
    return [Math.floor(x - m), Math.floor(y - m), Math.ceil(x + w + m), Math.ceil(y + h + m)] as Box;
  })();
  const stageKey = stageBox.join(" ");
  const popRef = useRef(pop);
  popRef.current = pop;
  const build = BUILDS[config.build ?? 0]?.id ?? "regular";
  const buildRef = useRef(build);
  buildRef.current = build;

  /** Motion scale for the current framing: 1 in the head-and-shoulders frame. */
  const zoom = useCallback(() => {
    const [, , w, h] = parseBox(framingNow.current);
    return { kx: BUST_H / w, ky: BUST_H / h };
  }, []);

  /** Sets the pivot variables for a framing, the arm joints included. */
  const setPivots = useCallback((vb: string) => {
    const el = stageRef.current;
    if (!el) return;
    const [vx, vy, vw, vh] = parseBox(vb);
    const g = figureGeo(buildRef.current);
    // The arm joints as fitted under the head (see FIT in body.ts).
    const fit = ([x, y]: [number, number]): [number, number] => [fitX(x), torsoY(y)];
    const points: Record<string, [number, number]> = {
      ...PIVOTS,
      shL: fit(g.arms[0].shoulder), shR: fit(g.arms[1].shoulder), elL: fit(g.arms[0].elbow), elR: fit(g.arms[1].elbow),
    };
    for (const [name, [x, y]] of Object.entries(points))
      el.style.setProperty(`--o-${name}`, `${(((x - vx) / vw) * 100).toFixed(2)}% ${(((y - vy) / vh) * 100).toFixed(2)}%`);
  }, []);

  /* ------------------------------------------------------------ drawing */

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const cam = camRef.current;
    if (!stage || !cam) return;
    const d = drawn.current;
    const first = d.L === null;
    d.gen += 1;
    const uid = `${baseUid}g${d.gen}`;
    const vb = framingNow.current;
    const L = renderAvatarLayers(config, {
      uid, animated: true, viewBox: vb, figure: full ? "full" : "bust", stage: stageBox,
    });

    // This render's gradients and clips. Old generations stay until nothing
    // drawn with them is left on screen.
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    defs.setAttribute("class", "pfa-defs");
    defs.setAttribute("aria-hidden", "true");
    defs.dataset.gen = String(d.gen);
    defs.innerHTML = `<defs>${L.defs}</defs>`;
    stage.prepend(defs);

    const animate = !first && !reduce;
    const changed: SlotKey[] = [];
    for (const slot of cam.querySelectorAll<HTMLElement>("[data-slot]")) {
      const key = slot.dataset.slot as SlotKey;
      const markup = (L[key as keyof AvatarLayers] as string) ?? "";
      const norm = markup.split(uid).join("#");
      if (!first && d.norm[key] === norm) continue;
      d.norm[key] = norm;
      changed.push(key);
      if (key === "hatSwing") slot.className = `pfa-slot pfa-d-hat pfa-hat-${L.hatSwingKind}`;
      if (key === "bgFx") slot.className = `pfa-slot ${full ? "pfa-flat" : "pfa-d-bg"} pfa-fx-${L.bgFxKind}`;
      swapSlot(slot, key, markup, vb, d.gen, animate && key !== "eyesClosed");
    }
    d.L = L;
    d.uid = uid;
    collectDefs(stage);
    // The arm joints move with the build.
    setPivots(vb);
    holdPose(L.pose, animate);
    if (animate && changed.length) reactToChange(changed);
    // `code` stands in for `config`: an equal config passed fresh on each
    // render must not redraw anything.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, baseUid, reduce, full, stageKey]);

  /**
   * Turns the arm planes to the pose: the upper arm about the shoulder, the
   * forearm about the elbow. A new pose swings into place.
   */
  function holdPose(pose: { L: [number, number]; R: [number, number]; tilt: number; gaze: [number, number] }, animate: boolean) {
    const cam = camRef.current;
    if (!cam) return;
    // Where the eyes rest: the next step of the gaze picks it up.
    const L = look.current;
    if (L.gx !== pose.gaze[0] || L.gy !== pose.gaze[1]) {
      L.gx = pose.gaze[0];
      L.gy = pose.gaze[1];
      L.gaze = "";
      L.wake();
    }
    const before = restPose.current;
    restPose.current = pose;
    for (const side of ["L", "R"] as const) {
      const arm = cam.querySelector<HTMLElement>(`.pfa-arm-${side.toLowerCase()}`);
      const fore = arm?.querySelector<HTMLElement>(".pfa-fore");
      if (!arm || !fore) continue;
      const [u, f] = pose[side];
      const [u0, f0] = before[side];
      arm.style.transform = u ? `rotate(${u}deg)` : "";
      fore.style.transform = f ? `rotate(${f}deg)` : "";
      if (animate && (u !== u0 || f !== f0)) {
        // Overshoot a little and settle, like a real arm swinging into place.
        const timing = { duration: 620, easing: "cubic-bezier(0.34, 1.4, 0.64, 1)" };
        arm.animate([{ transform: `rotate(${u0}deg)` }, { transform: `rotate(${u}deg)` }], timing);
        fore.animate([{ transform: `rotate(${f0}deg)` }, { transform: `rotate(${f}deg)` }], { ...timing, delay: 40 });
      }
    }
    // The head tips with the pose, about the neck, on top of any turn toward
    // the pointer (see the head turn below, which writes the same property).
    const t0 = look.current.tilt;
    look.current.tilt = pose.tilt;
    if (pose.tilt === t0) return;
    cam.querySelectorAll<HTMLElement>(".pfa-bob").forEach((plane) => {
      const turn = parseFloat(plane.style.rotate) - t0 || 0;
      const to = `${(pose.tilt + turn).toFixed(3)}deg`;
      plane.style.rotate = to;
      if (animate) {
        plane.animate([{ rotate: `${(t0 + turn).toFixed(3)}deg` }, { rotate: to }], { duration: 620, easing: "cubic-bezier(0.34, 1.4, 0.64, 1)" });
      }
    });
  }

  /** Puts new markup in a slot, animating the old part out and the new one in. */
  function swapSlot(slot: HTMLElement, key: SlotKey, markup: string, vb: string, gen: number, animate: boolean) {
    // Anything still on its way out goes now; the current part becomes the old one.
    for (const el of Array.from(slot.children) as HTMLElement[]) {
      if (el.dataset.leaving) el.remove();
    }
    const old = slot.lastElementChild as HTMLElement | null;
    const kind = SWAP[key];
    // On a full figure the clothes swap at once and the whole figure settles
    // into them (see reactToChange): cross-fading the body, both arms and the
    // legs meant redrawing a dozen screen-sized planes for every pick.
    const instant = full && (kind === "body" || kind === "legs");
    if (instant && old && markup && old instanceof SVGSVGElement) {
      // Swapped in place: the drawing changes inside the same <svg>, so the
      // browser repaints only where the old and new parts were, not a
      // stage-sized element dropped in and another taken out.
      old.innerHTML = markup;
      old.dataset.gen = String(gen);
      return;
    }
    let next: SVGSVGElement | null = null;
    if (markup) {
      next = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      next.setAttribute("viewBox", vb);
      next.setAttribute("preserveAspectRatio", "xMidYMid slice");
      next.setAttribute("class", "pfa pfa-anim pfa-layer");
      next.setAttribute("aria-hidden", "true");
      next.setAttribute("focusable", "false");
      next.dataset.gen = String(gen);
      const pivot = SLOT_PIVOT[key];
      if (pivot) next.style.transformOrigin = `var(--o-${pivot})`;
      next.innerHTML = markup;
      if (look.current.gaze) next.querySelectorAll(".pfa-iris").forEach((g) => g.setAttribute("transform", look.current.gaze));
      slot.appendChild(next);
    }
    if (!animate || kind === "none" || instant) {
      old?.remove();
      return;
    }
    const { ky } = zoom();
    const enter = enterFor(kind, ky);
    if (next) entering.set(next, next.animate(enter.frames, { duration: enter.duration, easing: enter.easing, fill: "backwards" }));
    if (old) {
      entering.get(old)?.finish();
      old.dataset.leaving = "1";
      const exit = exitFor(next ? kind : "fade", enter.duration, ky);
      const a = old.animate(exit.frames, { duration: exit.duration, easing: exit.easing, fill: "forwards" });
      const done = () => {
        old.remove();
        collectDefs(stageRef.current);
      };
      a.onfinish = done;
      a.oncancel = done;
    }
  }

  /** Drops the defs of render generations nothing on screen uses any more. */
  function collectDefs(stage: HTMLElement | null) {
    if (!stage) return;
    const live = new Set<string>([String(drawn.current.gen)]);
    stage.querySelectorAll<SVGElement>(".pfa-layer").forEach((el) => el.dataset.gen && live.add(el.dataset.gen));
    stage.querySelectorAll<SVGElement>(":scope > svg.pfa-defs").forEach((el) => {
      if (!live.has(el.dataset.gen ?? "")) el.remove();
    });
  }

  /* ------------------------------------------------------------ framing */

  // Moving the camera: scale and slide the whole stack to the new framing,
  // then redraw every plane at that framing and drop the transform in the same
  // frame, so it ends sharp rather than as an enlarged bitmap. Both framings
  // share the element's aspect, so one scale serves both axes.
  useEffect(() => {
    const cam = camRef.current;
    const from = framingNow.current;
    const to = framing ?? (full ? FULL_VIEWBOX : AVATAR_VIEWBOX);
    if (!cam || from === to) return;
    const finish = () => {
      framingNow.current = to;
      cam.querySelectorAll<SVGSVGElement>("svg.pfa-layer").forEach((s) => s.setAttribute("viewBox", to));
      stageRef.current?.querySelectorAll<SVGSVGElement>(".pfa-expr svg, .pfa-hand svg").forEach((s) => s.setAttribute("viewBox", to));
      setPivots(to);
      look.current.wake();
    };
    if (reduce || typeof cam.animate !== "function") {
      finish();
      return;
    }
    const [ox, oy, ow] = parseBox(from);
    const [nx, ny, nw, nh] = parseBox(to);
    const k = ow / nw;
    const tx = ((ox - nx) / nw) * 100;
    const ty = ((oy - ny) / nh) * 100;
    const a = cam.animate(
      [{ transform: "translate(0, 0) scale(1)" }, { transform: `translate(${tx}%, ${ty}%) scale(${k})` }],
      { duration: 640, easing: "cubic-bezier(0.32, 0, 0.12, 1)", fill: "forwards" },
    );
    a.onfinish = () => {
      finish();
      a.cancel();
    };
    return () => {
      if (a.playState === "running") {
        a.cancel();
        finish();
      }
    };
  }, [framing, full, reduce, setPivots]);

  useLayoutEffect(() => setPivots(framingNow.current), [setPivots]);

  /* ------------------------------------------------- pausing when hidden */

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    if (paused) {
      el.classList.add("pfa-paused");
      return;
    }
    el.classList.remove("pfa-paused");
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      el.classList.toggle("pfa-paused", !entry.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [paused]);

  /* ------------------------------------------- head turn, gaze and wander */

  // One target, two springs: the eyes get there first and the head follows,
  // the order a person turns to look at something. The planes are offset by
  // depth (features more than the face, the hair behind it the other way), so
  // the turn reads as a head with volume rather than a sticker sliding.
  // `follow` is how far the head goes along with the eyes: all the way for
  // the pointer, a little for an idle glance.
  // `tilt` is the pose's tip of the head, which the turn adds to.
  // `gx`, `gy` are where the pose rests the eyes, which the gaze moves about.
  const look = useRef({ tx: 0, ty: 0, follow: 1, raf: 0, last: 0, wake: () => {}, gaze: "", tilt: 0, gx: 0, gy: 0 });
  useEffect(() => {
    const el = stageRef.current;
    if (!el || reduce || paused) return;
    const head = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 } };
    const eye = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 } };
    const L = look.current;
    let lastPointer = 0;
    let wanderT: number | undefined;

    const write = () => {
      // Straight onto each plane's own style. CSS variables on the stage would
      // be inherited by every element inside every drawing, and restyling
      // those repainted all the planes on each frame of the turn. Distances
      // shrink with the framing, so a far camera turns the head as far in
      // the drawing as a close one does.
      const { kx, ky } = zoom();
      const hx = head.x.x;
      const hy = head.y.x;
      el.querySelectorAll<HTMLElement>(".pfa-slot").forEach((slot) => {
        const d = depthOf(slot);
        slot.style.translate = d ? `${(hx * d * kx).toFixed(3)}% ${(hy * d * ky).toFixed(3)}%` : "";
      });
      el.querySelectorAll<HTMLElement>(".pfa-bob").forEach((plane) => {
        plane.style.rotate = `${(L.tilt + hx * 2.6).toFixed(3)}deg`;
      });
      // The irises move inside the drawing, so they take an SVG transform: a
      // CSS translate on an element inside an SVG stops it painting in
      // Chrome once that SVG's viewBox has changed, as it does when the
      // editor's camera moves.
      // About where the pose rests the eyes, kept inside the eye.
      const gx = Math.max(-3, Math.min(3, L.gx + eye.x.x * 2.7));
      const gy = Math.max(-2.4, Math.min(2.4, L.gy + eye.y.x * 2));
      const gaze = `translate(${gx.toFixed(2)} ${gy.toFixed(2)})`;
      if (gaze !== L.gaze) {
        L.gaze = gaze;
        el.querySelectorAll(".pfa-iris").forEach((g) => g.setAttribute("transform", gaze));
      }
    };
    const frame = (t: number) => {
      const dt = Math.min(0.05, L.last ? (t - L.last) / 1000 : 1 / 60);
      L.last = t;
      stepSpring(head.x, L.tx * L.follow, 70, 15, dt);
      stepSpring(head.y, L.ty * L.follow, 70, 15, dt);
      stepSpring(eye.x, L.tx, 380, 36, dt);
      stepSpring(eye.y, L.ty, 380, 36, dt);
      write();
      const targets = [L.tx * L.follow, L.ty * L.follow, L.tx, L.ty];
      const moving = [head.x, head.y, eye.x, eye.y].some((s, i) => Math.abs(s.v) > 0.002 || Math.abs(targets[i] - s.x) > 0.002);
      L.raf = moving && !el.classList.contains("pfa-paused") ? requestAnimationFrame(frame) : 0;
      if (!L.raf) L.last = 0;
    };
    L.wake = () => {
      if (!L.raf) L.raf = requestAnimationFrame(frame);
    };

    // With no pointer to watch, look around now and then: mostly a glance of
    // the eyes, sometimes the head turning with them.
    const wander = () => {
      wanderT = window.setTimeout(() => {
        if (performance.now() - lastPointer > 3500 && !el.classList.contains("pfa-paused")) {
          const home = Math.random() < 0.35;
          L.tx = home ? 0 : (Math.random() * 2 - 1) * 0.6;
          L.ty = home ? 0 : Math.random() * 0.6 - 0.35;
          L.follow = Math.random() < 0.35 ? 0.7 : 0.15;
          L.wake();
        }
        wander();
      }, 2600 + Math.random() * 3600);
    };
    wander();

    const fine = trackPointer && !!window.matchMedia?.("(pointer: fine)").matches;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      lastPointer = performance.now();
      L.follow = 1;
      // Measured from the face, wherever the framing puts it.
      const [vx, vy, vw, vh] = parseBox(framingNow.current);
      const fx = r.left + ((100 - vx) / vw) * r.width;
      const fy = r.top + ((96 - vy) / vh) * r.height;
      const dx = e.clientX - fx;
      const dy = e.clientY - fy;
      const dist = Math.hypot(dx, dy) || 1;
      const faceW = (92 / vw) * r.width;
      const reach = Math.min(1, dist / Math.max(faceW * 2.8, 1));
      L.tx = (dx / dist) * reach;
      L.ty = (dy / dist) * reach * 0.8;
      L.wake();
    };
    const onLeave = () => {
      L.tx = 0;
      L.ty = 0;
      L.wake();
    };
    if (fine) {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);
    }
    return () => {
      window.clearTimeout(wanderT);
      if (L.raf) cancelAnimationFrame(L.raf);
      L.raf = 0;
      L.last = 0;
      L.wake = () => {};
      if (fine) {
        window.removeEventListener("pointermove", onMove);
        document.documentElement.removeEventListener("pointerleave", onLeave);
      }
    };
  }, [trackPointer, reduce, paused, zoom]);

  /** Glance at a point for a moment, then let the springs carry the eyes back. */
  const glance = useCallback((x: number, y: number, hold = 700) => {
    const L = look.current;
    const px = L.tx;
    const py = L.ty;
    L.tx = x;
    L.ty = y;
    L.wake();
    window.setTimeout(() => {
      L.tx = px;
      L.ty = py;
      L.wake();
    }, hold);
  }, []);

  /* ------------------------------------------------------------ blinking */

  /** Eyes shut and open again: the open eyes give way to the closed lids. */
  const blink = useCallback(() => {
    const el = stageRef.current;
    if (!el || performance.now() < expressionUntil.current) return;
    const lids = el.querySelector<HTMLElement>('[data-slot="eyesClosed"]');
    const eyes = el.querySelector<HTMLElement>('[data-slot="eyes"]');
    if (!lids?.firstElementChild || !eyes) return;
    const timing = { duration: 150, easing: "linear" };
    eyes.animate([{ opacity: 1 }, { opacity: 0, offset: 0.25 }, { opacity: 0, offset: 0.62 }, { opacity: 1 }], timing);
    lids.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.62 }, { opacity: 0 }], timing);
    // The brows dip with the lids.
    const { ky } = zoom();
    el.querySelector<HTMLElement>('[data-slot="brows"]')?.animate(
      [{ transform: "translateY(0)" }, { transform: `translateY(${(0.5 * ky).toFixed(3)}%)`, offset: 0.4 }, { transform: "translateY(0)" }],
      { duration: 220, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
    );
  }, [zoom]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || reduce || paused) return;
    let t: number | undefined;
    const schedule = () => {
      t = window.setTimeout(() => {
        if (!el.classList.contains("pfa-paused") && !document.hidden) {
          blink();
          // Now and then, twice in a row.
          if (Math.random() < 0.2) window.setTimeout(blink, 260);
        }
        schedule();
      }, 2400 + Math.random() * 3800);
    };
    schedule();
    return () => window.clearTimeout(t);
  }, [reduce, paused, blink]);

  /* ----------------------------------------------- reacting to a change */

  /** The character notices what changed: looks up at a new hat, down at new shoes, blinks behind new glasses. */
  function reactToChange(changed: SlotKey[]) {
    const el = stageRef.current;
    if (!el) return;
    const field = popRef.current;
    const { ky } = zoom();
    if (!field && changed.length > 4) {
      // A whole new character: a little hop to show it off.
      hop(6);
      return;
    }
    if (field === "headwear" || field === "headwearColor") glance(0, -0.9, 650);
    else if (field === "glasses" || field === "glassesColor") window.setTimeout(blink, 420);
    else if (field === "eyes" || field === "eyeColor") window.setTimeout(blink, 300);
    else if (field === "bottoms" || field === "bottomsColor" || field === "shoes" || field === "shoesColor") glance(0.08, 1, 900);
    else if (field === "hair" || field === "hairColor") {
      el.querySelector<HTMLElement>(".pfa-head")?.animate(
        [
          { transform: "rotate(0deg)" },
          { transform: "rotate(-2.6deg)", offset: 0.3 },
          { transform: "rotate(1.6deg)", offset: 0.62 },
          { transform: "rotate(0deg)" },
        ],
        { duration: 560, easing: "cubic-bezier(0.4, 0, 0.2, 1)", composite: "add" },
      );
    } else if (
      field === "outfit" || field === "outfitColor" || field === "neck" || field === "neckColor" ||
      field === "bag" || field === "bagColor" || field === "build"
    ) {
      if (full) settle();
      else {
        // A shrug that settles the new clothes, the arms going with the body.
        el.querySelectorAll<HTMLElement>(".pfa-breath").forEach((plane) =>
          plane.animate(
            [{ transform: "translateY(0)" }, { transform: `translateY(${(-1.6 * ky).toFixed(3)}%)`, offset: 0.4 }, { transform: "translateY(0)" }],
            { duration: 420, easing: "cubic-bezier(0.2, 0, 0, 1)", composite: "add" },
          ),
        );
      }
    }
    if (full && (field === "bottoms" || field === "bottomsColor" || field === "shoes" || field === "shoesColor")) settle(0.6);
  }

  /**
   * The whole figure squashes into new clothes and springs back up, about
   * its feet: a single plane moving, however many parts changed.
   */
  function settle(k = 1) {
    const fig = figRef.current;
    if (!fig) return;
    const s = (x: number, y: number) => `scale(${(1 + (x - 1) * k).toFixed(4)}, ${(1 + (y - 1) * k).toFixed(4)})`;
    fig.animate(
      [
        { transform: s(1, 1) },
        { transform: s(1.035, 0.955), offset: 0.22 },
        { transform: s(0.985, 1.025), offset: 0.55 },
        { transform: s(1.006, 0.994), offset: 0.8 },
        { transform: s(1, 1) },
      ],
      { duration: 520, easing: "cubic-bezier(0.33, 0, 0.2, 1)" },
    );
  }

  /* ------------------------------------------------------------ reactions */

  const burst = useCallback((kind: BurstKind) => setBursts((b) => [...b.slice(-2), { id: Date.now() + Math.random(), kind }]), []);

  /**
   * A hop with squash and stretch; the hair behind and anything dangling lag
   * it. A full figure pushes off the ground over its own shadow, which
   * shrinks and fades while it is in the air.
   */
  const hop = useCallback((height = 9) => {
    const el = camRef.current;
    if (!el) return;
    const { ky } = zoom();
    const y = (v: number) => `translateY(${(v * ky).toFixed(3)}%)`;
    const lag = { duration: 780, easing: "cubic-bezier(0.33, 0, 0.2, 1)" };
    el.querySelector<HTMLElement>(".pfa-backhair")?.animate(
      [
        { transform: y(0) },
        { transform: y(0.6), offset: 0.18 },
        { transform: y(2.4), offset: 0.42 },
        { transform: y(-1.8), offset: 0.68 },
        { transform: y(0.6), offset: 0.86 },
        { transform: y(0) },
      ],
      { ...lag, composite: "add" },
    );
    el.querySelectorAll<HTMLElement>(".pfa-tail, .pfa-hat-tassel, .pfa-hat-float").forEach((part) =>
      part.animate(
        [
          { transform: "rotate(0deg)" },
          { transform: "rotate(9deg)", offset: 0.42 },
          { transform: "rotate(-7deg)", offset: 0.7 },
          { transform: "rotate(2.5deg)", offset: 0.88 },
          { transform: "rotate(0deg)" },
        ],
        { ...lag, composite: "add" },
      ),
    );
    const target = full ? figRef.current : stageRef.current;
    target?.animate(
      [
        { transform: "translateY(0) scale(1, 1)" },
        { transform: `translateY(0) scale(1.05, 0.93)`, offset: 0.14 },
        { transform: `${y(-height)} scale(0.97, 1.04)`, offset: 0.44 },
        { transform: `translateY(0) scale(1.04, 0.96)`, offset: 0.7 },
        { transform: "translateY(0) scale(1, 1)" },
      ],
      { duration: 660, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    );
    if (full) {
      el.querySelector<HTMLElement>(".pfa-ground")?.animate(
        [
          { transform: "scale(1)", opacity: 1 },
          { transform: "scale(1.06, 1)", opacity: 1, offset: 0.14 },
          { transform: "scale(0.72)", opacity: 0.55, offset: 0.44 },
          { transform: "scale(1.05, 1)", opacity: 1, offset: 0.7 },
          { transform: "scale(1)", opacity: 1 },
        ],
        { duration: 660, easing: "cubic-bezier(0.2, 0, 0, 1)" },
      );
    }
  }, [full, zoom]);

  /**
   * Lays one of the alternate faces over the eyes and mouth for a moment.
   * Only opacity and transform move, on planes that exist just for the
   * length of the reaction.
   */
  const pullFace = useCallback((kind: AvatarExpression, hold = 1250) => {
    const head = camRef.current?.querySelector<HTMLElement>(".pfa-head");
    const anchor = head?.querySelector('[data-slot="nose"]');
    const L = drawn.current.L;
    if (!head || !anchor || !L) return;
    for (const a of faceAnims.current) a.cancel();
    head.querySelectorAll(".pfa-expr").forEach((n) => n.remove());

    const plane = document.createElement("div");
    plane.className = "pfa-slot pfa-d-feat pfa-expr";
    plane.innerHTML = layerMarkup(L.expressions[kind], framingNow.current);
    if (look.current.gaze) plane.querySelectorAll(".pfa-iris").forEach((g) => g.setAttribute("transform", look.current.gaze));
    head.insertBefore(plane, anchor);

    const total = hold + 300;
    expressionUntil.current = performance.now() + total;
    const swapIn = 120 / total;
    const swapOut = 1 - 180 / total;
    const timing = { duration: total, easing: "linear" };
    const show = plane.animate(
      [
        { opacity: 0, transform: "scale(0.94)" },
        { opacity: 1, transform: "scale(1.03)", offset: swapIn },
        { opacity: 1, transform: "scale(1)", offset: Math.min(swapIn * 2.4, swapOut) },
        { opacity: 1, transform: "scale(1)", offset: swapOut },
        { opacity: 0, transform: "scale(1)" },
      ],
      timing,
    );
    show.onfinish = () => plane.remove();
    show.oncancel = () => plane.remove();
    const hide = [{ opacity: 1 }, { opacity: 0, offset: swapIn }, { opacity: 0, offset: swapOut }, { opacity: 1 }];
    const anims = [show];
    for (const sel of ['[data-slot="eyes"]', '[data-slot="mouth"]']) {
      const el = head.querySelector<HTMLElement>(sel);
      if (el) anims.push(el.animate(hide, timing));
    }
    if (kind === "wow" || kind === "love") {
      const brows = head.querySelector<HTMLElement>('[data-slot="brows"]');
      const lift = `translateY(${(-2.6 * zoom().ky).toFixed(3)}%)`;
      if (brows)
        anims.push(
          brows.animate(
            [
              { transform: "translateY(0)" },
              { transform: lift, offset: swapIn * 1.6 },
              { transform: lift, offset: swapOut },
              { transform: "translateY(0)" },
            ],
            { duration: total, easing: "cubic-bezier(0.2, 0, 0, 1)" },
          ),
        );
    }
    faceAnims.current = anims;
  }, [zoom]);

  /**
   * Moves the jointed arms through a pose and back: `upper` and `fore` are
   * keyframes of rotation in degrees for the upper arm (about the shoulder)
   * and the forearm (about the elbow), per side. The relaxed hand gives way
   * to the open one while the arm is up.
   */
  const poseArms = useCallback((
    sides: ("L" | "R")[], upper: Keyframe[], fore: Keyframe[], duration: number, palmFrom = 0.14, palmTo = 0.84,
  ) => {
    const cam = camRef.current;
    if (!cam) return;
    for (const a of armAnims.current) a.cancel();
    const anims: Animation[] = [];
    for (const side of sides) {
      const flip = side === "L" ? -1 : 1;
      const mirror = (frames: Keyframe[]) =>
        frames.map((f) => ({ ...f, transform: String(f.transform).replace(/-?\d+(\.\d+)?deg/g, (v) => `${(parseFloat(v) * flip).toFixed(2)}deg`) }));
      const arm = cam.querySelector<HTMLElement>(`.pfa-arm-${side.toLowerCase()}`);
      const foreP = arm?.querySelector<HTMLElement>(".pfa-fore");
      const hand = cam.querySelector<HTMLElement>(`[data-slot="hand${side}"]`);
      const palm = cam.querySelector<HTMLElement>(`[data-slot="palm${side}"]`);
      if (!arm || !foreP) continue;
      // Start from the pose and come back to it.
      const [u0, f0] = restPose.current[side];
      const fromPose = (frames: Keyframe[], rest: number) => {
        const out = mirror(frames);
        out[0] = { ...out[0], transform: `rotate(${rest}deg)` };
        out[out.length - 1] = { ...out[out.length - 1], transform: `rotate(${rest}deg)` };
        return out;
      };
      anims.push(arm.animate(fromPose(upper, u0), { duration, easing: "linear" }));
      anims.push(foreP.animate(fromPose(fore, f0), { duration, easing: "linear" }));
      const swap = { duration, easing: "linear" };
      // A hand that carries something keeps hold of it.
      if (hand && palm?.firstElementChild && !drawn.current.L?.holds[side]) {
        anims.push(hand.animate([{ opacity: 1 }, { opacity: 1, offset: palmFrom }, { opacity: 0, offset: palmFrom + 0.04 }, { opacity: 0, offset: palmTo }, { opacity: 1, offset: palmTo + 0.04 }, { opacity: 1 }], swap));
        anims.push(palm.animate([{ opacity: 0 }, { opacity: 0, offset: palmFrom }, { opacity: 1, offset: palmFrom + 0.04 }, { opacity: 1, offset: palmTo }, { opacity: 0, offset: palmTo + 0.04 }, { opacity: 0 }], swap));
      }
    }
    armAnims.current = anims;
  }, []);

  /** Which arm waves: a free hand, one hanging loose if there is one. */
  const waveSide = useCallback((): "L" | "R" => {
    const holds = drawn.current.L?.holds;
    const rest = restPose.current;
    const free = (s: "L" | "R") => !holds?.[s];
    const loose = (s: "L" | "R") => rest[s][0] === 0 && rest[s][1] === 0;
    return free("R") && loose("R") ? "R" : free("L") && loose("L") ? "L" : free("R") ? "R" : "L";
  }, []);

  /** A hand comes up from below the frame, waves twice and drops away (head-and-shoulders). */
  const waveHand = useCallback(() => {
    const cam = camRef.current;
    const L = drawn.current.L;
    if (!cam || !L) return;
    cam.querySelectorAll(".pfa-hand").forEach((n) => n.remove());
    const plane = document.createElement("div");
    plane.className = "pfa-plane pfa-hand";
    plane.innerHTML = layerMarkup(L.hand, framingNow.current);
    cam.appendChild(plane);
    const io = "cubic-bezier(0.37, 0, 0.63, 1)";
    const a = plane.animate(
      [
        { transform: "translateY(64%) rotate(20deg)", easing: "cubic-bezier(0.2, 0, 0, 1)" },
        { transform: "translateY(0) rotate(-8deg)", offset: 0.22, easing: io },
        { transform: "translateY(0) rotate(14deg)", offset: 0.36, easing: io },
        { transform: "translateY(0) rotate(-12deg)", offset: 0.5, easing: io },
        { transform: "translateY(0) rotate(12deg)", offset: 0.64, easing: io },
        { transform: "translateY(0) rotate(-4deg)", offset: 0.78, easing: "cubic-bezier(0.4, 0, 1, 1)" },
        { transform: "translateY(64%) rotate(12deg)" },
      ],
      { duration: 1750 },
    );
    a.onfinish = () => plane.remove();
    a.oncancel = () => plane.remove();
  }, []);

  /**
   * A wave with the real arm: up and out from the shoulder, the forearm
   * swinging at the elbow, the hand opening on the way up. Anticipation dips
   * the arm in first; the forearm overlaps and lags the upper arm.
   */
  const waveArm = useCallback(() => {
    const out = "cubic-bezier(0.2, 0, 0, 1)";
    const io = "cubic-bezier(0.45, 0, 0.55, 1)";
    const side = waveSide();
    poseArms(
      [side],
      // The elbow comes out and only a little up, the hand up beside the
      // head: a "hi" that stays inside a narrow frame.
      [
        { transform: "rotate(0deg)", easing: "cubic-bezier(0.4, 0, 0.6, 1)" },
        { transform: "rotate(4deg)", offset: 0.06, easing: out },
        { transform: "rotate(-62deg)", offset: 0.24, easing: io },
        { transform: "rotate(-56deg)", offset: 0.5, easing: io },
        { transform: "rotate(-60deg)", offset: 0.74, easing: "cubic-bezier(0.5, 0, 0.3, 1)" },
        { transform: "rotate(2deg)", offset: 0.94, easing: io },
        { transform: "rotate(0deg)" },
      ],
      [
        { transform: "rotate(0deg)", easing: out },
        { transform: "rotate(-10deg)", offset: 0.12, easing: out },
        { transform: "rotate(-118deg)", offset: 0.3, easing: io },
        { transform: "rotate(-98deg)", offset: 0.4, easing: io },
        { transform: "rotate(-126deg)", offset: 0.5, easing: io },
        { transform: "rotate(-100deg)", offset: 0.6, easing: io },
        { transform: "rotate(-122deg)", offset: 0.7, easing: "cubic-bezier(0.5, 0, 0.3, 1)" },
        { transform: "rotate(-8deg)", offset: 0.9, easing: io },
        { transform: "rotate(0deg)" },
      ],
      2100,
      0.16,
      0.82,
    );
  }, [poseArms, waveSide]);

  /** Both arms up in a V, for a cheer. */
  const cheer = useCallback(() => {
    const out = "cubic-bezier(0.2, 0, 0, 1)";
    const io = "cubic-bezier(0.45, 0, 0.55, 1)";
    poseArms(
      ["L", "R"],
      [
        { transform: "rotate(0deg)", easing: "cubic-bezier(0.4, 0, 0.6, 1)" },
        { transform: "rotate(6deg)", offset: 0.08, easing: out },
        { transform: "rotate(-146deg)", offset: 0.3, easing: io },
        { transform: "rotate(-138deg)", offset: 0.55, easing: io },
        { transform: "rotate(-146deg)", offset: 0.72, easing: "cubic-bezier(0.5, 0, 0.3, 1)" },
        { transform: "rotate(0deg)" },
      ],
      [
        { transform: "rotate(0deg)", easing: out },
        { transform: "rotate(-14deg)", offset: 0.16, easing: out },
        { transform: "rotate(-22deg)", offset: 0.32, easing: io },
        { transform: "rotate(-8deg)", offset: 0.55, easing: io },
        { transform: "rotate(-20deg)", offset: 0.72, easing: "cubic-bezier(0.5, 0, 0.3, 1)" },
        { transform: "rotate(0deg)" },
      ],
      1700,
      0.2,
      0.8,
    );
  }, [poseArms]);

  /**
   * A small bow: the head dips and comes back up, the body following it a
   * little and late, about the feet.
   */
  const bow = useCallback(() => {
    const el = camRef.current;
    if (!el) return;
    const { ky } = zoom();
    const t = { duration: 1100, easing: "cubic-bezier(0.45, 0, 0.25, 1)", composite: "add" as CompositeOperation };
    el.querySelectorAll<HTMLElement>(".pfa-head, .pfa-backhair").forEach((plane) =>
      plane.animate(
        [
          { transform: "translateY(0)" },
          { transform: `translateY(${(2.6 * ky).toFixed(3)}%)`, offset: 0.32 },
          { transform: `translateY(${(2.6 * ky).toFixed(3)}%)`, offset: 0.52 },
          { transform: `translateY(${(-0.4 * ky).toFixed(3)}%)`, offset: 0.82 },
          { transform: "translateY(0)" },
        ],
        t,
      ),
    );
    figRef.current?.animate(
      [
        { transform: "scale(1, 1)" },
        { transform: "scale(1.01, 0.975)", offset: 0.38 },
        { transform: "scale(1.01, 0.975)", offset: 0.55 },
        { transform: "scale(1, 1)" },
      ],
      { ...t, composite: "replace" },
    );
  }, [zoom]);

  const react = useCallback(
    (kind: AvatarReaction = "hop") => {
      const el = stageRef.current;
      if (!el || reduce || typeof el.animate !== "function") return;
      const body = (full ? figRef.current : el) ?? el;
      const nudge = () =>
        body.animate(
          [{ transform: "scale(1)" }, { transform: "scale(0.965)", offset: 0.35 }, { transform: "scale(1.02)", offset: 0.7 }, { transform: "scale(1)" }],
          { duration: 300, easing: "cubic-bezier(0.2, 0, 0, 1)" },
        );
      switch (kind) {
        case "hop":
          hop();
          burst("mixed");
          break;
        case "spin": {
          // A full figure turns about its feet, so it leans rather than spins.
          const a = full ? 0.4 : 1;
          body.animate(
            [
              { transform: "rotate(0deg) scale(1)" },
              { transform: `rotate(${-14 * a}deg) scale(${1 - 0.12 * a})`, offset: 0.3 },
              { transform: `rotate(${8 * a}deg) scale(${1 + 0.05 * a})`, offset: 0.7 },
              { transform: "rotate(0deg) scale(1)" },
            ],
            { duration: 520, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
          );
          break;
        }
        case "nudge":
          nudge();
          break;
        case "wave":
          // Hands held together answer with a bow, not by letting go to wave.
          if (full && drawn.current.L?.pose.clasp) {
            bow();
            pullFace("joy", 1300);
            break;
          }
          if (full) waveArm();
          else waveHand();
          pullFace("joy", 1450);
          // Look toward the hand that waves.
          glance(!full ? 0.35 : waveSide() === "L" ? -0.25 : 0.25, -0.1, 1400);
          break;
        case "wink":
          nudge();
          pullFace("wink", 1000);
          burst("sparkle");
          break;
        case "wow":
          hop(6);
          pullFace("wow", 1150);
          burst("stars");
          break;
        case "love":
          hop(5);
          pullFace("love", 1400);
          burst("hearts");
          break;
        case "joy":
          hop();
          if (full) cheer();
          pullFace("joy");
          burst("mixed");
          break;
      }
    },
    [reduce, full, burst, pullFace, waveArm, waveHand, cheer, hop, glance, waveSide, bow],
  );

  // Now and then, pull a face unprompted: a wink or a grin every quarter
  // minute or so. Only for the playful avatar, only while it is on screen.
  useEffect(() => {
    const el = stageRef.current;
    if (!el || !playful || !fidget || reduce || paused) return;
    let t: number | undefined;
    const schedule = () => {
      t = window.setTimeout(() => {
        if (!document.hidden && !el.classList.contains("pfa-paused")) pullFace(Math.random() < 0.5 ? "wink" : "joy", 900);
        schedule();
      }, 11000 + Math.random() * 9000);
    };
    schedule();
    return () => window.clearTimeout(t);
  }, [playful, fidget, reduce, paused, pullFace]);

  // Draw every reaction layer once, all but invisible, while the page is
  // idle. The first time a browser draws a new kind of shape it compiles GPU
  // shaders for it, which held the first wave of a session for a fifth of a
  // second; done here, that cost lands just after load instead of on the tap
  // someone is watching. Browsers keep compiled shaders on disk, so for a
  // returning visitor this is close to free.
  useEffect(() => {
    const cam = camRef.current;
    if (!cam || !playful || reduce || warmedPage) return;
    const hasIdle = typeof window.requestIdleCallback === "function";
    let frame = 0;
    let warm: HTMLDivElement | null = null;
    const run = () => {
      const L = drawn.current.L;
      if (!L) return;
      warm = document.createElement("div");
      warm.className = "pfa-plane pfa-warm";
      warm.setAttribute("aria-hidden", "true");
      warm.innerHTML = [L.hand, L.palmL, L.palmR, ...Object.values(L.expressions), L.eyesClosed]
        .filter(Boolean)
        .map((m) => layerMarkup(m, framingNow.current))
        .join("");
      cam.prepend(warm);
      warmedPage = true;
      // Fetch the burst player now too, so the first tap does not wait on it.
      void loadLottie().catch(() => {});
      const tilt = warm.animate([{ transform: "rotate(2deg)" }, { transform: "rotate(-2deg)" }], 120);
      // Two frames: one to raster, one to draw.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          tilt.cancel();
          warm?.remove();
          warm = null;
        });
      });
    };
    const handle = hasIdle ? window.requestIdleCallback(run, { timeout: 1500 }) : window.setTimeout(run, 800);
    return () => {
      if (hasIdle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
      cancelAnimationFrame(frame);
      warm?.remove();
    };
  }, [playful, reduce]);

  useImperativeHandle(ref, () => ({ react }), [react]);

  const dropBurst = useCallback((id: number) => setBursts((b) => b.filter((x) => x.id !== id)), []);

  const tap = () => react(TAP_CYCLE[taps.current++ % TAP_CYCLE.length]);

  // Bursts play round the head, wherever the framing puts it.
  const burstBox = (): CSSProperties | undefined => {
    if (!full) return undefined;
    const [vx, vy, vw, vh] = parseBox(framingNow.current);
    const w = (1.5 * BUST_H * 100) / vw;
    const h = (1.5 * BUST_H * 100) / vh;
    return { left: `${((100 - vx) / vw) * 100 - w / 2}%`, top: `${((98 - vy) / vh) * 100 - h / 2}%`, width: `${w}%`, height: `${h}%` };
  };

  // A full figure fills a big stage, where a compositor layer per plane would
  // cost tens of megabytes each. Only the head's planes turn with depth
  // there; the backdrop and the body are painted flat, and an arm gets a
  // layer of its own just while it moves.
  const slot = (key: SlotKey, depth: string, extra = "") => (
    <div
      className={cn("pfa-slot", full && ["pfa-d-bg", "pfa-d-body", "pfa-d-legs"].includes(depth) ? "pfa-flat" : depth, extra)}
      data-slot={key}
    />
  );

  return (
    <div className={cn("relative isolate shrink-0", className)}>
      <div
        ref={stageRef}
        role={playful ? "button" : "img"}
        aria-label={playful ? `${label}. Press to make it react.` : label}
        tabIndex={playful ? 0 : undefined}
        onClick={playful ? tap : undefined}
        onKeyDown={
          playful
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  tap();
                }
              }
            : undefined
        }
        className={cn(
          "pfa-live relative h-full w-full overflow-hidden rounded-[inherit]",
          full && "pfa-full",
          playful &&
            "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        )}
      >
        <div ref={camRef} className="pfa-cam">
          {slot("bg", "pfa-d-bg")}
          {slot("bgFx", "pfa-d-bg")}
          {slot("shadow", "pfa-flat", "pfa-ground")}
          <div ref={figRef} className="pfa-plane pfa-figure">
            <div className="pfa-plane pfa-bob pfa-backhair">
              {slot("back", "pfa-d-back")}
              {slot("backSwing", "pfa-d-back", "pfa-tail")}
            </div>
            <div className="pfa-plane pfa-legs">{slot("legs", "pfa-d-legs")}</div>
            <div className="pfa-plane pfa-breath">{slot("body", "pfa-d-body")}</div>
            <div className="pfa-plane pfa-bob pfa-head">
              {slot("headA", "pfa-d-face")}
              {slot("eyes", "pfa-d-feat")}
              {slot("eyesClosed", "pfa-d-feat", "pfa-lids")}
              {slot("brows", "pfa-d-feat")}
              {slot("mouth", "pfa-d-feat")}
              {slot("nose", "pfa-d-feat")}
              {slot("glassesBack", "pfa-d-specs")}
              {slot("hairFront", "pfa-d-hair")}
              {slot("earFront", "pfa-d-hair")}
              {slot("glasses", "pfa-d-specs")}
              {slot("hat", "pfa-d-hat")}
              {slot("hatSwing", "pfa-d-hat")}
            </div>
            {/* The arms in front of the head, so a raised hand covers the hair
                that falls past the face, not the other way round. They breathe
                with the body: same animation, started together. */}
            <div className="pfa-plane pfa-breath">
              {(["L", "R"] as const).map((s) => (
                <div key={s} className={`pfa-plane pfa-arm pfa-arm-${s.toLowerCase()}`}>
                  {slot(`arm${s}`, "pfa-d-body")}
                  <div className="pfa-plane pfa-fore">
                    {slot(`fore${s}`, "pfa-d-body")}
                    {slot(`hand${s}`, "pfa-d-body")}
                    {slot(`palm${s}`, "pfa-d-body", "pfa-palm")}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {bursts.map((b) => (
        <AvatarBurst key={b.id} id={b.id} kind={b.kind} onDone={dropBurst} style={burstBox()} />
      ))}
    </div>
  );
});

function layerMarkup(inner: string, viewBox: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid slice" class="pfa pfa-anim pfa-layer" aria-hidden="true" focusable="false">${inner}</svg>`;
}
