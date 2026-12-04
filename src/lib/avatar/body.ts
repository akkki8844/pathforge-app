/**
 * The figure below the head: proportions for each build, the skin of the
 * body, the hands, and the shared light model the clothes use.
 *
 * Same box as the head: x = 100 is the centre line, the skull top is at
 * y = 46 and the chin near y = 140. The figure stands about five heads tall,
 * soles on the ground at y = GROUND. Everything is drawn in front view with
 * the light from above and to the viewer's left, like the face.
 *
 * Arms are jointed. Each arm is an upper arm that turns about the shoulder
 * and a forearm and hand that turn about the elbow, drawn as separate pieces
 * that overlap at round joints, so the live avatar can wave a real arm by
 * turning the two pieces and nothing has to be redrawn.
 */

import { mix, skinShadow } from "./color";
import { type P, ell, f2, lerp, line, linear, loop, path, pt, radial, soft, through } from "./svg";

/* ------------------------------------------------------------------ builds */

export interface Build {
  /** Half-width across the shoulders, to the outer edge of the arms. */
  sh: number;
  /** Half-width of the chest just under the arms. */
  ch: number;
  /** Half-width at the waist. */
  wa: number;
  /** Half-width at the hips. */
  hi: number;
  /** Arm thickness, as a multiple of the regular build's. */
  arm: number;
  /** Leg thickness, likewise. */
  leg: number;
}

export const BUILD_GEO: Record<string, Build> = {
  regular: { sh: 60, ch: 41.5, wa: 36, hi: 42, arm: 1, leg: 1.06 },
  slim: { sh: 55, ch: 37, wa: 31.5, hi: 37, arm: 0.88, leg: 0.92 },
  athletic: { sh: 66, ch: 46.5, wa: 37.5, hi: 41, arm: 1.16, leg: 1.14 },
  curvy: { sh: 56, ch: 40, wa: 32, hi: 49, arm: 0.96, leg: 1.2 },
  plus: { sh: 64, ch: 50, wa: 52, hi: 54, arm: 1.26, leg: 1.34 },
};

/* ---------------------------------------------------------------- geometry */

/** Where the soles meet the ground, as drawn. */
export const GROUND = 528;

/**
 * Proportions. The body is drawn tall and then fitted under the head the way
 * Snapchat's characters are built: a big head on a slim body, the shoulders
 * hardly wider than the head, a short torso and long legs (the crotch a
 * little past the middle of the figure). Below the neck everything is
 * narrowed by `sx`; the torso is shortened by `torso` about the base of the
 * neck and the legs by `legs` below the belt, so the figure stands under four
 * heads tall. Hands and shoes are drawn at their own size inside these groups
 * (they are counter-scaled), so they come out big and round, not squashed.
 */
export const FIT = { sx: 0.78, torso: 0.62, legs: 0.71, neck: 150, belt: 298 } as const;
export const fitX = (x: number) => 100 + (x - 100) * FIT.sx;
export const torsoY = (y: number) => FIT.neck + (y - FIT.neck) * FIT.torso;
export const legY = (y: number) => torsoY(FIT.belt) + (y - FIT.belt) * FIT.legs;
/** The ground under the fitted figure. */
export const FLOOR = legY(GROUND);
const mtx = (sy: number, ty: number) => `matrix(${FIT.sx} 0 0 ${sy} ${f2(100 * (1 - FIT.sx))} ${f2(ty)})`;
/** For the torso, neck and arms. */
export const TORSO_FIT = mtx(FIT.torso, FIT.neck * (1 - FIT.torso));
/** For the legs, the shoes and the shadow on the ground. */
export const LEGS_FIT = mtx(FIT.legs, torsoY(FIT.belt) - FIT.belt * FIT.legs);
/** Undoes either fit for a part drawn at its own size about (x, y). */
export const unfit = (x: number, y: number, sy: number) =>
  `translate(${f2(x)} ${f2(y)}) scale(${f2(1 / FIT.sx)} ${f2(1 / sy)}) translate(${f2(-x)} ${f2(-y)})`;

/** Heights down the body, the same for every build. */
export const Y = {
  neckBase: 150,
  shoulder: 168,
  armpit: 206,
  chest: 226,
  waist: 284,
  /** Where trousers sit. */
  belt: 298,
  hip: 324,
  crotch: 348,
  knee: 430,
  ankle: 502,
} as const;

export interface Arm {
  /** -1 for the arm on the viewer's left, +1 on the right: which way is "out". */
  o: -1 | 1;
  shoulder: P;
  elbow: P;
  wrist: P;
  /** Outer and inner half-widths of the upper arm, t from shoulder to elbow. */
  upper: (t: number) => [number, number];
  /** And of the forearm, elbow to wrist. */
  fore: (t: number) => [number, number];
}

export interface Leg {
  o: -1 | 1;
  /** Centre and half-width of the leg at a height, from the hip to the ankle. */
  at: (y: number) => [c: number, h: number];
  knee: P;
  ankle: P;
}

export interface Geo {
  b: Build;
  arms: [Arm, Arm];
  legs: [Leg, Leg];
  /** Half-width of the torso at a height, for clothes to follow. */
  torso: (y: number) => number;
}

/** Piecewise-linear lookup through (x, value) pairs sorted by x. */
function table(pairs: [number, number][]): (x: number) => number {
  return (x) => {
    if (x <= pairs[0][0]) return pairs[0][1];
    for (let i = 1; i < pairs.length; i++) {
      const [x1, v1] = pairs[i];
      if (x <= x1) {
        const [x0, v0] = pairs[i - 1];
        // Smoothstep between keys, so a profile has no kinks at them.
        const t = (x - x0) / (x1 - x0);
        return v0 + (v1 - v0) * t * t * (3 - 2 * t);
      }
    }
    return pairs[pairs.length - 1][1];
  };
}

const geoCache = new Map<string, Geo>();

/**
 * How the legs stand, per leg: how far the knee and the ankle move out from
 * the regular stance (in, if negative), before the fit.
 */
export interface Stance {
  L: [knee: number, ankle: number];
  R: [knee: number, ankle: number];
}

export function figureGeo(build: string, stance?: Stance): Geo {
  const key = stance ? `${build}:${stance.L.join(",")}:${stance.R.join(",")}` : build;
  const hit = geoCache.get(key);
  if (hit) return hit;
  const b = BUILD_GEO[build] ?? BUILD_GEO.regular;
  const a = b.arm;
  const upperOut = table([[0, 12.6], [0.16, 12.5], [0.55, 10.6], [1, 9.2]]);
  const upperIn = table([[0, 9.6], [0.3, 9.9], [0.65, 9.1], [1, 8.6]]);
  const foreOut = table([[0, 9.1], [0.22, 9.5], [0.62, 7.9], [1, 6.5]]);
  const foreIn = table([[0, 8.6], [0.26, 8.9], [0.66, 7.1], [1, 6]]);
  const arm = (o: -1 | 1): Arm => ({
    o,
    shoulder: [100 + o * (b.sh - 9.5 * a), 184],
    // A loose arm is never quite straight: the elbow hangs a little out
    // from the shoulder and the waist, so light shows between the arm and
    // the body, and the forearm turns back in to bring the hand beside the
    // thigh. The hand reaches a little below the crotch.
    elbow: [100 + o * Math.max(b.sh - 3.5 * a, b.wa + 13.6 * a), 268],
    wrist: [100 + o * (b.hi + 6.6 * a), 344],
    upper: (t) => [upperOut(t) * a, upperIn(t) * a],
    fore: (t) => [foreOut(t) * a, foreIn(t) * a],
  });

  const L = b.leg;
  const hipX = b.hi;
  const leg = (o: -1 | 1): Leg => {
    const [kneeDx, ankleDx] = stance ? stance[o === -1 ? "L" : "R"] : [0, 0];
    // Centre line and half-widths, hip to ankle, for the leg on the viewer's
    // left; the right one mirrors it.
    const top = [(hipX + 0.5) / 2, (hipX - 0.5) / 2];
    // Feet a little apart, under the hips: an easy, planted stance.
    const kneeC = 14.6 + 3.6 * L + (b.hi - 41) * 0.22 + kneeDx;
    const ankleC = 18.4 + 2.6 * L + (b.hi - 41) * 0.12 + ankleDx;
    const c = table([[330, top[0]], [384, lerp(top[0], kneeC, 0.52)], [Y.knee, kneeC], [456, lerp(kneeC, ankleC, 0.18) + 0.7], [Y.ankle, ankleC]]);
    const h = table([[330, top[1]], [384, lerp(top[1], 12.6 * L, 0.38)], [Y.knee, 12.4 * L], [456, 13.2 * L], [482, 9.2 * L], [Y.ankle, 6.9 * L]]);
    return {
      o,
      at: (y) => [100 + o * c(y), h(y)],
      knee: [100 + o * kneeC, Y.knee],
      ankle: [100 + o * ankleC, Y.ankle],
    };
  };

  const torso = table([
    [140, 17.5], [154, 22], [161, (17.5 + b.sh) / 2 + 2], [168, b.sh - 12], [177, b.sh - 4],
    [194, b.ch + 4], [Y.armpit, b.ch], [Y.chest, b.ch - 0.6], [256, (b.ch + b.wa) / 2],
    [Y.waist, b.wa], [304, (b.wa + b.hi) / 2 + 1.5], [Y.hip, b.hi], [340, b.hi - 1.5],
  ]);

  const g: Geo = { b, arms: [arm(-1), arm(1)], legs: [leg(-1), leg(1)], torso };
  geoCache.set(key, g);
  return g;
}

/* ------------------------------------------------------------------ poses */

/**
 * Each pose as turns of the upper arm (about the shoulder) and the forearm
 * (about the elbow), in degrees, clockwise on screen, for the arm on the
 * viewer's left and right; and which hand each arm ends in.
 */
export interface Pose {
  L: [number, number];
  R: [number, number];
  hands: { L: HandPose; R: HandPose };
  /** The legs, if the pose moves them. */
  legs?: Stance;
  /** The head tipped about the neck, degrees clockwise on screen. */
  tilt?: number;
  /**
   * Both hands brought together in front of the body, wrists at this height
   * (fitted). Shoulders are wider on some builds than others, so the arm
   * angles are solved for each build (see poseAngles) and L and R are only
   * a fallback.
   */
  clasp?: number;
  /**
   * Where each wrist goes (fitted coordinates), solved for each build like
   * `clasp`; "elbow" tucks the hand under the other arm's elbow.
   */
  reach?: { L?: P | "elbow"; R?: P | "elbow" };
  /** Where the eyes rest, as a shift of the irises in drawing units (+x right, +y down). */
  gaze?: [number, number];
}

/** Feet planted wide: hands on hips, a cheer. */
const WIDE: Stance = { L: [5, 11], R: [5, 11] };
/** Weight on the right leg, the left foot out to the side. */
const EASY: Stance = { L: [2, 8], R: [0, 0] };

export const POSE_ARMS: Record<string, Pose> = {
  relaxed: { L: [0, 0], R: [0, 0], hands: { L: "relaxed", R: "relaxed" } },
  hips: { L: [39.9, -86.4], R: [-39.9, 86.4], hands: { L: "fist", R: "fist" }, legs: WIDE },
  hip: { L: [0, 0], R: [-39.9, 86.4], hands: { L: "relaxed", R: "fist" }, legs: EASY, tilt: -4 },
  hi: { L: [0, 0], R: [-66, -140], hands: { L: "relaxed", R: "open" }, legs: EASY, tilt: 4 },
  peace: { L: [0, 0], R: [-58, -154], hands: { L: "relaxed", R: "peace" }, legs: EASY, tilt: 6 },
  cheer: { L: [134, 24], R: [-134, -24], hands: { L: "open", R: "open" }, legs: WIDE },
  flex: { L: [80, 105], R: [-80, -105], hands: { L: "fist", R: "fist" }, legs: WIDE },
  thumbs: { L: [0, 0], R: [-44, -160], hands: { L: "relaxed", R: "thumb" }, legs: EASY, tilt: 4 },
  // Hands pressed together in front of the chest.
  namaste: { L: [5.2, -120.7], R: [-5.2, 120.7], hands: { L: "pray", R: "pray" }, tilt: 3, clasp: torsoY(229) },
  // Chin on a fist, the other arm folded under its elbow, the head leaning
  // into the hand: Snapchat's thinking pose.
  think: { L: [11.4, -108.2], R: [54.4, 132.7], hands: { L: "relaxed", R: "fist" }, legs: EASY, tilt: 5, reach: { R: [108, 157], L: "elbow" }, gaze: [-1.9, -1.6] },
  // Easy and casual: both hands pushed into the front pockets of the
  // trousers, the wrists just below the openings.
  pockets: {
    L: [6.5, -30.3], R: [-6.5, 30.3], hands: { L: "pocket", R: "pocket" }, legs: EASY, tilt: -3,
    reach: { L: [fitX(67.8), legY(329.5)], R: [fitX(132.2), legY(329.5)] },
  },
};

/** How far apart the wrists sit when a pose brings the hands together. */
const CLASP_GAP = 5.6;

/**
 * The arm angles a pose gives on a build: as written, or for a pose that
 * brings the hands together, solved so the wrists meet in front of the body
 * whatever the build's shoulders. Two-link reach in the fitted figure, the
 * elbow out to the side.
 */
export function poseAngles(pose: Pose, g: Geo): { L: [number, number]; R: [number, number] } {
  const y = pose.clasp;
  const reach: { L?: P | "elbow"; R?: P | "elbow" } =
    y !== undefined ? { L: [100 - CLASP_GAP, y], R: [100 + CLASP_GAP, y] } : (pose.reach ?? {});
  if (!reach.L && !reach.R) return { L: pose.L, R: pose.R };
  const deg = (x: number, yy: number) => (Math.atan2(yy, x) * 180) / Math.PI;
  const norm = (a: number) => +((((a % 360) + 540) % 360) - 180).toFixed(1);
  const solve = (arm: Arm, to: P): { turn: [number, number]; elbow: P } => {
    const S: P = [fitX(arm.shoulder[0]), torsoY(arm.shoulder[1])];
    const E0: P = [fitX(arm.elbow[0]), torsoY(arm.elbow[1])];
    const W0: P = [fitX(arm.wrist[0]), torsoY(arm.wrist[1])];
    const l1 = Math.hypot(E0[0] - S[0], E0[1] - S[1]);
    const l2 = Math.hypot(W0[0] - E0[0], W0[1] - E0[1]);
    const dx = to[0] - S[0];
    const dy = to[1] - S[1];
    const dist = Math.hypot(dx, dy) || 1;
    const d = Math.max(Math.abs(l1 - l2) + 0.01, Math.min(l1 + l2 - 0.01, dist));
    const [ux, uy] = [dx / dist, dy / dist];
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const c: P = [S[0] + ux * along, S[1] + uy * along];
    const e1: P = [c[0] - uy * h, c[1] + ux * h];
    const e2: P = [c[0] + uy * h, c[1] - ux * h];
    // The elbow hangs: of the two ways the arm can bend, the one with the
    // elbow lower (and so out to the side, for hands brought in front).
    const E = e1[1] > e2[1] ? e1 : e2;
    const W: P = [S[0] + ux * d, S[1] + uy * d];
    const a1 = norm(deg(E[0] - S[0], E[1] - S[1]) - deg(E0[0] - S[0], E0[1] - S[1]));
    const total = norm(deg(W[0] - E[0], W[1] - E[1]) - deg(W0[0] - E0[0], W0[1] - E0[1]));
    return { turn: [a1, norm(total - a1)], elbow: E };
  };
  const out = { L: pose.L, R: pose.R };
  const elbows: { L?: P; R?: P } = {};
  for (const side of ["L", "R"] as const) {
    const to = reach[side];
    if (!to || to === "elbow") continue;
    const r = solve(g.arms[side === "L" ? 0 : 1], to);
    out[side] = r.turn;
    elbows[side] = r.elbow;
  }
  // A hand tucked under the other arm's elbow, holding it up.
  for (const side of ["L", "R"] as const) {
    const other = elbows[side === "L" ? "R" : "L"];
    if (reach[side] !== "elbow" || !other) continue;
    const o = side === "L" ? 1 : -1;
    out[side] = solve(g.arms[side === "L" ? 0 : 1], [other[0] - o * 4, other[1] + 9]).turn;
  }
  return out;
}

/* ------------------------------------------------------------------ tubes */

const unit = (a: P, b: P): [P, number] => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return [[dx / len, dy / len], len];
};

/**
 * The outline of a limb segment from `a` to `b`, between t0 and t1 of its
 * length, as point runs: the outer side, an optional round end, the inner
 * side. `prof(t)` gives the outer and inner half-widths and `grow` widens
 * both (a sleeve over the arm). Ends without a cap are cut straight across.
 */
export function tube(
  a: P, b: P, o: number, prof: (t: number) => [number, number],
  t0: number, t1: number,
  opt: { grow?: number; capStart?: boolean; capEnd?: boolean; flare?: number; n?: number; squash?: number } = {},
): string {
  const [d, len] = unit(a, b);
  const nOut: P = [o * d[1], -o * d[0]];
  const n = opt.n ?? 8;
  const g = opt.grow ?? 0;
  const at = (t: number, side: 1 | -1): P => {
    const [wo, wi] = prof(t);
    // A sleeve flares toward its open end.
    const fl = opt.flare ? opt.flare * Math.max(0, (t - t0) / Math.max(1e-6, t1 - t0)) ** 2 : 0;
    const w = (side === 1 ? wo : wi) + g + fl;
    return [a[0] + d[0] * len * t + nOut[0] * w * side, a[1] + d[1] * len * t + nOut[1] * w * side];
  };
  const outer: P[] = [];
  const inner: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    outer.push(at(t, 1));
    inner.push(at(t, -1));
  }
  const cap = (t: number, dir: 1 | -1): P[] => {
    // A half circle across the end, bulging along the limb; the shoulder end
    // is squashed flat so a sleeve meets the shoulder line instead of
    // rising above it like a pad.
    const sq = dir === -1 ? (opt.squash ?? 1) : 1;
    const [wo, wi] = prof(t);
    const r = (wo + wi) / 2 + g;
    const off = (wo - wi) / 2;
    const c: P = [a[0] + d[0] * len * t + nOut[0] * off, a[1] + d[1] * len * t + nOut[1] * off];
    const pts: P[] = [];
    for (const deg of [40, 90, 140]) {
      const ph = (deg * Math.PI) / 180;
      pts.push([
        c[0] + r * (Math.cos(ph) * nOut[0] * dir + Math.sin(ph) * d[0] * dir * sq),
        c[1] + r * (Math.cos(ph) * nOut[1] * dir + Math.sin(ph) * d[1] * dir * sq),
      ]);
    }
    // dir 1 runs outer to inner at the far end; dir -1 inner to outer at the near end.
    return pts;
  };
  const innerBack = inner.slice().reverse();
  if (opt.capStart && opt.capEnd) {
    // Outer side down, round the far end, inner side back, round the near end.
    const endCap = cap(t1, 1);
    const startCap = cap(t0, -1);
    return loop([...outer, ...endCap, ...innerBack, ...startCap.map((p) => p)]);
  }
  if (opt.capEnd) {
    return `M${pt(outer[0])}${through([...outer, ...cap(t1, 1), ...innerBack])} Z`;
  }
  if (opt.capStart) {
    return `M${pt(inner[n])}${through([...innerBack, ...cap(t0, -1), ...outer])} Z`;
  }
  return `M${pt(outer[0])}${through(outer)} L${pt(inner[n])}${through(innerBack)} Z`;
}

/** A point along an arm segment, `w` units out from its centre line. */
export function onLimb(a: P, b: P, o: number, t: number, w: number): P {
  const [d, len] = unit(a, b);
  return [a[0] + d[0] * len * t + o * d[1] * w, a[1] + d[1] * len * t - o * d[0] * w];
}

/** The angle of a segment from hanging straight down, in degrees, clockwise. */
export function hangAngle(a: P, b: P): number {
  return (Math.atan2(-(b[0] - a[0]), b[1] - a[1]) * 180) / Math.PI;
}

/* -------------------------------------------------------------- the light */

/**
 * Shading across each round part: lit a little left of centre, turning into
 * shadow on the right. One gradient per part and material, all in user space,
 * so a part fills its own outline a second time with it and needs no clip.
 */
export interface Shades {
  defs: string;
  /** Gradient ids by part: torso, the two arms, the two legs, the neck. */
  skin: Record<"torso" | "armL" | "armR" | "legL" | "legR" | "neck", string>;
  cloth: Record<"torso" | "armL" | "armR" | "legL" | "legR" | "neck", string>;
}

export function shades(g: Geo, uid: string, skin: string): Shades {
  const lit = mix(skin, "#ffffff", 0.55);
  const deep = skinShadow(skin, 0.5);
  const CL = "#ffffff";
  const CD = "#120a1c";
  const span = (x0: number, x1: number, y: number, id: string, light: string, dark: string, la: number, da: number) =>
    linear(id, x0, y, x1, y, [
      [0, dark, da * 0.34], [0.1, dark, 0], [0.13, light, 0], [0.3, light, la], [0.5, light, 0],
      [0.53, dark, 0], [0.8, dark, da * 0.72], [0.93, dark, da], [1, dark, da * 0.62],
    ]);
  const [aL, aR] = g.arms;
  const [lL, lR] = g.legs;
  const armSpan = (arm: Arm): [number, number] => {
    const xs = [arm.shoulder[0], arm.elbow[0], arm.wrist[0]];
    return [Math.min(...xs) - 13 * g.b.arm, Math.max(...xs) + 13 * g.b.arm];
  };
  const legSpan = (leg: Leg): [number, number] => {
    const [c0, h0] = leg.at(340);
    const [c1, h1] = leg.at(Y.knee);
    return [Math.min(c0 - h0, c1 - h1) - 2, Math.max(c0 + h0, c1 + h1) + 2];
  };
  const parts: [keyof Shades["skin"], [number, number]][] = [
    ["torso", [100 - g.b.hi - 6, 100 + g.b.hi + 6]],
    ["armL", armSpan(aL)],
    ["armR", armSpan(aR)],
    ["legL", legSpan(lL)],
    ["legR", legSpan(lR)],
    ["neck", [82, 118]],
  ];
  let defs = "";
  const skinIds = {} as Shades["skin"];
  const clothIds = {} as Shades["cloth"];
  for (const [k, [x0, x1]] of parts) {
    skinIds[k] = `${uid}k${k}`;
    clothIds[k] = `${uid}c${k}`;
    defs += span(x0, x1, 0, skinIds[k], lit, deep, 0.3, 0.5);
    defs += span(x0, x1, 0, clothIds[k], CL, CD, 0.17, 0.44);
  }
  return { defs, skin: skinIds, cloth: clothIds };
}

/** A shape filled flat, then again with its part's shading over it. */
export const shaded = (d: string, fill: string, shadeId: string, extra = "") =>
  path(d, fill, extra) + path(d, `url(#${shadeId})`);

/* ------------------------------------------------------------------- skin */

/** The point of the shoulder, where the line from the neck turns down the arm. */
export function shoulderTip(g: Geo, o: number, grow = 0): P {
  return [100 + o * (g.b.sh - 7.5 * g.b.arm + grow * 0.75), 172 - grow * 0.6];
}

/** The armpit, where the inside of the arm meets the side of the body. */
export function armpitAt(g: Geo, o: number, grow = 0): P {
  return [100 + o * (g.b.ch - 0.5 + grow * 0.4), 209];
}

/**
 * The upper arm, or a sleeve over it: a tube from the shoulder joint down to
 * `to` (a round end at the elbow, or a hem cut straight across), its top a
 * ball round the joint. The arm turns about that joint, so a ball looks the
 * same at any angle: a raised arm keeps a round shoulder instead of swinging
 * the shoulder line and the armhole out with it. The ball is drawn taller
 * than wide by the torso's fit, so once fitted it is round.
 */
export function upperArmShape(_g: Geo, arm: Arm, opt: { grow?: number; to?: number; flare?: number } = {}): string {
  const to = opt.to ?? 1;
  const fl = (t: number) => (opt.flare ? opt.flare * Math.max(0, t / to) ** 2 : 0);
  const prof = (t: number): [number, number] => {
    const [wo, wi] = arm.upper(t);
    return [wo + fl(t), wi + fl(t)];
  };
  return tube(arm.shoulder, arm.elbow, arm.o, prof, 0, to, {
    grow: opt.grow ?? 0, capStart: true, capEnd: to >= 1, squash: FIT.sx / FIT.torso, n: 10,
  });
}

export function upperArmPath(g: Geo, arm: Arm): string {
  return upperArmShape(g, arm);
}

export function forearmPath(arm: Arm, grow = 0): string {
  return tube(arm.elbow, arm.wrist, arm.o, arm.fore, 0, 1, { capStart: true, capEnd: true, grow });
}

export function legPath(leg: Leg, from = 322, to: number = Y.ankle + 6): string {
  const outer: P[] = [];
  const inner: P[] = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const y = from + ((to - from) * i) / steps;
    const [c, h] = leg.at(y);
    outer.push([c + leg.o * h, y]);
    inner.push([c - leg.o * h, y]);
  }
  return `M${pt(outer[0])}${through(outer)} L${pt(inner[steps])}${through(inner.slice().reverse())} Z`;
}

/** Light on a hand: a warm one, so on deep skin it reads as sheen, not grey. */
const handLight = (skin: string) => mix(skin, "#ffd6b8", 0.36);

/** A finger: a round-ended stroke over a slightly wider shadow one, so fingers side by side stay separate. */
function finger(d: string, w: number, skin: string, crease: string): string {
  return (
    `<path d="${d}" fill="none" stroke="${crease}" stroke-width="${f2(w + 0.7)}" stroke-linecap="round" opacity=".38"/>` +
    `<path d="${d}" fill="none" stroke="${skin}" stroke-width="${w}" stroke-linecap="round"/>`
  );
}

/**
 * A faint dark rim round a hand's outline, drawn under it, so the hand reads
 * over skin (a fist at the chin) without looking outlined.
 */
const rim = (d: string, crease: string, w = 0.9) =>
  path(d, crease, ` stroke="${crease}" stroke-width="${w}" stroke-linejoin="round" opacity=".42"`);

/**
 * A relaxed hand hanging at the side, the way a standing figure holds it: the
 * palm toward the thigh and turned a little back, so the viewer sees the back
 * of the hand, the fingers loosely curled in together and the thumb lying in
 * front along the first finger. Drawn for the viewer's left and mirrored for
 * the right; `o` says which, so the light still falls from the viewer's left.
 * Local frame: the wrist at the origin, the hand pointing down +y, the thigh
 * toward +x. It starts narrower than the wrist so it tucks into the sleeve or
 * the forearm without a step.
 */
function relaxedHand(skin: string, o: -1 | 1 = -1): string {
  const crease = skinShadow(skin, 0.38);
  const deep = skinShadow(skin, 0.55);
  const lit = handLight(skin);
  // The back of the hand and the curled fingers as one soft mass: the little
  // finger shortest on the outside, the first finger curling in toward the
  // thigh under the thumb.
  const mass = loop([
    [-4.9, -4], [-5.4, 2.6], [-6.3, 8.4], [-6.6, 12.6], [-6.1, 15.6], [-3.6, 17.6],
    [0.2, 18.6], [3.6, 18.2], [6.3, 16.6], [6.6, 12.8], [6, 6.4], [5.1, -4],
  ]);
  const thumb = loop([[3, 0.6], [6.2, 2.6], [8.3, 7.4], [8.2, 12.2], [6.9, 15.7], [5.1, 16], [4.3, 12.6], [3.7, 6.8]]);
  // Shade on the side away from the light, a highlight on the side toward it.
  const away = o === -1;
  return (
    // A thin dark rim first, so a hand over bare skin still reads.
    rim(mass, crease) +
    // The fingers, little to first, curling in toward the thigh and away
    // from the viewer; each over a darker rim so they stay apart.
    finger("M-4.7 12.4 Q-5.7 17.2 -3.9 20", 3.6, skin, crease) +
    finger("M-2 13.4 Q-2.6 19.4 -0.7 22.1", 3.9, skin, crease) +
    finger("M0.9 13.8 Q0.8 20.2 2.7 22.6", 4, skin, crease) +
    finger("M3.7 13.6 Q4.4 18.8 6 20.6", 3.8, skin, crease) +
    // Their ends turn into shadow.
    line("M-4.6 18.8 Q-1 22.6 2.2 22.2 Q4.6 21.4 5.8 19.6", deep, 2.4, ` opacity=".14"`) +
    // The back of the hand over the bases of the fingers.
    path(mass, skin) +
    // The knuckles catch a little light.
    ell(-4.3, 13.5, 1.5, 0.75, lit, ` opacity=".22"`) +
    ell(-1.4, 14.5, 1.6, 0.75, lit, ` opacity=".22"`) +
    ell(1.5, 14.8, 1.6, 0.75, lit, ` opacity=".18"`) +
    (away
      ? line("M-4.6 -1.4 Q-5.7 5.4 -6 12", lit, 2, ` opacity=".3"`) + line("M5.3 -1 Q6.3 7 6.2 14", deep, 2.2, ` opacity=".18"`)
      : line("M-4.7 0 Q-5.8 6.6 -6 13.4", deep, 2.4, ` opacity=".2"`) + line("M5.6 6 Q6.6 11 6.4 16", lit, 1.6, ` opacity=".24"`)) +
    // The thumb, in front, with a soft shadow where it lies on the finger.
    path(thumb, deep, ` transform="translate(-0.9 0.8)" opacity=".2"`) +
    rim(thumb, crease, 0.8) +
    path(thumb, skin) +
    (away
      ? line("M7.5 6.4 Q8.1 10.4 7 14", deep, 1.4, ` opacity=".22"`) + line("M4.6 3.4 Q4.6 8.6 5.2 12.6", lit, 1.4, ` opacity=".28"`)
      : line("M6.6 3.6 Q8.2 8 7.6 12.6", lit, 1.6, ` opacity=".3"`) + line("M4.4 5 Q4.5 10 5.5 14.4", deep, 1.2, ` opacity=".2"`))
  );
}

/** A straight finger from (x1, y1) to (x2, y2), with a soft light down its middle so it reads round. */
function litFinger(x1: number, y1: number, x2: number, y2: number, w: number, skin: string, crease: string, lit: string): string {
  const at = (t: number) => `${f2(lerp(x1, x2, t))} ${f2(lerp(y1, y2, t))}`;
  return finger(`M${x1} ${y1} L${x2} ${y2}`, w, skin, crease) + line(`M${at(0.3)} L${at(0.84)}`, lit, 1.6, ` opacity=".22"`);
}

/** The palm of a raised hand, shared by the open hand and the peace sign. */
const PALM = loop([[-5.4, -4], [-7.4, 4], [-8.6, 12], [-6.8, 18.6], [0, 20.4], [6.6, 18.8], [8.6, 12.6], [7.6, 4], [5.4, -4]]);

/**
 * The palm filled, cupped a little: lighter in the middle, darker toward its
 * edges, whichever way the arm has turned it.
 */
const cupped = (d: string, skin: string, lit: string, deep: string, cx: number, cy: number) =>
  path(d, skin) + ell(cx, cy, 4.6, 6, lit, ` opacity=".14"`) + line(d, deep, 1.6, ` opacity=".07"`);

/**
 * An open hand, palm to the viewer and fingers spread, for waving. Drawn
 * hanging (fingers down) in the same local frame, with the thumb to the
 * outside, so that once the arm is raised the thumb points in toward the head.
 */
function openHand(skin: string): string {
  const crease = skinShadow(skin, 0.38);
  const deep = skinShadow(skin, 0.55);
  const lit = handLight(skin);
  return (
    rim(PALM, crease) +
    litFinger(-6, 14, -8.4, 28.6, 4.4, skin, crease, lit) +
    litFinger(-2, 16, -2.8, 32.6, 4.6, skin, crease, lit) +
    litFinger(2, 16, 2.8, 32.2, 4.5, skin, crease, lit) +
    litFinger(5.8, 14, 7.8, 27, 4.1, skin, crease, lit) +
    cupped(PALM, skin, lit, deep, 0, 9) +
    litFinger(-6.6, 5.4, -13.4, 12.2, 4.8, skin, crease, lit) +
    line("M-5 8 Q0 11.5 5.4 8.6 M-3.6 13.6 Q1 15.6 5.6 12.8", crease, 0.9, ` opacity=".5"`) +
    line("M-5.6 4.6 Q-2 13 -4.2 17", crease, 0.9, ` opacity=".45"`)
  );
}

/**
 * A peace sign: first two fingers up in a V, the others folded under the
 * thumb. Same frame and orientation as the open hand.
 */
function peaceHand(skin: string): string {
  const crease = skinShadow(skin, 0.38);
  const deep = skinShadow(skin, 0.55);
  const lit = handLight(skin);
  return (
    rim(PALM, crease) +
    litFinger(-5.4, 14, -9.8, 31.4, 4.6, skin, crease, lit) +
    litFinger(-1.6, 15.6, -1, 33, 4.8, skin, crease, lit) +
    finger("M2.4 16 L2.8 22", 4.6, skin, crease) +
    finger("M6 14.4 L6.6 20.2", 4.2, skin, crease) +
    cupped(PALM, skin, lit, deep, -0.6, 8.6) +
    line("M-3.6 13.6 Q1 15.6 5.6 12.8", crease, 0.9, ` opacity=".5"`) +
    // The folded fingers curl away into shadow.
    line("M2.4 19.6 L2.8 21.6 M6.1 18 L6.5 19.8", deep, 2.6, ` opacity=".2"`) +
    // The thumb folds across the curled fingers.
    finger("M-6.8 5.6 Q-2.6 14.6 3.4 16.8", 4.6, skin, crease) +
    line("M-5 8.2 Q-2.2 13.4 1.4 15.4", lit, 1.5, ` opacity=".26"`)
  );
}

/** A loose fist, for a hand resting on the hip: the knuckles and a wrapped thumb. */
function fistHand(skin: string): string {
  const crease = skinShadow(skin, 0.38);
  const deep = skinShadow(skin, 0.55);
  const lit = handLight(skin);
  const back = loop([[-5.2, -4], [-6.4, 3.6], [-7.2, 10.6], [-5.8, 15.6], [-1, 17.4], [4.4, 16.6], [6.8, 11.6], [6.4, 3.4], [5.2, -4]]);
  return (
    rim(back, crease) +
    path(back, skin) +
    // The curled fingers under the knuckles turn away into shadow.
    line("M-5.4 14.6 Q-1.4 17 4 15.6", deep, 2.4, ` opacity=".16"`) +
    line("M-5.6 12.6 Q-4 15.4 -1.6 15.6 M-1.8 13.6 Q0.2 16.2 2.6 15.4", crease, 0.9, ` opacity=".5"`) +
    ell(-4.2, 11.6, 1.5, 0.8, lit, ` opacity=".25"`) +
    ell(-0.8, 12.6, 1.6, 0.8, lit, ` opacity=".25"`) +
    line("M-4.6 -1 Q-5.6 5 -5.8 10.6", lit, 1.8, ` opacity=".28"`) +
    line("M5.6 0 Q6.6 6 6 11", deep, 2, ` opacity=".16"`) +
    finger("M5.2 3.6 Q8.4 8.8 4.6 13.4", 4.2, skin, crease) +
    line("M6.4 5.6 Q7.6 8.8 5.8 11.6", lit, 1.4, ` opacity=".26"`)
  );
}

/**
 * A thumbs up: the fist seen from the knuckle side, the curled fingers in
 * rows across it, the thumb standing up along the forearm. Same frame as the
 * open hand: once the arm is raised, +y points up.
 */
function thumbHand(skin: string): string {
  const crease = skinShadow(skin, 0.38);
  const deep = skinShadow(skin, 0.55);
  const lit = handLight(skin);
  const fist = loop([[-5.4, -4], [-7.2, 3], [-8.2, 9.6], [-7.6, 15.2], [-3.8, 18.2], [1.6, 18.4], [5.8, 16.2], [7.2, 10], [6.6, 2.6], [5.4, -4]]);
  return (
    rim(fist, crease) +
    path(fist, skin) +
    // The curled fingers, one row each, turning into shadow toward the far side.
    line("M-7.6 5.4 Q-2.6 7.2 3.6 6.2 M-8 9.6 Q-3 11.4 4 10.4 M-7.4 13.8 Q-3 15.6 2.6 14.8", crease, 0.95, ` opacity=".5"`) +
    line("M-7.4 2.6 Q-8.4 9.6 -7.2 15.4", deep, 2.4, ` opacity=".16"`) +
    line("M-5 -1 Q-6.2 3.6 -6.6 7.6", lit, 1.7, ` opacity=".26"`) +
    // The thumb, short and thick, standing up from the top of the fist.
    finger("M2.2 11.8 Q4.8 18 3.8 25.4", 6.4, skin, crease) +
    line("M3.6 14 Q5.2 18.6 4.6 23.2", lit, 1.7, ` opacity=".28"`) +
    ell(4, 24, 1.7, 1.5, lit, ` opacity=".32"`)
  );
}

/**
 * Hands pressed together, fingers up: one hand seen edge on, palm toward
 * the other hand. The forearm comes in across the body, so the hand is
 * turned up from it at the wrist by `bend` degrees to point straight up;
 * mirrored, the two meet along the middle.
 */
function prayHand(skin: string, bend: number): string {
  const crease = skinShadow(skin, 0.38);
  const deep = skinShadow(skin, 0.55);
  const lit = handLight(skin);
  const blade = loop([[-4.4, -3], [-5.4, 4], [-5.2, 12], [-4.2, 19], [-2.4, 24.6], [0, 27.2], [2.2, 25.4], [3.8, 19.4], [4.8, 12], [5.2, 4], [4.4, -3]]);
  return (
    `<g transform="rotate(${f2(bend)})">` +
    rim(blade, crease) +
    path(blade, skin) +
    // The fingers lie one behind another: their edges, and the far side in shadow.
    line("M-2.6 13.4 Q-2.2 19.6 -0.8 24.6 M0.6 12.8 Q1.2 18.6 1.6 23.4", crease, 0.75, ` opacity=".4"`) +
    line("M-4.6 4 Q-4.8 12 -3.8 19", deep, 2, ` opacity=".16"`) +
    line("M4.2 3 Q4.6 11 3.4 18.6", lit, 1.6, ` opacity=".26"`) +
    // The thumb along the front.
    finger("M1.6 1.4 Q3.2 7.6 2.2 13.4", 4.2, skin, crease) +
    line("M2.4 3.4 Q3.4 7.6 2.8 11.4", lit, 1.4, ` opacity=".28"`) +
    `</g>`
  );
}

/**
 * A hand pushed into a pocket: the wrist goes in under the pocket's lip, in
 * the trousers' colour, the hand a bulge under the cloth, and the thumb
 * stays out, resting on the front of the pocket and pointing in.
 */
function pocketHand(skin: string, cloth: string): string {
  const crease = skinShadow(skin, 0.38);
  const lit = handLight(skin);
  const lip = "M-8 0.8 Q0 -1.8 8.4 1.2 L8.6 4.4 Q0 2.2 -8.2 4 Z";
  const bulge = loop([[-6.2, 3.4], [0, 2.2], [6.6, 3.8], [5.8, 10.6], [0.4, 13.4], [-5.2, 10.8]]);
  return (
    // The hand under the cloth: a soft rise, lit on top, shaded below.
    path(bulge, cloth) +
    path(bulge, "#ffffff", ` opacity=".1"`) +
    line("M-4.8 11 Q0.4 14.2 5.8 10.8", "#140b1f", 1.4, ` opacity=".14"`) +
    // The opening's shadow, then the lip over the wrist.
    line("M-7.8 1.6 Q0 -1.2 8.2 2", "#140b1f", 2.4, ` opacity=".35"`) +
    path(lip, cloth) +
    line("M-8.2 4 Q0 2.2 8.6 4.4", "#140b1f", 0.8, ` opacity=".25"`) +
    stitchPath("M-7.4 2.9 Q0 1 7.8 3.2", cloth) +
    // The thumb, out over the lip.
    finger("M3.6 -0.2 Q5.8 2.6 5.2 6", 4.2, skin, crease) +
    line("M4.4 0.8 Q5.6 2.8 5.3 4.8", lit, 1.3, ` opacity=".28"`)
  );
}

const stitchPath = (d: string, cloth: string) =>
  `<path d="${d}" fill="none" stroke="${mix(cloth, "#ffffff", 0.45)}" stroke-width="0.5" stroke-dasharray="1.2 1" opacity=".55"/>`;

export type HandPose = "relaxed" | "open" | "peace" | "fist" | "thumb" | "pray" | "pocket";

/**
 * The hand at the end of an arm, posed `pose`, placed and turned to follow
 * the forearm. `turn` is how far the pose turns the forearm, which a hand
 * that must point a set way (pressed together, fingers up) undoes.
 */
export function handSvg(arm: Arm, skin: string, pose: HandPose, turn = 0, cloth = "#4A6FA5"): string {
  const hang = hangAngle(arm.elbow, arm.wrist);
  const ang = f2(hang);
  const flip = arm.o === 1 ? " scale(-1 1)" : "";
  const k = f2(1.18 * Math.max(0.92, Math.min(1.14, (arm.fore(1)[0] + arm.fore(1)[1]) / 12.5)));
  // Drawn inside the torso's fit, so first undo it: a hand keeps its own shape.
  return `<g transform="translate(${f2(arm.wrist[0])} ${f2(arm.wrist[1])}) scale(${f2(1 / FIT.sx)} ${f2(1 / FIT.torso)}) rotate(${ang}) scale(${k})${flip}">${
    pose === "open" ? openHand(skin) : pose === "peace" ? peaceHand(skin) : pose === "fist" ? fistHand(skin)
      : pose === "thumb" ? thumbHand(skin) : pose === "pray" ? prayHand(skin, arm.o * (turn + hang) - 180)
      : pose === "pocket" ? pocketHand(skin, cloth) : relaxedHand(skin, arm.o)
  }</g>`;
}

/** The skin torso under the clothes, neck base to hips. */
export function torsoPath(g: Geo): string {
  const right: P[] = [];
  for (const y of [146, 154, 161, 168, 177, 194, 206, 226, 256, 284, 300]) right.push([100 + g.torso(y), y]);
  const left = right.map(([x, y]): P => [200 - x, y]).reverse();
  return `M${pt(left[0])}${through(left)} L${pt(right[0])}${through(right)} Z`;
}

/**
 * Shadow on the ground under the feet: a wide soft pool the body casts, as
 * in a Snapchat scene, then darker where the soles stand.
 */
export function groundShadow(uid: string): string {
  return (
    soft(`${uid}gs`, 100, GROUND + 2, 78, 14, ` opacity=".75"`) +
    soft(`${uid}gs`, 100, GROUND - 1, 58, 8) +
    soft(`${uid}gs`, 100, GROUND - 0.5, 38, 4.5)
  );
}

export const groundDefs = (uid: string) =>
  radial(`${uid}gs`, 0, 0, 1, [[0, "#0b0614", 0.36], [0.55, "#0b0614", 0.16], [1, "#0b0614", 0]]);

