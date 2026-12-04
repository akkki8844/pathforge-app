/**
 * Clothes for the full figure: tops, bottoms and bags, cut to the body in
 * body.ts so every garment fits every build. Shoes are in shoes.ts.
 *
 * A garment is built from the body's own outline pushed out by an ease (how
 * loosely it hangs), then given its seams, folds and trims. Colour arrives as
 * one base and every shadow, seam and highlight is derived from it, the way
 * the rest of the avatar works, so each piece works in every colour.
 *
 * Each top returns its parts by where they are drawn:
 *   behind  behind the neck (the back of a collar, a hood lying down)
 *   under   an inner layer (the shirt under a blazer), before any waistband
 *   body    the garment's torso and everything on it
 *   upper   per arm, over the upper arm
 *   fore    per arm, over the forearm
 * so the live avatar can move the arms without redrawing the torso.
 */

import { luminance, mix, shade } from "./color";
import { type Arm, type Geo, type Leg, FIT, armpitAt, onLimb, shaded, shoulderTip, torsoY, tube, upperArmShape, Y } from "./body";
import { type P, cubic, curve, dot, ell, f2, lerp, line, loop, path, pt, quad, taper, through } from "./svg";

export const CHALK = "#F4F2EE";
const GOLD = "#E8B73A";
const SHADOW = "#140b1f";

/** A seam colour that stays visible on both very dark and very light cloth. */
const seam = (c: string) => (luminance(c) < 0.22 ? shade(c, 0.24) : shade(c, -0.24));
/** Ink for print on a garment: dark on light cloth, light on dark. */
const printOn = (c: string) => (luminance(c) > 0.62 ? "#23262F" : CHALK);
const mirror = (pts: P[]): P[] => pts.map(([x, y]): P => [200 - x, y]);

/* ------------------------------------------------------------------ folds */

/**
 * A crease: a tapered shadow with a thin lit edge beside it, which is how a
 * fold in cloth reads at a glance. `pts` run along the fold.
 */
export function crease(pts: P[], w: number, dark: string, lit: string, a = 0.32): string {
  const c = pts.length === 3 ? quad(pts[0], pts[1], pts[2]) : cubic(pts[0], pts[1], pts[2], pts[3]);
  const body = taper(c, (t) => w * Math.sin(Math.PI * (0.06 + 0.88 * t)), 14);
  const off = pts.map(([x, y]): P => [x - w * 0.55, y - w * 0.55]);
  const c2 = off.length === 3 ? quad(off[0], off[1], off[2]) : cubic(off[0], off[1], off[2], off[3]);
  const edge = taper(c2, (t) => w * 0.42 * Math.sin(Math.PI * (0.1 + 0.8 * t)), 12);
  return path(body, dark, ` opacity="${f2(a)}"`) + path(edge, lit, ` opacity="${f2(a * 0.55)}"`);
}

interface Ink {
  C: string;
  /** Seams and trims. */
  E: string;
  /** Fold shadow and light. */
  D: string;
  Lt: string;
}

const inkOf = (C: string): Ink => ({ C, E: seam(C), D: mix(C, SHADOW, 0.62), Lt: mix(C, "#ffffff", 0.55) });

/** A straight band of colour with square ends. */
const bar = (d: string, c: string, w: number) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;

const stitchLine = (d: string, c: string, w = 0.7, a = 0.6) => line(d, c, w, ` opacity="${a}" stroke-dasharray="1.4 1.2"`);

/** A soft elliptical shadow using the shared spot gradient. */
const ao = (uid: string, cx: number, cy: number, rx: number, ry: number, a: number) =>
  `<g transform="matrix(${f2(rx)} 0 0 ${f2(ry)} ${f2(cx)} ${f2(cy)})"><circle cx="0" cy="0" r="1" fill="url(#${uid}ao)" opacity="${f2(a)}"/></g>`;

/** A soft spot of light, for the gloss on shiny cloth. */
const gloss = (uid: string, cx: number, cy: number, rx: number, ry: number, a: number) =>
  `<g transform="matrix(${f2(rx)} 0 0 ${f2(ry)} ${f2(cx)} ${f2(cy)})"><circle cx="0" cy="0" r="1" fill="url(#${uid}gl)" opacity="${f2(a)}"/></g>`;

/* --------------------------------------------------------------- bodices */

export interface TopParts {
  behind: string;
  under: string;
  body: string;
  upper: [string, string];
  fore: [string, string];
  /** Where the hem falls. */
  hem: number;
  /** Tucked in: the waistband and belt go over `under`. */
  tucked?: boolean;
  /** Open at the front over another layer: neckwear sits on the inner layer. */
  open?: boolean;
  /** Overalls: the trousers are part of the outfit, in its colour. */
  overalls?: boolean;
  /** No sleeves: the arms show skin from the shoulder. */
  sleeveless?: boolean;
  /** The colour over the hips, where the pockets are, if not the top's own. */
  hipColor?: string;
}

/** One side of a bodice, neck to hem, as points on the viewer's right. */
function side(g: Geo, e: number, hem: number, opt: { blouse?: number; flare?: number } = {}): P[] {
  // Over the shoulders the cloth rides a little higher than the skin.
  const pts: P[] = [
    [100 + 18 + e * 0.35, 150 - e * 0.3],
    [100 + g.torso(156) + e * 0.6, 156 - e * 0.5],
    [100 + g.torso(163) + e * 0.7, 163 - e * 0.55],
    // A touch inside the sleeve's own shoulder point, so the bodice never
    // shows past the sleeve there (stripes would).
    shoulderTip(g, 1, e - 1.6),
    armpitAt(g, 1, e - 1),
  ];
  for (const y of [222, 240, 260, Y.waist, 300, Y.hip, 340, 362, 386, 412, 440]) {
    if (y >= hem - 4) break;
    // Loose tops balloon above a band at the hem; others flare a little.
    const k = Math.max(0, (y - 260) / Math.max(1, hem - 260));
    const extra = (opt.blouse ?? 0) * Math.sin(Math.PI * Math.min(1, k * 1.05)) + (opt.flare ?? 0) * k * k;
    pts.push([100 + g.torso(Math.min(y, 340)) + e + extra, y]);
  }
  pts.push([100 + g.torso(Math.min(hem, 340)) + e + (opt.flare ?? 0), hem]);
  return pts;
}

type Neck = (l: P, r: P) => string;

/**
 * The outline of a top's torso: up the left side, across the shoulders and
 * neckline, down the right side, and back along the hem, which bows down a
 * little at the centre.
 */
function bodice(g: Geo, e: number, hem: number, neck: Neck, opt: { blouse?: number; flare?: number; hemDip?: number } = {}): string {
  const right = side(g, e, hem, opt);
  const leftUp = mirror(right).reverse();
  const dip = opt.hemDip ?? 1.6;
  return `M${pt(leftUp[0])}${through(leftUp)}${neck(leftUp[leftUp.length - 1], right[0])}${through(right)} Q${pt([100, hem + dip * 2])} ${pt(leftUp[0])} Z`;
}

/**
 * One front panel of an open garment, for side `o`: down the front edge
 * (`front`, given for the viewer's right, from the neck to the hem), along
 * the hem, up the side seam and over the shoulder back to the neck.
 */
function panel(g: Geo, e: number, hem: number, o: -1 | 1, front: P[], opt: { flare?: number; hemDip?: number } = {}): string {
  const r = side(g, e, hem, opt);
  const f = o === 1 ? front : mirror(front);
  const s = (o === 1 ? r : mirror(r)).slice().reverse();
  const hemEnd = f[f.length - 1];
  const sideHem = s[0];
  const mid: P = [(hemEnd[0] + sideHem[0]) / 2, hem + (opt.hemDip ?? 1.2)];
  return `M${pt(f[0])}${through(f)} Q${pt(mid)} ${pt(sideHem)}${through(s)} Q${pt([(s[s.length - 1][0] + f[0][0]) / 2, f[0][1] - 0.5])} ${pt(f[0])} Z`;
}

/** Necklines, each from the left neck point to the right one. */
const NECKS: Record<string, Neck> = {
  crew: (l, r) => ` C${pt([l[0] + 3, l[1] + 12])} ${pt([92, 161])} 100 161 C${pt([108, 161])} ${pt([r[0] - 3, r[1] + 12])} ${pt(r)}`,
  high: (l, r) => ` C${pt([l[0] + 2, l[1] + 9])} ${pt([92, 156.5])} 100 156.5 C${pt([108, 156.5])} ${pt([r[0] - 2, r[1] + 9])} ${pt(r)}`,
  vee: (l, r) => ` L100 182 L${pt(r)}`,
  deepVee: (l, r) => ` L100 196 L${pt(r)}`,
  scoop: (l, r) => ` C${pt([l[0] + 1, l[1] + 18])} ${pt([90, 171])} 100 171 C${pt([110, 171])} ${pt([r[0] - 1, r[1] + 18])} ${pt(r)}`,
  tank: (l, r) => ` C${pt([l[0] + 4, l[1] + 22])} ${pt([90, 178])} 100 178 C${pt([110, 178])} ${pt([r[0] - 4, r[1] + 22])} ${pt(r)}`,
  placket: (l, r) => ` C${pt([l[0] + 4, l[1] + 9])} ${pt([94, 160])} 100 160 C${pt([106, 160])} ${pt([r[0] - 4, r[1] + 9])} ${pt(r)}`,
};

/** The crew neck's ribbed band, along the neckline. */
const crewBand = (ink: Ink, w = 3.8, color?: string) => {
  const c = color ?? mix(ink.C, ink.E, 0.65);
  return (
    line("M81.2 149 C84.5 159.4 92 161 100 161 C108 161 115.5 159.4 118.8 149", c, w) +
    line("M81.8 147.6 C85 157.8 92 159.4 100 159.4 C108 159.4 115 157.8 118.2 147.6", mix(c, "#ffffff", 0.25), 0.8, ` opacity=".5"`) +
    line("M81.4 150.6 C84.8 161 92 162.8 100 162.8 C108 162.8 115.2 161 118.6 150.6", SHADOW, 0.7, ` opacity=".14"`)
  );
};

/** The inside of the back of the collar, seen around the neck. */
const backCollar = (ink: Ink, top = 147) =>
  path(`M79 152 C81 ${top + 2} 90 ${top - 2} 100 ${top - 2} C110 ${top - 2} 119 ${top + 2} 121 152 Z`, mix(ink.C, SHADOW, 0.38));

/** Soft shadow the arms throw on the sides of the top, and the head on the chest. */
function bodyShadows(g: Geo, uid: string, clip: string, hem: number, chin = true): string {
  const span = Math.min(hem, 340);
  const mid = (Y.armpit + span) / 2;
  // Where the arms hang beside the body, the sides of the body fall into
  // their shadow: a soft band down each side, just inside the edge.
  const side = (o: number) => 100 + o * (g.torso(mid) - 2.5);
  return (
    `<g clip-path="url(#${clip})">` +
    ao(uid, side(-1), mid, 7, (span - Y.armpit) / 2 + 8, 0.5) +
    ao(uid, side(1), mid, 7.5, (span - Y.armpit) / 2 + 8, 0.62) +
    (chin ? ao(uid, 100, 164, 26, 9, 0.5) : "") +
    `</g>`
  );
}

/* ---------------------------------------------------------------- sleeves */

interface SleeveOpt {
  len: "none" | "short" | "elbow" | "long" | "bell";
  grow: number;
  /** What finishes a long sleeve at the wrist. */
  cuff?: "rib" | "plain" | "shirt" | "none";
  /** Cloth gathered above the cuff. */
  bunch?: boolean;
  /** Colour of the sleeves, if not the body's. */
  color?: string;
  /** Where a short sleeve ends along the upper arm. */
  shortTo?: number;
  flare?: number;
  /** Bands of another colour round the sleeve (a striped tee, a rugby shirt). */
  stripes?: { color: string; step: number; width: number };
  /** A second colour peeking from the cuff: a shirt under a jacket. */
  under?: string;
}

/** Bands round a limb segment, as lines square to it. */
function bands(a: P, b: P, o: number, prof: (t: number) => [number, number], from: number, to: number, step: number, width: number, color: string, grow: number): string {
  let s = "";
  for (let t = from; t < to; t += step) {
    const [wo, wi] = prof(t);
    s += bar(`M${pt(onLimb(a, b, o, t, wo + grow + 3))} L${pt(onLimb(a, b, o, t, -(wi + grow + 3)))}`, color, width);
  }
  return s;
}

/** Sleeves for one arm: what goes over the upper arm, and over the forearm. */
function sleeve(geo: Geo, arm: Arm, ink: Ink, shadeId: string, o: SleeveOpt, uid: string, i: number): [string, string] {
  if (o.len === "none") return ["", ""];
  const C = o.color ?? ink.C;
  const sk = o.color ? inkOf(o.color) : ink;
  const { shoulder: s, elbow: e, wrist: w } = arm;
  const g = o.grow;
  const striped = (d: string, a: P, b: P, prof: (t: number) => [number, number], from: number, to: number, key: string) => {
    if (!o.stripes) return "";
    const id = `${uid}sv${key}${i}`;
    return `<clipPath id="${id}"><path d="${d}"/></clipPath><g clip-path="url(#${id})">${bands(a, b, arm.o, prof, from, to, o.stripes.step, o.stripes.width, o.stripes.color, g)}</g>`;
  };
  if (o.len === "short") {
    const to = o.shortTo ?? 0.44;
    const fl = o.flare ?? 1.4;
    const d = upperArmShape(geo, arm, { grow: g, to, flare: fl });
    const hemA = onLimb(s, e, arm.o, to, arm.upper(to)[0] + g + fl);
    const hemB = onLimb(s, e, arm.o, to, -(arm.upper(to)[1] + g + fl));
    // The hem: a turned-up band, and the inside of the sleeve showing where it
    // lifts off the arm.
    const band = line(`M${pt(hemA)} Q${pt(onLimb(s, e, arm.o, to + 0.012, 0))} ${pt(hemB)}`, sk.E, 1.1, ` opacity=".75"`);
    const hemLine = stitchLine(`M${pt(onLimb(s, e, arm.o, to - 0.06, arm.upper(to)[0] + g + 0.6))} Q${pt(onLimb(s, e, arm.o, to - 0.05, 0))} ${pt(onLimb(s, e, arm.o, to - 0.06, -(arm.upper(to)[1] + g + 0.6)))}`, sk.E, 0.8, 0.4);
    const pit = crease([onLimb(s, e, arm.o, 0.26, -(arm.upper(0.26)[1] + g - 2)), onLimb(s, e, arm.o, 0.31, -3.5), onLimb(s, e, arm.o, to - 0.06, -1.5)], 1.6, sk.D, sk.Lt, 0.16);
    return [shaded(d, C, shadeId) + striped(d, s, e, arm.upper, 0.1, to, "u") + pit + hemLine + band, ""];
  }
  const upperD = upperArmShape(geo, arm, { grow: g });
  const upper = shaded(upperD, C, shadeId) + striped(upperD, s, e, arm.upper, 0.12, 1.05, "u");
  const elbowFold = crease([onLimb(s, e, arm.o, 0.8, -(arm.upper(0.8)[1] + g - 1.2)), onLimb(s, e, arm.o, 0.9, -2.5), onLimb(s, e, arm.o, 0.97, 1.5)], 2.2, sk.D, sk.Lt, 0.3);
  const pit = crease([onLimb(s, e, arm.o, 0.24, -(arm.upper(0.24)[1] + g - 2)), onLimb(s, e, arm.o, 0.34, -3.5), onLimb(s, e, arm.o, 0.46, -1)], 1.7, sk.D, sk.Lt, 0.16);
  if (o.len === "elbow") {
    // Rolled to just below the elbow.
    const fore = tube(e, w, arm.o, arm.fore, 0, 0.3, { grow: g + 0.6, capStart: true });
    const roll = tube(e, w, arm.o, arm.fore, 0.13, 0.31, { grow: g + 1.7 });
    const rollLine = line(`M${pt(onLimb(e, w, arm.o, 0.22, arm.fore(0.22)[0] + g + 1.5))} L${pt(onLimb(e, w, arm.o, 0.22, -(arm.fore(0.22)[1] + g + 1.5)))}`, sk.E, 0.9, ` opacity=".5"`);
    const rollShade = line(`M${pt(onLimb(e, w, arm.o, 0.31, arm.fore(0.31)[0] + g + 1.5))} L${pt(onLimb(e, w, arm.o, 0.31, -(arm.fore(0.31)[1] + g + 1.5)))}`, sk.D, 1.2, ` opacity=".3"`);
    return [upper + elbowFold + pit, shaded(fore, C, shadeId) + shaded(roll, shade(C, 0.07), shadeId) + rollLine + rollShade];
  }
  if (o.len === "bell") {
    // A gown's sleeve: wide open at the wrist, the dark inside showing.
    const bell = (t: number): [number, number] => {
      const [a, b] = arm.fore(t);
      const k = 1 + 9 * t * t;
      return [a + k, b + k * 0.8];
    };
    const d = tube(e, w, arm.o, bell, 0, 0.92, { grow: g, capStart: true });
    const lip = onLimb(e, w, arm.o, 0.92, 0);
    const [bo, bi] = bell(0.92);
    const inside = `M${pt(onLimb(e, w, arm.o, 0.92, bo + g))} Q${pt([lip[0], lip[1] + 4])} ${pt(onLimb(e, w, arm.o, 0.92, -(bi + g)))} Q${pt([lip[0], lip[1] - 2.4])} ${pt(onLimb(e, w, arm.o, 0.92, bo + g))} Z`;
    let pleats = "";
    for (const k of [-0.5, 0, 0.5]) pleats += crease([onLimb(e, w, arm.o, 0.3, k * 6), onLimb(e, w, arm.o, 0.6, k * 9), onLimb(e, w, arm.o, 0.88, k * 13)], 1.6, sk.D, sk.Lt, 0.26);
    return [upper + elbowFold + pit, shaded(d, C, shadeId) + pleats + path(inside, mix(C, SHADOW, 0.55))];
  }
  // Long.
  const cuffFrom = o.cuff === "rib" ? 0.84 : 0.88;
  const bunchGrow = (t: number): [number, number] => {
    const [a, b] = arm.fore(t);
    // Cloth gathers above a cuff: wider just before it.
    const k = o.bunch ? 1.6 * Math.exp(-(((t - 0.74) / 0.16) ** 2)) : 0;
    return [a + k, b + k];
  };
  const foreD = tube(e, w, arm.o, bunchGrow, 0, cuffFrom + 0.01, { grow: g, capStart: true });
  let fore = shaded(foreD, C, shadeId) + striped(foreD, e, w, arm.fore, 0.08, cuffFrom, "f");
  // Folds: the crook of the elbow, and gathers above the cuff.
  fore += crease([onLimb(e, w, arm.o, 0.02, -(arm.fore(0)[1] + g - 1.5)), onLimb(e, w, arm.o, 0.09, -2), onLimb(e, w, arm.o, 0.16, 2.5)], 2.3, sk.D, sk.Lt, 0.34);
  if (o.bunch) {
    for (const [t, k] of [[0.62, 0.8], [0.7, 1], [0.78, 0.9]] as const) {
      fore += crease([onLimb(e, w, arm.o, t, arm.fore(t)[0] + g), onLimb(e, w, arm.o, t + 0.035, 0), onLimb(e, w, arm.o, t - 0.01, -(arm.fore(t)[1] + g - 1))], 1.7 * k, sk.D, sk.Lt, 0.3);
    }
  } else {
    fore += crease([onLimb(e, w, arm.o, 0.5, arm.fore(0.5)[0] + g - 0.5), onLimb(e, w, arm.o, 0.56, 0), onLimb(e, w, arm.o, 0.6, -3)], 1.6, sk.D, sk.Lt, 0.24);
  }
  if (o.under) {
    // A shirt cuff showing past the jacket's.
    fore += shaded(tube(e, w, arm.o, arm.fore, 0.9, 1.02, { grow: 0.9 }), o.under, shadeId);
  }
  if (o.cuff === "rib") {
    const cuff = tube(e, w, arm.o, arm.fore, cuffFrom, 1.01, { grow: g - 0.6 });
    let v = "";
    for (let k = -2; k <= 2; k++) v += `M${pt(onLimb(e, w, arm.o, cuffFrom + 0.01, k * 2.3))} L${pt(onLimb(e, w, arm.o, 1, k * 2.1))} `;
    fore += shaded(cuff, C, shadeId) + line(v, sk.E, 0.7, ` opacity=".5"`) +
      line(`M${pt(onLimb(e, w, arm.o, cuffFrom + 0.005, arm.fore(cuffFrom)[0] + g - 0.4))} L${pt(onLimb(e, w, arm.o, cuffFrom + 0.005, -(arm.fore(cuffFrom)[1] + g - 0.4)))}`, sk.D, 1, ` opacity=".35"`);
  } else if (o.cuff === "shirt" || o.cuff === "plain") {
    const end = o.under ? 0.92 : 1;
    const cuff = tube(e, w, arm.o, arm.fore, cuffFrom, end, { grow: g + 0.3 });
    fore += shaded(cuff, o.cuff === "shirt" ? C : shade(C, -0.04), shadeId) +
      line(`M${pt(onLimb(e, w, arm.o, cuffFrom, arm.fore(cuffFrom)[0] + g + 0.2))} L${pt(onLimb(e, w, arm.o, cuffFrom, -(arm.fore(cuffFrom)[1] + g + 0.2)))}`, sk.E, 0.9, ` opacity=".6"`);
    if (o.cuff === "shirt") fore += dot(...onLimb(e, w, arm.o, cuffFrom + 0.06, (arm.fore(0.93)[0] + g) * 0.5), 0.9, mix(C, "#ffffff", 0.6));
    else if (o.under === undefined) fore += dot(...onLimb(e, w, arm.o, cuffFrom + 0.05, (arm.fore(0.93)[0] + g) * 0.55), 0.85, sk.E);
  }
  return [upper + elbowFold + pit, fore];
}

/* -------------------------------------------------------------------- tops */

export interface TopCtx {
  g: Geo;
  C: string;
  skin: string;
  uid: string;
  /** Gradient ids for the cloth on each part. */
  sh: { torso: string; armL: string; armR: string };
  /** Which arms the pose moves from hanging at the side. */
  posed?: [boolean, boolean];
}

function arms(ctx: TopCtx, ink: Ink, o: SleeveOpt): { upper: [string, string]; fore: [string, string] } {
  const l = sleeve(ctx.g, ctx.g.arms[0], ink, ctx.sh.armL, o, ctx.uid, 0);
  const r = sleeve(ctx.g, ctx.g.arms[1], ink, ctx.sh.armR, o, ctx.uid, 1);
  return { upper: [l[0], r[0]], fore: [l[1], r[1]] };
}

/** A clip for a shape, registered with the markup that uses it. */
const clipOf = (id: string, d: string) => `<clipPath id="${id}"><path d="${d}"/></clipPath>`;

/** Drapes from the armpits toward the middle of the chest. */
function chestDrape(ink: Ink, g: Geo, e: number, a = 0.24): string {
  const x = g.b.ch + e - 3;
  return (
    crease([[100 - x, 216], [100 - x + 10, 226], [100 - x + 20, 240]], 2.6, ink.D, ink.Lt, a) +
    crease([[100 + x, 216], [100 + x - 10, 227], [100 + x - 19, 242]], 2.6, ink.D, ink.Lt, a * 1.15)
  );
}

/** A soft ripple of cloth just above a loose hem, at the sides. */
function hemRipples(ink: Ink, g: Geo, e: number, hem: number, a = 0.22): string {
  const x = g.torso(Math.min(hem, 340) - 10) + e;
  return (
    crease([[100 - x + 4, hem - 16], [100 - x + 9, hem - 9], [100 - x + 10, hem - 1]], 2.2, ink.D, ink.Lt, a) +
    crease([[100 + x - 4, hem - 18], [100 + x - 9, hem - 10], [100 + x - 10, hem - 1]], 2.2, ink.D, ink.Lt, a * 1.1) +
    crease([[100 - 12, hem - 12], [100 - 9, hem - 6], [100 - 9, hem]], 1.6, ink.D, ink.Lt, a * 0.7)
  );
}

/** A ribbed band at the hem, between `top` and `bottom`. */
function hemBand(g: Geo, ink: Ink, e: number, top: number, bottom: number, shadeId: string, stripes?: string): string {
  const xr = (y: number) => 100 + g.torso(Math.min(y, 340)) + e - 1.2;
  const d = `M${f2(200 - xr(top))} ${top} L${f2(xr(top))} ${top} L${f2(xr(bottom))} ${bottom} Q100 ${bottom + 2.5} ${f2(200 - xr(bottom))} ${bottom} Z`;
  let ribs = "";
  for (let x = 200 - xr(top) + 3; x < xr(top) - 2; x += 3.2) ribs += `M${f2(x)} ${top + 1.2} L${f2(x)} ${bottom - 0.6} `;
  const st = stripes
    ? bar(`M${f2(200 - xr(top))} ${top + 3} L${f2(xr(top))} ${top + 3} M${f2(200 - xr(top))} ${top + 6.4} L${f2(xr(top))} ${top + 6.4}`, stripes, 1.6)
    : "";
  return shaded(d, ink.C, shadeId) + st + line(ribs, ink.E, 0.6, ` opacity=".35"`) + line(`M${f2(200 - xr(top))} ${top} L${f2(xr(top))} ${top}`, ink.D, 1.1, ` opacity=".35"`);
}

/** A hood lying down: a thick roll of cloth round the back of the neck. */
function hoodBehind(ink: Ink): string {
  const inside = mix(ink.C, SHADOW, 0.42);
  return (
    path("M70 160 C68 146 78 134 100 133 C122 134 132 146 130 160 C124 156 114 154 100 154 C86 154 76 156 70 160 Z", ink.C) +
    path("M76 158 C76 147 85 140 100 140 C115 140 124 147 124 158 C118 155 110 153.5 100 153.5 C90 153.5 82 155 76 158 Z", inside) +
    line("M72 157 C72 146 82 137 100 136", ink.Lt, 1.4, ` opacity=".35"`)
  );
}

/** The front edges of the hood, crossing on the chest, and its drawstrings. */
function hoodFront(ink: Ink, drawstring: string, strings = true): string {
  const lip = (o: number) =>
    path(`M${100 - o * 30} 154 C${100 - o * 26} 166 ${100 - o * 12} 172 ${100 + o * 2} 174 C${100 - o * 10} 168 ${100 - o * 20} 161 ${100 - o * 22} 152 Z`, ink.C);
  return (
    path("M70 158 C76 170 88 176 100 178 C112 176 124 170 130 158 C122 162 112 165 100 165 C88 165 78 162 70 158 Z", mix(ink.C, SHADOW, 0.12)) +
    lip(1) + lip(-1) +
    line("M70.5 154 C75 166 88 173 102 174.5", ink.E, 0.9, ` opacity=".6"`) +
    line("M129.5 154 C125 166 112 173 98 174.5", ink.E, 0.9, ` opacity=".6"`) +
    (strings
      ? dot(93.6, 170, 1.5, mix(ink.C, SHADOW, 0.5)) + dot(106.4, 170, 1.5, mix(ink.C, SHADOW, 0.5)) +
        line("M93.6 170 Q92.6 186 93.6 204", drawstring, 2) + line("M106.4 170 Q107.8 188 106.6 208", drawstring, 2) +
        `<rect x="92.3" y="203" width="2.6" height="6.4" rx="1.1" fill="${shade(drawstring, -0.25)}"/>` +
        `<rect x="105.3" y="207" width="2.6" height="6.4" rx="1.1" fill="${shade(drawstring, -0.25)}"/>`
      : "")
  );
}

/** A kangaroo pocket, its openings slanting to the sides. */
function kangaroo(ink: Ink, top = 266, bottom = 312, split = false): string {
  const d = `M74 ${top} L126 ${top} L136 ${bottom} L64 ${bottom} Z`;
  const sh = mix(ink.C, SHADOW, 0.5);
  return (
    path(d, mix(ink.C, "#ffffff", 0.03)) +
    path(`M74 ${top} L64 ${bottom} L68 ${bottom} L77.4 ${top + 2} Z`, sh, ` opacity=".55"`) +
    path(`M126 ${top} L136 ${bottom} L132 ${bottom} L122.6 ${top + 2} Z`, sh, ` opacity=".6"`) +
    line(`M74 ${top} L126 ${top}`, ink.E, 1, ` opacity=".7"`) +
    stitchLine(`M76 ${top + 2.2} L124 ${top + 2.2}`, ink.E, 0.6, 0.5) +
    line(`M74 ${top} L64 ${bottom} M126 ${top} L136 ${bottom}`, ink.E, 1.1, ` opacity=".8"`) +
    (split ? "" : stitchLine(`M66 ${bottom - 0.5} L134 ${bottom - 0.5}`, ink.E, 0.7, 0.35))
  );
}

/** Block capitals on a 4 x 6 grid, for collegiate lettering. */
const GLYPHS: Record<string, string> = {
  P: "M0 0 H3 Q4 0 4 1 V2.6 Q4 3.6 3 3.6 H1.4 V6 H0 Z M1.4 1.2 V2.4 H2.6 V1.2 Z",
  A: "M0 6 L1.4 0 H2.6 L4 6 H2.7 L2.4 4.6 H1.6 L1.3 6 Z M1.85 3.4 H2.15 L2 2.4 Z",
  T: "M0 0 H4 V1.3 H2.7 V6 H1.3 V1.3 H0 Z",
  H: "M0 0 H1.4 V2.3 H2.6 V0 H4 V6 H2.6 V3.6 H1.4 V6 H0 Z",
  F: "M0 0 H4 V1.3 H1.4 V2.4 H3.4 V3.6 H1.4 V6 H0 Z",
  O: "M1 0 H3 Q4 0 4 1 V5 Q4 6 3 6 H1 Q0 6 0 5 V1 Q0 0 1 0 Z M1.4 1.3 V4.7 H2.6 V1.3 Z",
  R: "M0 0 H3 Q4 0 4 1 V2.4 Q4 3.2 3.2 3.5 L4 6 H2.6 L1.9 3.7 H1.4 V6 H0 Z M1.4 1.2 V2.5 H2.6 V1.2 Z",
  G: "M1 0 H4 V1.3 H1.4 V4.7 H2.6 V3.8 H2 V2.7 H4 V6 H1 Q0 6 0 5 V1 Q0 0 1 0 Z",
  E: "M0 0 H4 V1.3 H1.4 V2.4 H3.4 V3.6 H1.4 V4.7 H4 V6 H0 Z",
};

/** A word set on an arch across the chest, each letter turned to the curve. */
function archWord(word: string, cx: number, cy: number, R: number, size: number, fill: string, outline: string): string {
  const step = size * 0.86;
  const span = step * (word.length - 1);
  let out = "";
  let under = "";
  word.split("").forEach((ch, i) => {
    const glyph = GLYPHS[ch];
    if (!glyph) return;
    const s = (i * step - span / 2) / R;
    const x = cx + R * Math.sin(s);
    const y = cy - R * Math.cos(s) + R;
    const k = size / 6;
    const tf = `translate(${f2(x)} ${f2(y)}) rotate(${f2((s * 180) / Math.PI)}) scale(${f2(k)}) translate(-2 -3)`;
    under += `<path d="${glyph}" fill="${outline}" stroke="${outline}" stroke-width="1.6" stroke-linejoin="round" transform="${tf}"/>`;
    out += `<path d="${glyph}" fill="${fill}" fill-rule="evenodd" transform="${tf}"/>`;
  });
  return under + out;
}

/** One big chenille letter on a patch, for a varsity jacket. */
function letterPatch(ch: string, cx: number, cy: number, size: number, fill: string, trim: string): string {
  const glyph = GLYPHS[ch];
  const k = size / 6;
  const tf = `translate(${f2(cx)} ${f2(cy)}) scale(${f2(k)}) translate(-2 -3)`;
  return (
    `<path d="${glyph}" fill="${trim}" stroke="${trim}" stroke-width="1.2" stroke-linejoin="round" transform="${tf}"/>` +
    `<path d="${glyph}" fill="${fill}" fill-rule="evenodd" transform="${tf}"/>`
  );
}

/** A shield crest: a chevron and an open book. */
function crest(cx: number, cy: number, s: number, field: string, trim: string): string {
  const k = s / 10;
  const P = (x: number, y: number) => `${f2(cx + x * k)} ${f2(cy + y * k)}`;
  return (
    path(`M${P(-8, -9)} L${P(8, -9)} L${P(8, 1)} Q${P(8, 8)} ${P(0, 11)} Q${P(-8, 8)} ${P(-8, 1)} Z`, trim) +
    path(`M${P(-6.6, -7.6)} L${P(6.6, -7.6)} L${P(6.6, 0.8)} Q${P(6.6, 6.8)} ${P(0, 9.4)} Q${P(-6.6, 6.8)} ${P(-6.6, 0.8)} Z`, field) +
    path(`M${P(-6.6, -1.4)} L${P(0, -5)} L${P(6.6, -1.4)} L${P(6.6, 1.2)} L${P(0, -2.4)} L${P(-6.6, 1.2)} Z`, trim) +
    path(`M${P(-4.4, 2.6)} Q${P(-2, 1.8)} ${P(0, 3.2)} Q${P(2, 1.8)} ${P(4.4, 2.6)} L${P(4.4, 6.6)} Q${P(2, 5.8)} ${P(0, 7.2)} Q${P(-2, 5.8)} ${P(-4.4, 6.6)} Z`, trim)
  );
}

/* ------------------------------------------------------- shirts and ties */

/** A shirt collar, points spread over the neckline, its stand round the back of the neck. */
function shirtCollar(C: string, open = false): string {
  const ink = inkOf(C);
  const leaf = (o: number) => {
    const X = (x: number) => f2(100 + o * (x - 100));
    return open
      ? path(`M${X(82.6)} 146 C${X(86)} 154 ${X(92)} 162 ${X(96.4)} 170 L${X(88.6)} 178 C${X(84)} 170 ${X(80)} 160 ${X(78.6)} 151 Z`, C) +
          line(`M${X(96.4)} 170 L${X(88.6)} 178`, ink.D, 0.9, ` opacity=".35"`)
      : path(`M${X(83)} 145 C${X(88)} 151.4 ${X(94)} 156.4 ${X(99.6)} 159.6 L${X(91.4)} 171 C${X(86.4)} 166 ${X(81.4)} 159.4 ${X(79.2)} 152 Z`, C) +
          line(`M${X(99.6)} 159.6 L${X(91.4)} 171`, ink.D, 0.9, ` opacity=".35"`) +
          stitchLine(`M${X(81.2)} 152.4 C${X(83)} 158.6 ${X(87)} 164.4 ${X(91)} 168.4`, ink.E, 0.5, 0.45);
  };
  return leaf(-1) + leaf(1);
}

/** The back of a shirt collar, standing up round the neck: drawn behind it. */
function collarStand(C: string): string {
  return (
    path("M79 155 C78.4 146 85 139.6 100 139 C115 139.6 121.6 146 121 155 L117.8 152 C114 146.6 108 144.8 100 144.8 C92 144.8 86 146.6 82.2 152 Z", C) +
    path("M82.2 152 C86 146.6 92 144.8 100 144.8 C108 144.8 114 146.6 117.8 152 C112 149.6 106 148.8 100 148.8 C94 148.8 88 149.6 82.2 152 Z", mix(C, SHADOW, 0.3))
  );
}

/** A button placket down the centre front, from `top` to `bottom`. */
function placket(ink: Ink, top: number, bottom: number, buttons: number[], buttonColor?: string): string {
  const bc = buttonColor ?? mix(ink.C, "#ffffff", 0.55);
  return (
    line(`M97.4 ${top} L97.4 ${bottom} M102.6 ${top} L102.6 ${bottom}`, ink.E, 0.7, ` opacity=".55"`) +
    buttons.map((y) => dot(100, y, 1.35, bc) + dot(99.6, y - 0.4, 0.45, "#ffffff", ` opacity=".7"`)).join("")
  );
}

/** A long tie, knotted at the collar. */
export function tieSvg(C: string, uid: string, stripes?: string): string {
  const knot = shade(C, -0.1);
  const blade = "M96.4 168 L103.6 168 L107.8 270 L100 280 L92.2 270 Z";
  const st = stripes
    ? `<clipPath id="${uid}ti"><path d="${blade}"/></clipPath>` +
      `<g clip-path="url(#${uid}ti)">${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => line(`M88 ${178 + i * 14} L112 ${166 + i * 14}`, stripes, 2.4)).join("")}</g>`
    : "";
  return (
    path(blade, C) + st +
    path("M100 168 L103.6 168 L107.8 270 L100 280 Z", SHADOW, ` opacity=".14"`) +
    path("M95.2 159.6 L104.8 159.6 L103.4 168.6 L96.6 168.6 Z", knot) +
    line("M96.4 168.4 L103.6 168.4", SHADOW, 0.8, ` opacity=".25"`)
  );
}

/** A puffer's sleeves: the same baffles as the body, seams square to the arm. */
function quilted(ctx: TopCtx, ink: Ink): { upper: [string, string]; fore: [string, string] } {
  const sl = arms(ctx, ink, { len: "long", grow: 6, cuff: "rib", bunch: true });
  const seamC = mix(ink.C, SHADOW, 0.5);
  for (const i of [0, 1] as const) {
    const a = ctx.g.arms[i];
    const ring = (s0: P, s1: P, prof: (t: number) => [number, number], t: number, inset = 0) => {
      const [wo, wi] = prof(t);
      const p0 = onLimb(s0, s1, a.o, t, wo + 6 - inset);
      const p1 = onLimb(s0, s1, a.o, t, -(wi + 6 - inset));
      const m = onLimb(s0, s1, a.o, t + 0.035, 0);
      return `M${pt(p0)} Q${pt(m)} ${pt(p1)} `;
    };
    // Each seam pinched into shadow, and the baffle above it catching the light.
    const quilt = (s0: P, s1: P, prof: (t: number) => [number, number], ts: number[]) => {
      const seams = ts.map((t) => ring(s0, s1, prof, t)).join("");
      // Kept off the sleeve's edge: their round ends would stick out past it.
      const pinch = ts.map((t) => ring(s0, s1, prof, t, 2.6)).join("");
      const lit = ts.map((t) => ring(s0, s1, prof, t - 0.1, 1.6)).join("");
      return line(pinch, SHADOW, 4.5, ` opacity=".12"`) + line(seams, seamC, 1.3, ` opacity=".55"`) +
        line(lit, mix(ink.C, "#ffffff", 0.45), 1.8, ` opacity=".22"`);
    };
    sl.upper[i] += quilt(a.shoulder, a.elbow, a.upper, [0.3, 0.6, 0.9]);
    sl.fore[i] += quilt(a.elbow, a.wrist, a.fore, [0.25, 0.55]);
  }
  return sl;
}

/**
 * Leather sleeves: a streak of gloss down each, where the light falls across
 * it, a little left of centre like the rest of the shading. That is the outer
 * side of the arm on the viewer's left and the inner side of the other.
 */
function sheen(ctx: TopCtx, sl: { upper: [string, string]; fore: [string, string] }, grow: number) {
  for (const i of [0, 1] as const) {
    const a = ctx.g.arms[i];
    const streak = (s0: P, s1: P, prof: (t: number) => [number, number], t0: number, t1: number) => {
      const at = (t: number): P => {
        const u = lerp(t0, t1, t);
        return onLimb(s0, s1, a.o, u, -a.o * 0.4 * ((a.o === -1 ? prof(u)[0] : prof(u)[1]) + grow));
      };
      return path(taper(at, (t) => 2.6 * Math.sin(Math.PI * t), 14), "#ffffff", ` opacity=".2"`) +
        path(taper(at, (t) => Math.sin(Math.PI * t), 14), "#ffffff", ` opacity=".3"`);
    };
    sl.upper[i] += streak(a.shoulder, a.elbow, a.upper, 0.14, 0.86);
    sl.fore[i] += streak(a.elbow, a.wrist, a.fore, 0.08, 0.78);
  }
  return sl;
}

/* ------------------------------------------------------------------ tops */

export function topSvg(style: string, ctx: TopCtx): TopParts {
  const { g, C, uid } = ctx;
  const ink = inkOf(C);
  const sh = ctx.sh.torso;
  const base = (e: number, hem: number, neck: Neck, opt: { blouse?: number; flare?: number; hemDip?: number } = {}) => {
    const d = bodice(g, e, hem, neck, opt);
    const clip = `${uid}tb`;
    return { d, clip, fill: (fill = C) => clipOf(clip, d) + shaded(d, fill, sh) + bodyShadows(g, uid, clip, hem) };
  };
  const blank = { behind: "", under: "" };

  switch (style) {
    case "hoodie":
    case "collegehoodie":
    case "ziphoodie": {
      const e = 5.6;
      const hem = 322;
      const b = base(e, hem, NECKS.high, { blouse: 2.4, hemDip: 0.6 });
      const zip = style === "ziphoodie";
      const strings = luminance(C) > 0.7 ? "#23262F" : CHALK;
      const print = style === "collegehoodie"
        ? archWord("PATHFORGE", 100, 214, 92, 9.6, printOn(C), luminance(C) > 0.62 ? shade(C, -0.15) : mix(C, SHADOW, 0.45))
        : "";
      const zipper = zip
        ? line("M100 165 L100 322", mix(ink.C, SHADOW, 0.55), 1.6) +
          line("M100 165 L100 322", "#C9D0D8", 0.7, ` stroke-dasharray=".8 .8"`) +
          `<rect x="98.4" y="176" width="3.2" height="7" rx="1.2" fill="#C9D0D8"/>`
        : "";
      return {
        ...blank,
        behind: hoodBehind(ink),
        body:
          b.fill() + chestDrape(ink, g, e, 0.22) +
          `<g clip-path="url(#${b.clip})">${kangaroo(ink, 266, 312, zip)}</g>` +
          print + zipper + hemBand(g, ink, e, hem - 10, hem + 1, sh) + hoodFront(ink, strings, !zip),
        ...arms(ctx, ink, { len: "long", grow: 4.2, cuff: "rib", bunch: true }),
        hem: hem + 1,
      };
    }

    case "crewneck": {
      // A collegiate sweatshirt: crest on the chest, the V insert under the collar.
      const e = 5;
      const hem = 320;
      const b = base(e, hem, NECKS.crew, { blouse: 2, hemDip: 0.6 });
      const trim = printOn(C);
      return {
        ...blank,
        behind: backCollar(ink),
        body:
          b.fill() + chestDrape(ink, g, e, 0.22) +
          path("M96 161 L100 169 L104 161 Z", ink.E) +
          crest(100, 214, 15, luminance(C) > 0.62 ? shade(C, -0.18) : mix(C, SHADOW, 0.25), trim) +
          hemBand(g, ink, e, hem - 10, hem + 1, sh) + crewBand(ink, 4.6),
        ...arms(ctx, ink, { len: "long", grow: 3.8, cuff: "rib", bunch: true }),
        hem: hem + 1,
      };
    }

    case "quarterzip": {
      // A knit pullover with a stand collar zipped a quarter of the way.
      const e = 4.4;
      const hem = 318;
      const b = base(e, hem, NECKS.high, { blouse: 1.4 });
      const collar =
        path("M81.6 152 C80.6 142 84 132 100 130.6 C116 132 119.4 142 118.4 152 C112 157.6 106 159 100 159 C94 159 88 157.6 81.6 152 Z", C) +
        path("M84 140 C88 135 94 133.6 100 133.4 C106 133.6 112 135 116 140 C111 136.6 106 135.6 100 135.6 C94 135.6 89 136.6 84 140 Z", mix(C, SHADOW, 0.3)) +
        line("M82.6 147.4 C88 153 94 154.6 100 154.6 C106 154.6 112 153 117.4 147.4", ink.E, 0.7, ` opacity=".4"`);
      return {
        ...blank,
        behind: "",
        body:
          b.fill() + chestDrape(ink, g, e, 0.22) +
          line("M100 136 L100 196", mix(C, SHADOW, 0.5), 1.4) +
          line("M100 136 L100 196", "#C9D0D8", 0.6, ` stroke-dasharray=".8 .8"`) +
          collar +
          `<rect x="98.6" y="150" width="2.8" height="8" rx="1.2" fill="#C9D0D8"/>` +
          hemBand(g, ink, e, hem - 9, hem + 1, sh),
        ...arms(ctx, ink, { len: "long", grow: 3.4, cuff: "rib", bunch: true }),
        hem: hem + 1,
      };
    }

    case "turtleneck": {
      const e = 2.6;
      const hem = 314;
      const b = base(e, hem, NECKS.high);
      let rings = "";
      for (let y = 128; y <= 152; y += 4.2) rings += `M83 ${y} Q100 ${y + 3.4} 117 ${y} `;
      let ribs = "";
      for (let x = 70; x <= 130; x += 5) ribs += `M${x} 176 L${x} ${hem - 2} `;
      return {
        ...blank,
        body:
          b.fill() +
          `<g clip-path="url(#${b.clip})">${line(ribs, ink.E, 0.6, ` opacity=".14"`)}</g>` +
          chestDrape(ink, g, e, 0.2) + hemRipples(ink, g, e, hem, 0.16) +
          path("M82.4 125 Q100 130 117.6 125 L119 154 Q100 162 81 154 Z", C) +
          path("M82.4 125 Q100 130 117.6 125 L119 154 Q100 162 81 154 Z", `url(#${sh})`) +
          line(rings, ink.E, 0.9, ` opacity=".45"`) +
          line("M82.4 125 Q100 130 117.6 125", mix(C, "#ffffff", 0.2), 1.6, ` opacity=".6"`),
        ...arms(ctx, ink, { len: "long", grow: 2.2, cuff: "rib" }),
        hem,
      };
    }

    case "shirt": {
      // A button-up, tucked in: collar, placket, chest pocket.
      const e = 2.8;
      const b = base(e, 306, NECKS.placket);
      return {
        ...blank,
        under:
          b.fill() + chestDrape(ink, g, e, 0.24) +
          placket(ink, 160, 306, [178, 200, 222, 244, 266, 288]) +
          line("M112 206 L128 206 L128 222 Q120 225 112 222 Z", ink.E, 0.8, ` opacity=".55"`) +
          // Blousing over the waistband.
          crease([[70, 290], [80, 296], [92, 298]], 2, ink.D, ink.Lt, 0.26) +
          crease([[130, 290], [120, 296], [108, 298]], 2, ink.D, ink.Lt, 0.3) +
          shirtCollar(C),
        behind: collarStand(C),
        body: "",
        ...arms(ctx, ink, { len: "long", grow: 2.6, cuff: "shirt" }),
        hem: 306,
        tucked: true,
      };
    }

    case "vest": {
      // A V-neck knit vest over a white button-up.
      const shirt = mix(C, CHALK, 0.94);
      const sInk = inkOf(shirt);
      const sb = bodice(g, 2.6, 306, NECKS.placket);
      const e = 4;
      const hem = 318;
      const vd = bodice(g, e, hem, (l, r) => ` L100 214 L${pt(r)}`);
      const clip = `${uid}tb`;
      const armholeTrim = (o: number) => {
        const T = shoulderTip(g, o, e);
        const A = armpitAt(g, o, e);
        return line(`M${pt([T[0] - o * 5, T[1] + 1])} Q${pt([A[0] + o * 1, (A[1] + T[1]) / 2])} ${pt([A[0] - o * 2, A[1] + 4])}`, ink.E, 3.2);
      };
      let argyle = "";
      for (let y = 230; y < hem; y += 22) for (let x = 78; x < 126; x += 22) argyle += `M${x} ${y - 11} L${x + 11} ${y} L${x} ${y + 11} L${x - 11} ${y} Z `;
      return {
        behind: collarStand(shirt),
        under:
          clipOf(`${uid}ts`, sb) + shaded(sb, shirt, sh) + placket(sInk, 160, 306, [178, 200, 222, 244]) +
          crease([[70, 292], [80, 298], [92, 300]], 2, sInk.D, sInk.Lt, 0.22),
        body:
          clipOf(clip, vd) + shaded(vd, C, sh) + bodyShadows(g, uid, clip, hem, false) +
          `<g clip-path="url(#${clip})">${path(argyle, mix(C, SHADOW, 0.18), ` opacity=".55"`)}${line(argyle, mix(C, "#ffffff", 0.35), 0.5, ` opacity=".5"`)}</g>` +
          line(`M${pt([81, 150])} L100 214 L${pt([119, 150])}`, ink.E, 4.2) +
          line(`M${pt([82.6, 149])} L100 210 L${pt([117.4, 149])}`, mix(ink.E, "#ffffff", 0.2), 0.7, ` opacity=".5"`) +
          armholeTrim(-1) + armholeTrim(1) +
          hemBand(g, ink, e, hem - 10, hem + 1, sh) +
          shirtCollar(shirt),
        ...arms(ctx, sInk, { len: "long", grow: 2.6, cuff: "shirt", color: shirt }),
        hem: hem + 1,
        tucked: true,
      };
    }

    case "blazer":
    case "schoolblazer":
    case "tweed": {
      // A tailored jacket over a white shirt and tie. The tweed one is the
      // professor's: a herringbone weave, suede patches at the elbows, an
      // oxford-blue shirt and a knitted tie.
      const school = style === "schoolblazer";
      const tweed = style === "tweed";
      const shirt = tweed ? "#DCE6F2" : CHALK;
      const sInk = inkOf(shirt);
      const sb = bodice(g, 2.4, 306, NECKS.placket);
      const tie = tweed
        ? luminance(C) < 0.35 ? "#B5523B" : "#5A2E2A"
        : school ? (luminance(C) < 0.35 ? "#8E2A3B" : "#1E2A55") : luminance(C) < 0.3 ? "#C2423A" : shade(C, -0.38);
      const e = 4.4;
      const hem = 336;
      const front: P[] = [[118.6, 149], [113, 168], [105, 214], [100.6, 262], [100.4, 276], [104, 310], [110, hem]];
      const pl = panel(g, e, hem, -1, front);
      const pr = panel(g, e, hem, 1, front);
      const clipL = `${uid}tb`;
      const clipR = `${uid}tc`;
      const lapel = (o: number) => {
        const X = (x: number) => f2(100 + o * (x - 100));
        return (
          path(`M${X(118.6)} 149 C${X(124)} 160 ${X(127.6)} 172 ${X(129.4)} 183 L${X(125)} 186.4 L${X(130.2)} 190 C${X(122)} 214 ${X(110)} 240 ${X(100.8)} 262 L${X(103.8)} 214 C${X(108)} 194 ${X(111)} 178 ${X(113)} 168 Z`, shade(C, 0.04)) +
          path(`M${X(129.4)} 183 L${X(125)} 186.4 L${X(130.2)} 190 C${X(122)} 214 ${X(110)} 240 ${X(100.8)} 262 C${X(108)} 244 ${X(118)} 220 ${X(126)} 193 Z`, SHADOW, ` opacity=".14"`) +
          (school ? line(`M${X(129.6)} 190.6 C${X(122)} 214 ${X(110)} 240 ${X(101)} 261`, GOLD, 0.9) : "")
        );
      };
      const pocketFlap = (o: number, y: number, w: number) => {
        const x0 = 100 + o * 18;
        const x1 = 100 + o * (18 + w);
        return path(`M${f2(Math.min(x0, x1))} ${y} L${f2(Math.max(x0, x1))} ${y + o * 0.6} L${f2(Math.max(x0, x1))} ${y + 6} L${f2(Math.min(x0, x1))} ${y + 6 + o * 0.6} Z`, shade(C, 0.03)) +
          line(`M${f2(Math.min(x0, x1))} ${y + 6.2} L${f2(Math.max(x0, x1))} ${y + 6.2}`, SHADOW, 0.9, ` opacity=".25"`);
      };
      const badge = school
        ? crest(119, 210, 9, luminance(C) < 0.35 ? "#8E2A3B" : "#1E2A55", GOLD)
        : tweed
          ? ""
          : path("M114.6 202.6 L117.4 197.4 L119.4 201.4 L121.6 196.6 L124.4 202.6 Z", CHALK) + line("M114.6 202.6 L124.4 202.6", "#D9D4CA", 0.6);
      // Herringbone: columns of short zigzags, each column the other way up.
      let weave = "";
      if (tweed) {
        for (let x = 52, k = 0; x < 150; x += 4.2, k++) {
          let d = `M${f2(x)} 150`;
          for (let y = 150, up = k % 2 === 0; y < hem; y += 2.4, up = !up) d += `L${f2(x + (up ? 1.1 : -1.1))} ${f2(y + 2.4)}`;
          weave += d;
        }
      }
      const sleeves = arms(ctx, ink, { len: "long", grow: 3.2, cuff: "plain", under: shirt });
      if (tweed) {
        // Suede patches over the elbows, on the outside of each sleeve. They
        // go on the forearm's part of the sleeve, which is drawn over the
        // upper arm's, so the whole patch shows. A bent arm turns the elbow
        // away, where a patch seen end-on reads as a hole, so only an arm
        // hanging at the side shows one.
        const suede = mix(shade(C, -0.32), "#5B3A24", 0.55);
        for (const i of [0, 1] as const) {
          if (ctx.posed?.[i]) continue;
          const a = g.arms[i];
          const [d0, d1] = [a.wrist[0] - a.elbow[0], a.wrist[1] - a.elbow[1]];
          const len = Math.hypot(d0, d1) || 1;
          const [ux, uy] = [d0 / len, d1 / len];
          const [nx, ny] = [a.o * uy, -a.o * ux];
          const c = onLimb(a.elbow, a.wrist, a.o, 0.14, a.fore(0.14)[0] * 0.2);
          const pts: P[] = [];
          for (let k = 0; k < 10; k++) {
            const t = (k / 10) * Math.PI * 2;
            const [px, py] = [Math.cos(t) * 5.6, Math.sin(t) * 9];
            pts.push([c[0] + nx * px + ux * py, c[1] + ny * px + uy * py]);
          }
          const d = loop(pts);
          sleeves.fore[i] += path(d, suede) + path(d, `url(#${i ? ctx.sh.armR : ctx.sh.armL})`) +
            `<path d="${d}" fill="none" stroke="${mix(suede, "#ffffff", 0.3)}" stroke-width="0.6" stroke-dasharray="1.2 1" opacity=".7" transform="translate(${f2(c[0])} ${f2(c[1])}) scale(.82) translate(${f2(-c[0])} ${f2(-c[1])})"/>`;
        }
      }
      return {
        behind: collarStand(shirt),
        under:
          shaded(sb, shirt, sh) + placket(sInk, 160, 306, [178, 200, 222, 244, 266, 288]) +
          shirtCollar(shirt) +
          (tweed
            ? // A knitted tie: square at the tip and ribbed across.
              path("M96.4 168 L103.6 168 L107 268 L93 268 Z", tie) +
              path("M100 168 L103.6 168 L107 268 L100 268 Z", SHADOW, ` opacity=".14"`) +
              line(Array.from({ length: 24 }, (_, k) => `M${f2(96.2 - k * 0.14)} ${172 + k * 4} L${f2(103.8 + k * 0.14)} ${172 + k * 4}`).join(""), shade(tie, -0.3), 0.6, ` opacity=".32"`) +
              path("M95.2 159.6 L104.8 159.6 L103.4 168.6 L96.6 168.6 Z", shade(tie, -0.1))
            : tieSvg(tie, uid, school ? GOLD : undefined)),
        body:
          clipOf(clipL, pl) + clipOf(clipR, pr) +
          shaded(pl, C, sh) + shaded(pr, C, sh) +
          // The weave once, clipped to both front panels together: drawn
          // per panel it doubled the most expensive drawing on the figure.
          (weave
            ? clipOf(`${uid}tw`, `${pl} ${pr}`) +
              `<g clip-path="url(#${uid}tw)">${line(weave, shade(C, -0.3), 0.55, ` opacity=".22"`)}</g>`
            : "") +
          bodyShadows(g, uid, clipL, hem, false) + bodyShadows(g, uid, clipR, hem, false) +
          line(curve(mirror(front).slice(3)), SHADOW, 1, ` opacity=".25"`) +
          lapel(-1) + lapel(1) +
          dot(100.6, 286, 1.8, shade(C, -0.35)) + dot(100.6, 304, 1.8, shade(C, -0.35)) +
          pocketFlap(-1, 316, 20) + pocketFlap(1, 316, 20) +
          line("M114 202.4 L126 202.4", SHADOW, 0.9, ` opacity=".25"`) + badge +
          crease([[76, 300], [84, 290], [90, 276]], 2, ink.D, ink.Lt, 0.22),
        ...sleeves,
        hem,
        tucked: true,
        open: true,
      };
    }

    case "denim":
    case "cardigan":
    case "flannel":
    case "labcoat": {
      // Open-fronted layers over a tee.
      const coat = style === "labcoat";
      const outer = coat ? "#F7F7F4" : C;
      const oInk = inkOf(outer);
      const teeColor = coat ? C : style === "cardigan" ? mix(C, CHALK, 0.86) : style === "flannel" ? "#2B2D35" : CHALK;
      const tInk = inkOf(teeColor);
      const td = bodice(g, 2.8, 316, NECKS.crew, { flare: 1 });
      const e = coat ? 5 : style === "denim" ? 4.8 : 4.2;
      // The lab coat falls to mid-thigh (the torso's fit is shorter than the
      // legs', so a hem this far below the belt is drawn lower to land there).
      const hem = coat ? 396 : style === "cardigan" ? 330 : style === "flannel" ? 324 : 312;
      const gap = coat ? 6 : style === "cardigan" ? 9 : 8.6;
      const front: P[] = coat
        ? [[118.8, 149], [113, 170], [108, 200], [106, 240], [106, 300], [106.4, hem]]
        : [[118.8, 149], [112, 164], [100 + gap, 186], [100 + gap, 240], [100 + gap + 0.6, 290], [100 + gap + 1.4, hem]];
      const pl = panel(g, e, hem, -1, front, { flare: coat ? 6 : 1.2 });
      const pr = panel(g, e, hem, 1, front, { flare: coat ? 6 : 1.2 });
      const clipL = `${uid}tb`;
      const clipR = `${uid}tc`;
      let pattern = "";
      if (style === "flannel") {
        const check = luminance(C) < 0.3 ? shade(C, 0.3) : shade(C, -0.34);
        let p = "";
        for (let x = 4; x < 200; x += 16) p += `<rect x="${x}" y="140" width="6" height="${hem - 130}" fill="${check}" opacity=".5"/>`;
        for (let y = 160; y < hem + 6; y += 16) p += `<rect x="0" y="${y}" width="200" height="6" fill="${check}" opacity=".5"/>`;
        for (let x = 10; x < 200; x += 16) p += `<rect x="${x}" y="140" width="1.2" height="${hem - 130}" fill="${CHALK}" opacity=".3"/>`;
        pattern = `<g clip-path="url(#${clipL})">${p}</g><g clip-path="url(#${clipR})">${p}</g>`;
      }
      let detail = "";
      if (style === "denim") {
        const st = mix(C, GOLD, 0.6);
        detail =
          stitchLine(curve(mirror(front).slice(2).map(([x, y]): P => [x - 1.8, y])), st) + stitchLine(curve(front.slice(2).map(([x, y]): P => [x + 1.8, y])), st) +
          // Yoke seams, chest pockets with pointed flaps and buttons.
          stitchLine("M66 198 C76 192 84 190 91 190 M134 198 C124 192 116 190 109 190", st) +
          path("M70 204 L88 204 L88 212 L79 216 L70 212 Z", shade(C, 0.04)) + path("M112 204 L130 204 L130 212 L121 216 L112 212 Z", shade(C, 0.04)) +
          stitchLine("M71 205.6 L87 205.6 L87 211.4 L79 215 L71 211.4 Z M113 205.6 L129 205.6 L129 211.4 L121 215 L113 211.4 Z", st, 0.5) +
          dot(79, 211, 1.3, "#B07A3C") + dot(121, 211, 1.3, "#B07A3C") +
          [196, 226, 256, 286].map((y) => dot(100 - gap - 2.6, y, 1.5, "#B07A3C") + dot(100 + gap + 2.6, y, 1.2, mix(C, SHADOW, 0.5))).join("") +
          hemBand(g, oInk, e, hem - 9, hem + 1, sh) +
          // A spread collar lying round the neck.
          path("M81.6 147 C78 154 76 162 76.6 170 L90.4 182 C92 172 92 164 88.6 156 Z", shade(C, 0.05)) +
          path("M118.4 147 C122 154 124 162 123.4 170 L109.6 182 C108 172 108 164 111.4 156 Z", shade(C, 0.05)) +
          "";
      } else if (style === "cardigan") {
        let knit = "";
        for (let y = 200; y < hem - 4; y += 6) knit += `M74 ${y} l3 3 M126 ${y} l-3 3 `;
        detail =
          line(knit, oInk.E, 0.8, ` opacity=".35"`) +
          line(curve(mirror(front)), oInk.E, 3.4) + line(curve(front), oInk.E, 3.4) +
          [200, 228, 256, 284, 312].map((y) => dot(100 - gap - 0.6, y, 1.7, mix(C, "#ffffff", 0.4))).join("") +
          path("M64 300 L82 300 L82 318 L64 318 Z", "none", ` stroke="${oInk.E}" stroke-width=".9" opacity=".6"`) +
          path("M118 300 L136 300 L136 318 L118 318 Z", "none", ` stroke="${oInk.E}" stroke-width=".9" opacity=".6"`) +
          hemBand(g, oInk, e, hem - 8, hem + 1, sh);
      } else if (style === "flannel") {
        detail =
          shirtCollar(C, true) +
          [200, 224, 248, 272, 296].map((y) => dot(100 - gap - 2.4, y, 1.3, CHALK)).join("") +
          line("M70 204 L86 204 L86 220 Q78 223 70 220 Z M114 204 L130 204 L130 220 Q122 223 114 220 Z", oInk.E, 0.8, ` opacity=".6"`);
      } else {
        // The lab coat: notched lapels, pockets, pens.
        detail =
          path("M81 149 C76 158 72 170 70 182 L75.6 185 L71 189 C79 204 92 224 100 240 L102 200 C98 188 92 168 88 156 Z", "#EFEFEA") +
          path("M119 149 C124 158 128 170 130 182 L124.4 185 L129 189 C121 204 108 224 100 240 L98 200 C102 188 108 168 112 156 Z", "#EFEFEA") +
          line("M70.6 189 C79 204 92 224 100 240 M129.4 189 C121 204 108 224 100 240", "#CFCFC8", 0.9) +
          line("M64 334 h22 v22 h-22 z M114 334 h22 v22 h-22 z M114 214 h16 v14 h-16 z", "#CFCFC8", 1) +
          line("M118 216 L118 206", "#3D8BFF", 2.2) + line("M123 216 L123 205", "#FF4D5E", 2.2) +
          [256, 286, 316, 346].map((y) => dot(108.6, y, 1.6, "#DCDCD6")).join("") +
          crease([[80, 340], [84, 358], [83, 380]], 2.2, "#9a9a92", "#ffffff", 0.3) +
          crease([[120, 340], [116, 360], [117, 382]], 2.2, "#9a9a92", "#ffffff", 0.34);
      }
      const teeFill = clipOf(`${uid}ts`, td) + shaded(td, teeColor, sh) + crewBand(tInk, 3.2);
      return {
        behind: style === "flannel" || style === "denim" ? collarStand(C) : backCollar(oInk),
        under: teeFill,
        body:
          clipOf(clipL, pl) + clipOf(clipR, pr) +
          shaded(pl, outer, sh) + shaded(pr, outer, sh) + pattern +
          bodyShadows(g, uid, clipL, hem, false) + bodyShadows(g, uid, clipR, hem, false) +
          ao(uid, 100, 230, gap + 3, 70, 0.3) +
          detail,
        ...arms(ctx, oInk, {
          len: style === "flannel" ? "elbow" : "long",
          grow: coat ? 4 : 3.6,
          cuff: style === "cardigan" ? "rib" : coat ? "plain" : "shirt",
          color: outer,
        }),
        hem,
        hipColor: outer,
        open: true,
      };
    }

    case "varsity": {
      // A letterman jacket: wool body, leather sleeves, striped ribbing, a chenille letter.
      const sleeveC = "#EFE6D6";
      const stripeC = luminance(C) > 0.7 ? "#23262F" : CHALK;
      const e = 5;
      const hem = 318;
      const b = base(e, hem, NECKS.high, { blouse: 1.6 });
      const band = (o: number) => {
        const X = (x: number) => f2(100 + o * (x - 100));
        return path(`M${X(79)} 147 C${X(82)} 156 ${X(90)} 162 ${X(100.6)} 165 L${X(100.6)} 158 C${X(92)} 156 ${X(86.6)} 151 ${X(85.6)} 145 Z`, C) +
          line(`M${X(80.6)} 147.6 C${X(83.6)} 155.4 ${X(91)} 160.6 ${X(100.4)} 163.2`, stripeC, 1.1) +
          line(`M${X(83.6)} 146.8 C${X(86)} 153.4 ${X(92.4)} 158 ${X(100.4)} 160.4`, stripeC, 1.1);
      };
      const collar = band(-1) + band(1);
      const backBand =
        path("M78 154 C77 144 85 137 100 136.4 C115 137 123 144 122 154 L118 151 C114 145 108 143 100 143 C92 143 86 145 82 151 Z", C) +
        path("M82 151 C86 145 92 143 100 143 C108 143 114 145 118 151 C112 148.6 106 148 100 148 C94 148 88 148.6 82 151 Z", mix(C, SHADOW, 0.35));
      return {
        ...blank,
        behind: backBand,
        body:
          b.fill() + chestDrape(ink, g, e, 0.2) +
          line("M100 162 L100 318", mix(C, SHADOW, 0.4), 1) +
          [176, 200, 224, 248, 272, 296].map((y) => dot(100, y, 1.7, stripeC) + dot(99.5, y - 0.5, 0.5, "#ffffff", ` opacity=".6"`)).join("") +
          letterPatch("P", 119, 214, 20, stripeC, mix(C, SHADOW, 0.35)) +
          hemBand(g, ink, e, hem - 11, hem + 1, sh, stripeC) + collar,
        ...sheen(ctx, arms(ctx, inkOf(sleeveC), { len: "long", grow: 3.8, cuff: "rib", color: sleeveC }), 3.8),
        hem: hem + 1,
      };
    }

    case "puffer": {
      // Quilted down jacket: baffles that bulge between their seams.
      const e = 9;
      const hem = 324;
      const b = base(e, hem, NECKS.high, { blouse: 1.4 });
      let quilt = "";
      for (let y = 196; y < hem - 6; y += 20) {
        // Pinched in at the seam, into shadow.
        quilt += line(`M40 ${y} Q100 ${y + 5} 160 ${y}`, SHADOW, 6, ` opacity=".12"`);
        quilt += line(`M40 ${y} Q100 ${y + 5} 160 ${y}`, mix(C, SHADOW, 0.5), 1.4, ` opacity=".6"`);
        // The baffle above swells toward the light, with a gloss on the near side.
        quilt += line(`M44 ${y - 10} Q100 ${y - 6} 156 ${y - 10}`, "#ffffff", 7, ` opacity=".07"`);
        quilt += line(`M44 ${y - 9} Q100 ${y - 5} 156 ${y - 9}`, mix(C, "#ffffff", 0.45), 2.2, ` opacity=".3"`);
        quilt += gloss(uid, 79, y - 9.5, 12, 3, 0.65) + gloss(uid, 124, y - 8.5, 7, 2, 0.22);
      }
      const collar =
        path("M79 154 C77 140 84 128 100 127 C116 128 123 140 121 154 C114 160 106 162 100 162 C94 162 86 160 79 154 Z", C) +
        path("M79 154 C77 140 84 128 100 127 C116 128 123 140 121 154 C114 160 106 162 100 162 C94 162 86 160 79 154 Z", `url(#${sh})`) +
        line("M80 143 C88 148 94 149 100 149 C106 149 112 148 120 143", mix(C, SHADOW, 0.5), 1.1, ` opacity=".5"`);
      return {
        ...blank,
        body:
          b.fill() + `<g clip-path="url(#${b.clip})">${quilt}</g>` +
          line("M100 150 L100 324", mix(C, SHADOW, 0.6), 1.6) + line("M100 150 L100 324", "#C9D0D8", 0.6, ` stroke-dasharray=".8 .8"`) +
          `<rect x="98.4" y="164" width="3.2" height="7" rx="1.2" fill="#C9D0D8"/>` +
          collar +
          hemBand(g, ink, e - 1, hem - 8, hem + 1, sh),
        ...quilted(ctx, ink),
        hem: hem + 1,
      };
    }

    case "overalls": {
      // Overalls over a light tee: a bib, straps, and the trousers that go with them.
      const teeColor = mix(C, CHALK, 0.82);
      const tInk = inkOf(teeColor);
      const tb = base(3.2, 302, NECKS.crew, { flare: 0.6 });
      const st = mix(C, GOLD, 0.6);
      const bib = `M74 236 L126 236 L${f2(100 + g.torso(304) + 3)} 306 L${f2(100 - g.torso(304) - 3)} 306 Z`;
      return {
        ...blank,
        behind: backCollar(tInk),
        under:
          tb.fill(teeColor) + chestDrape(tInk, g, 3.2, 0.2) + crewBand(tInk, 3.4),
        body:
          path(bib, C) + path(bib, `url(#${sh})`) +
          stitchLine("M76.6 238.6 L123.4 238.6 L124.2 298 M75.8 298 L76.6 238.6", st, 0.6) +
          path("M86 248 L114 248 L114 268 Q100 272 86 268 Z", shade(C, 0.04)) +
          stitchLine("M87.6 249.6 L112.4 249.6 L112.4 266.6 Q100 270 87.6 266.6 Z", st, 0.5) +
          line("M78 238 L70 168 M122 238 L130 168", C, 8) +
          line("M78 238 L70 168 M122 238 L130 168", `url(#${sh})`, 8) +
          stitchLine("M75.4 236 L67.6 168 M80.6 236 L72.4 168 M119.4 236 L127.6 168 M124.6 236 L132.4 168", st, 0.5) +
          `<rect x="73" y="230" width="10" height="9" rx="2" fill="${GOLD}"/><rect x="117" y="230" width="10" height="9" rx="2" fill="${GOLD}"/>` +
          dot(78, 234.4, 1.6, shade(GOLD, -0.3)) + dot(122, 234.4, 1.6, shade(GOLD, -0.3)),
        ...arms(ctx, tInk, { len: "short", grow: 3, shortTo: 0.44, flare: 1.4, color: teeColor }),
        hem: 306,
        overalls: true,
      };
    }

    case "jersey":
    case "tank": {
      // Sleeveless: a basketball jersey with trim, or a plain tank.
      const jersey = style === "jersey";
      const e = jersey ? 4.4 : 2.4;
      const hem = jersey ? 330 : 316;
      // Cut away at the shoulders: the bodice starts inside the shoulder.
      const sideIn = (o: number): P[] => {
        const r = side(g, e, hem, { flare: jersey ? 3 : 1 });
        const strapIn = 100 + o * (jersey ? 21 : 22);
        const strapOut = 100 + o * (jersey ? 34 : 31);
        const A = armpitAt(g, o, e);
        const pts: P[] = [[strapIn, 152], [strapOut, 160], [A[0] - o * 4, 192], [A[0] + o * 0.6, 214]];
        const rest = r.slice(5).map(([x, y]): P => [o === 1 ? x : 200 - x, y]);
        return [...pts, ...rest];
      };
      const R = sideIn(1);
      const Lpts = sideIn(-1).reverse();
      const neck = jersey ? ` C${pt([90, 186])} ${pt([110, 186])} ${pt(R[0])}` : ` C${pt([88, 184])} ${pt([112, 184])} ${pt(R[0])}`;
      const d = `M${pt(Lpts[0])}${through(Lpts)}${neck}${through(R)} Q${pt([100, hem + 3])} ${pt(Lpts[0])} Z`;
      const clip = `${uid}tb`;
      const trimC = jersey ? (luminance(C) > 0.7 ? "#23262F" : CHALK) : ink.E;
      const trim = (o: number) => {
        const p = o === 1 ? R : mirror(R);
        return line(curve([p[0], p[1], p[2], p[3]]), trimC, jersey ? 2.6 : 1.4);
      };
      const num = jersey
        ? archWord("PATHFORGE", 100, 214, 70, 6.4, trimC, mix(C, SHADOW, 0.3)) +
          // A big number in collegiate block, from the same glyph set.
          letterPatch("P", 100, 246, 30, trimC, mix(C, SHADOW, 0.35))
        : "";
      return {
        ...blank,
        body:
          clipOf(clip, d) + shaded(d, C, sh) + bodyShadows(g, uid, clip, hem, false) +
          num + hemRipples(ink, g, e, hem, 0.18) +
          trim(-1) + trim(1) +
          line(jersey ? `M${pt(Lpts[Lpts.length - 1])} C90 186 110 186 ${pt(R[0])}` : `M${pt(Lpts[Lpts.length - 1])} C88 184 112 184 ${pt(R[0])}`, trimC, jersey ? 2.8 : 1.4),
        upper: ["", ""],
        fore: ["", ""],
        hem,
        sleeveless: true,
      };
    }

    case "gown": {
      // A graduation gown: long and pleated, bell sleeves, a gold stole. It
      // falls to mid-calf; the torso's fit is shorter than the legs', so the
      // hem is drawn far down to land there.
      const e = 6;
      const hem = 494;
      const b = base(e, hem, NECKS.vee, { flare: 15, hemDip: 2 });
      let pleats = "";
      for (const x of [-24, -12, 0, 12, 24]) pleats += crease([[100 + x * 0.8, 300], [100 + x * 1.05, 390], [100 + x * 1.3, hem - 2]], 2.4, ink.D, ink.Lt, 0.26);
      return {
        ...blank,
        body:
          b.fill() + `<g clip-path="url(#${b.clip})">${pleats}</g>` +
          path("M86 150 L100 182 L114 150 L110 149 L100 172 L90 149 Z", CHALK) +
          path("M79 150 L92 156 L98 330 L84 330 Z", GOLD) +
          path("M121 150 L108 156 L102 330 L116 330 Z", GOLD) +
          path("M84 330 L98 330 L96 340 L86 340 Z", GOLD) + path("M102 330 L116 330 L114 340 L104 340 Z", GOLD) +
          line("M92 156 L98 330 M108 156 L102 330", shade(GOLD, -0.3), 1.1) +
          line("M86 341 l0 4 M90 341 l0 4 M94 341 l0 4 M106 341 l0 4 M110 341 l0 4 M114 341 l0 4", shade(GOLD, -0.2), 1),
        ...arms(ctx, ink, { len: "bell", grow: 5 }),
        hem,
      };
    }

    case "rugby":
    case "stripes": {
      // Wide stripes: a rugby shirt with a white collar, or a breton tee.
      const rugby = style === "rugby";
      const e = rugby ? 4 : 3.4;
      const hem = rugby ? 320 : 318;
      const b = base(e, hem, rugby ? NECKS.placket : NECKS.crew, { flare: 1.4 });
      const band = rugby ? (luminance(C) > 0.7 ? "#1E2A55" : CHALK) : CHALK;
      let bandsSvg = "";
      const step = rugby ? 26 : 13;
      const wdt = rugby ? 13 : 6.5;
      for (let y = rugby ? 170 : 166; y < hem + 6; y += step) bandsSvg += `<rect x="0" y="${y}" width="200" height="${wdt}" fill="${band}"/>`;
      return {
        ...blank,
        behind: rugby ? collarStand(CHALK) : backCollar(ink),
        body:
          b.fill() + `<g clip-path="url(#${b.clip})">${bandsSvg}${path(b.d, `url(#${sh})`)}</g>` +
          chestDrape(ink, g, e, 0.2) +
          (rugby
            ? path("M96.6 160 L103.4 160 L103.4 196 L96.6 196 Z", CHALK) + placket(inkOf(CHALK), 160, 196, [172, 184], "#D9D4CA") + shirtCollar(CHALK)
            : crewBand(ink, 3.4)),
        ...arms(ctx, ink, rugby
          ? { len: "long", grow: 3, cuff: "plain", stripes: { color: band, step: 0.34, width: 7 }, under: undefined }
          : { len: "short", grow: 3, shortTo: 0.46, flare: 1.6, stripes: { color: band, step: 0.14, width: 4.4 } }),
        hem,
      };
    }

    case "henley": {
      const e = 3.2;
      const hem = 318;
      const b = base(e, hem, NECKS.crew, { flare: 1.4 });
      return {
        ...blank,
        behind: backCollar(ink),
        body:
          b.fill() + chestDrape(ink, g, e) + hemRipples(ink, g, e, hem) +
          path("M96.8 160 L103.2 160 L103.2 196 L96.8 196 Z", shade(C, 0.04)) +
          line("M96.8 160 L96.8 196 L103.2 196 L103.2 160", ink.E, 0.7, ` opacity=".6"`) +
          [168, 178, 188].map((y) => dot(100, y, 1.3, mix(C, "#ffffff", 0.5))).join("") +
          crewBand(ink, 3.4),
        ...arms(ctx, ink, { len: "long", grow: 2.8, cuff: "rib", bunch: true }),
        hem,
      };
    }

    case "polo": {
      const e = 3.4;
      const hem = 318;
      const b = base(e, hem, NECKS.placket, { flare: 1.4 });
      return {
        ...blank,
        body:
          b.fill() + chestDrape(ink, g, e) + hemRipples(ink, g, e, hem) +
          path("M96.6 160 L103.4 160 L103.4 192 L96.6 192 Z", shade(C, 0.04)) +
          placket(ink, 160, 192, [170, 182]) +
          ell(122, 212, 3.6, 2.4, ink.E) +
          shirtCollar(C, true),
        behind: collarStand(C),
        ...arms(ctx, ink, { len: "short", grow: 3, shortTo: 0.42, flare: 0.6 }),
        hem,
      };
    }

    case "sweater": {
      // A crew knit with two cables down the front.
      const e = 4.2;
      const hem = 318;
      const b = base(e, hem, NECKS.crew, { blouse: 1.6 });
      let cable = "";
      for (const cx of [86, 114]) {
        for (let y = 172; y < hem - 10; y += 12) {
          cable += `M${cx - 5} ${y} C${cx - 5} ${y + 6} ${cx + 5} ${y + 6} ${cx + 5} ${y + 12} M${cx + 5} ${y} C${cx + 5} ${y + 4} ${cx + 2} ${y + 5} ${cx + 1} ${y + 5.6} M${cx - 1} ${y + 6.6} C${cx - 3} ${y + 7.4} ${cx - 5} ${y + 9} ${cx - 5} ${y + 12} `;
        }
      }
      let ribs = "";
      for (let x = 60; x <= 140; x += 4) if (Math.abs(x - 86) > 8 && Math.abs(x - 114) > 8) ribs += `M${x} 178 L${x} ${hem - 10} `;
      return {
        ...blank,
        behind: backCollar(ink),
        body:
          b.fill() +
          `<g clip-path="url(#${b.clip})">${line(ribs, ink.E, 0.6, ` opacity=".16"`)}${line(cable, mix(C, SHADOW, 0.4), 2.4, ` opacity=".5"`)}${line(cable, mix(C, "#ffffff", 0.35), 0.8, ` opacity=".5"`)}</g>` +
          chestDrape(ink, g, e, 0.18) + hemBand(g, ink, e, hem - 10, hem + 1, sh) + crewBand(ink, 5),
        ...arms(ctx, ink, { len: "long", grow: 3.6, cuff: "rib", bunch: true }),
        hem: hem + 1,
      };
    }

    case "preppy": {
      // A fine-knit crew sweater over an oxford shirt: the collar points
      // out over the neckline and the shirt tails out under the hem.
      const shirt = luminance(C) > 0.8 ? "#DCE6F2" : "#F3F1EC";
      const sInk = inkOf(shirt);
      const e = 4;
      const hem = 314;
      const tail = 330;
      const sb = bodice(g, 2.8, tail, NECKS.crew);
      const b = base(e, hem, NECKS.crew, { blouse: 1.2 });
      let ribs = "";
      for (let x = 58; x <= 142; x += 3) ribs += `M${x} 176 L${x} ${hem - 9} `;
      // The shirt's tails: split at the sides, curved at the front.
      const tails = `M${f2(100 - g.torso(tail - 6) - 2.6)} ${tail - 6} Q100 ${tail + 2.4} ${f2(100 + g.torso(tail - 6) + 2.6)} ${tail - 6}`;
      return {
        behind: collarStand(shirt),
        under:
          shaded(sb, shirt, sh) +
          line(tails, sInk.E, 0.9, ` opacity=".45"`) +
          crease([[78, tail - 9], [88, tail - 4], [96, tail - 6]], 1.6, sInk.D, sInk.Lt, 0.22) +
          dot(100, tail - 8, 1.1, mix(shirt, "#ffffff", 0.5)),
        body:
          b.fill() +
          `<g clip-path="url(#${b.clip})">${line(ribs, ink.E, 0.5, ` opacity=".14"`)}</g>` +
          chestDrape(ink, g, e, 0.18) + hemBand(g, ink, e, hem - 9, hem + 1, sh) + crewBand(ink, 4.4) +
          shirtCollar(shirt),
        ...arms(ctx, ink, { len: "long", grow: 3.4, cuff: "rib", bunch: true }),
        hem: tail,
        hipColor: shirt,
      };
    }

    case "track": {
      // A track jacket: stand collar, zip, two stripes down each sleeve.
      const e = 4;
      const hem = 318;
      const b = base(e, hem, NECKS.high, { blouse: 1 });
      const stripe = luminance(C) > 0.7 ? "#23262F" : CHALK;
      const sl = arms(ctx, ink, { len: "long", grow: 3.2, cuff: "rib" });
      for (const i of [0, 1] as const) {
        const a = g.arms[i];
        const st = (k: number) =>
          line(curve([onLimb(a.shoulder, a.elbow, a.o, 0.02, a.upper(0)[0] + 3.2 - k), onLimb(a.shoulder, a.elbow, a.o, 0.5, a.upper(0.5)[0] + 3.2 - k), onLimb(a.shoulder, a.elbow, a.o, 1, a.upper(1)[0] + 3.2 - k)]), stripe, 1.5);
        const sf = (k: number) =>
          line(curve([onLimb(a.elbow, a.wrist, a.o, 0.04, a.fore(0)[0] + 3.2 - k), onLimb(a.elbow, a.wrist, a.o, 0.5, a.fore(0.5)[0] + 3.2 - k), onLimb(a.elbow, a.wrist, a.o, 0.83, a.fore(0.83)[0] + 3.2 - k)]), stripe, 1.5);
        sl.upper[i] += st(2) + st(5);
        sl.fore[i] += sf(2) + sf(5);
      }
      return {
        ...blank,
        body:
          b.fill() + chestDrape(ink, g, e, 0.2) +
          line("M100 140 L100 318", mix(C, SHADOW, 0.5), 1.6) + line("M100 140 L100 318", "#C9D0D8", 0.6, ` stroke-dasharray=".8 .8"`) +
          path("M81 152 C80 143 85 135 100 134 C115 135 120 143 119 152 C113 157 106 159 100 159 C94 159 87 157 81 152 Z", C) +
          path("M81 152 C80 143 85 135 100 134 C115 135 120 143 119 152 C113 157 106 159 100 159 C94 159 87 157 81 152 Z", `url(#${sh})`) +
          line("M100 134 L100 159", mix(C, SHADOW, 0.5), 1.4) +
          `<rect x="98.4" y="146" width="3.2" height="7" rx="1.2" fill="#C9D0D8"/>` +
          hemBand(g, ink, e, hem - 9, hem + 1, sh),
        ...sl,
        hem: hem + 1,
      };
    }

    case "graphic":
    case "tee":
    default: {
      const e = 3.4;
      const hem = 318;
      const b = base(e, hem, NECKS.crew, { flare: 1.6 });
      let print = "";
      if (style === "graphic") {
        // A little planet with a ring, in the print colour.
        const ink2 = luminance(C) > 0.7 ? "#23262F" : "#FFD93D";
        print =
          dot(100, 224, 12, ink2) +
          line("M82 230 C88 218 112 214 118 220", luminance(C) > 0.7 ? "#FF4D5E" : CHALK, 3) +
          dot(94, 220, 2.6, mix(ink2, "#ffffff", 0.4), ` opacity=".6"`) +
          [[78, 206, 1.6], [122, 238, 1.4], [116, 204, 1.1]].map(([x, y, r]) => dot(x, y, r, ink2)).join("");
      }
      return {
        ...blank,
        behind: backCollar(ink),
        body: b.fill() + print + chestDrape(ink, g, e) + hemRipples(ink, g, e, hem) + crewBand(ink),
        ...arms(ctx, ink, { len: "short", grow: 3, shortTo: 0.46, flare: 1.6 }),
        hem,
      };
    }
  }
}

/* ----------------------------------------------------------------- bottoms */

export interface BottomCtx {
  g: Geo;
  C: string;
  skin: string;
  uid: string;
  sh: { legL: string; legR: string; torso: string };
  /** The hem of a loose top over the trousers, in the torso's drawing units. */
  topHem?: number;
}

export interface BottomParts {
  /** Drawn with the legs. */
  legs: string;
  /** Waistband and belt, drawn over a tucked top. */
  waist: string;
  /** Where the hem falls. */
  hem: number;
  /** Bare legs below this height (shorts, skirts). */
  bareFrom?: number;
  /** An elastic cuff wraps each ankle. */
  cuffed?: boolean;
}

interface TrouserOpt {
  ease: number;
  /** 0 follows the leg in to the ankle (skinny), 1 holds the knee's width (straight). */
  straight: number;
  hem: number;
  top?: number;
  /** Extra width growing toward the hem. */
  wide?: number;
  inEase?: number;
  /** The leg gathers into an elastic cuff over this height above the hem. */
  cuffIn?: number;
}

/** How far an elastic cuff stands off the ankle. */
const CUFF_EASE = 2.4;

/** Width of a trouser leg at a height, before ease. */
function legWidth(leg: Leg, y: number, o: TrouserOpt): [number, number] {
  const [c, h] = leg.at(Math.min(y, Y.ankle));
  const kneeH = leg.at(Y.knee)[1];
  const below = Math.max(0, (y - Y.knee) / (Y.ankle - Y.knee));
  const above = Math.max(0, Math.min(1, (y - 340) / (Y.knee - 340)));
  const hh = lerp(h, Math.max(h, kneeH * (1 - 0.12 * below)), o.straight * Math.min(1, above * 2)) + (o.wide ?? 0) * Math.max(0, (y - 360) / (o.hem - 360));
  return [c, hh];
}

/** Trouser legs: one outline from the waistband round both legs. */
function trousers(g: Geo, o: TrouserOpt): { d: string; legs: [string, string] } {
  const top = o.top ?? Y.belt - 4;
  const [lL, lR] = g.legs;
  const ys: number[] = [];
  for (let i = 0; i <= 10; i++) ys.push(336 + ((o.hem - 336) * i) / 10);
  if (o.cuffIn) ys.splice(ys.length - 1, 0, o.hem - o.cuffIn, o.hem - o.cuffIn * 0.4);
  // Into a cuff the cloth stays full until just above it, then pulls in hard.
  const pull = (y: number) => (o.cuffIn ? Math.max(0, (y - o.hem + o.cuffIn) / o.cuffIn) ** 2 : 0);
  const half = (leg: Leg, y: number, ease: number) => {
    const [c, h] = legWidth(leg, y, o);
    return [c, lerp(h + ease, leg.at(Math.min(y, Y.ankle))[1] + CUFF_EASE, pull(y))];
  };
  const outerOf = (leg: Leg) => ys.map((y): P => { const [c, h] = half(leg, y, o.ease); return [c + leg.o * h, y]; });
  const innerOf = (leg: Leg) => ys.map((y): P => { const [c, h] = half(leg, y, o.inEase ?? o.ease * 0.6); return [c - leg.o * h, y]; });
  const hipR = (y: number) => 100 + g.torso(y) + o.ease * 0.7;
  const oL = outerOf(lL);
  const iL = innerOf(lL);
  const oR = outerOf(lR);
  const iR = innerOf(lR);
  const crotch: P = [100, Math.min(iL[1][1], 352)];
  const d =
    `M${pt([200 - hipR(top), top])}` +
    through([[200 - hipR(top), top], [200 - hipR(312), 312], [200 - hipR(Y.hip), Y.hip], ...oL]) +
    ` L${pt(iL[iL.length - 1])}` +
    through([...iL.slice().reverse().slice(0, -1), crotch]) +
    through([crotch, ...iR.slice(1)]) +
    ` L${pt(oR[oR.length - 1])}` +
    through([...oR.slice().reverse(), [hipR(Y.hip), Y.hip], [hipR(312), 312], [hipR(top), top]]) +
    " Z";
  const legOutline = (ou: P[], inn: P[]) => `M${pt(ou[0])}${through(ou)} L${pt(inn[inn.length - 1])}${through(inn.slice().reverse())} Z`;
  return { d, legs: [legOutline(oL, iL), legOutline(oR, iR)] };
}

/** Waistband with belt loops and a button or a belt, across the top of the trousers. */
function waistband(g: Geo, ink: Ink, ease: number, stitch: string, fasten: "button" | "belt" | "draw" | "none", belt = "#5A3A26"): string {
  const top = Y.belt - 4;
  const bot = Y.belt + 5;
  const xr = (y: number) => 100 + g.torso(y) + ease * 0.7 + 0.3;
  const d = `M${f2(200 - xr(top))} ${top} L${f2(xr(top))} ${top} L${f2(xr(bot))} ${bot} Q100 ${bot + 1.2} ${f2(200 - xr(bot))} ${bot} Z`;
  let loops = "";
  if (fasten !== "draw") {
    for (const x of [-0.92, -0.55, 0.55, 0.92]) {
      const px = 100 + x * (xr(top) - 100);
      loops += `<rect x="${f2(px - 1.3)}" y="${top - 0.6}" width="2.6" height="${bot - top + 1.8}" rx=".6" fill="${shade(ink.C, -0.06)}"/>`;
    }
  }
  const beltSvg = fasten === "belt"
    ? path(`M${f2(200 - xr(top + 1.4))} ${top + 1.4} L${f2(xr(top + 1.4))} ${top + 1.4} L${f2(xr(bot - 1.4))} ${bot - 1.4} L${f2(200 - xr(bot - 1.4))} ${bot - 1.4} Z`, belt) +
      `<rect x="95.6" y="${top + 0.4}" width="8.8" height="${bot - top - 0.8}" rx="1.2" fill="none" stroke="#C9B26A" stroke-width="1.3"/>` +
      line(`M100 ${top + 2} L100 ${bot - 2}`, "#C9B26A", 0.9)
    : "";
  return (
    path(d, ink.C) +
    stitchLine(`M${f2(200 - xr(top) + 1)} ${top + 1.6} L${f2(xr(top) - 1)} ${top + 1.6} M${f2(200 - xr(bot) + 1)} ${bot - 1.4} L${f2(xr(bot) - 1)} ${bot - 1.4}`, stitch, 0.6) +
    beltSvg + loops +
    (fasten === "button" ? dot(100, Y.belt + 0.5, 2.2, "#B8BEC6") + dot(99.4, Y.belt - 0.1, 0.9, "#ffffff", ` opacity=".8"`) : "") +
    (fasten === "draw"
      ? line(`M97 ${Y.belt + 1} Q95 ${Y.belt + 8} 96 ${Y.belt + 14} M103 ${Y.belt + 1} Q105 ${Y.belt + 8} 104 ${Y.belt + 14}`, CHALK, 1.4)
      : "")
  );
}

/** The shadow where the legs meet. */
const crotchShadow = (uid: string) => ao(uid, 100, 384, 5, 34, 0.5);

/** A skirt from the waist, flaring to `hem`, with pleats. */
function skirtSvg(g: Geo, ctx: BottomCtx, ink: Ink, hem: number, flare: number, pleats: number, tartan: boolean): string {
  const top = Y.belt - 4;
  const xr = (y: number) => {
    const k = Math.max(0, (y - 300) / (hem - 300));
    return 100 + g.torso(Math.min(y, 330)) + 2 + flare * k;
  };
  const ys = [top, 304, 316, 330, 350, 370, 390, 410, 430, 450, 470].filter((y) => y < hem);
  const right: P[] = ys.map((y) => [xr(y), y]);
  right.push([xr(hem), hem]);
  const left = mirror(right).reverse();
  // A hem that dips and rises over the pleats.
  let hemPath = "";
  const x1 = xr(hem);
  const n = pleats;
  for (let i = 0; i <= n; i++) {
    const x = x1 - ((2 * x1 - 200) * i) / n;
    hemPath += ` L${f2(x)} ${f2(hem + (i % 2 ? 1.6 : 0) + 2 * Math.sin((Math.PI * i) / n))}`;
  }
  const shape = `M${pt([200 - xr(top), top])} L${pt([xr(top), top])}${through(right)}${hemPath} L${pt(left[0])}${through(left)} Z`;
  const clip = `${ctx.uid}sk`;
  let detail = "";
  if (tartan) {
    const C = ink.C;
    const a = luminance(C) < 0.3 ? shade(C, 0.3) : shade(C, -0.35);
    const b = luminance(C) > 0.6 ? "#1E2A55" : "#F2C14E";
    let p = "";
    for (let x = 30; x < 170; x += 14) p += `<rect x="${x}" y="${top}" width="5" height="${hem - top + 6}" fill="${a}" opacity=".5"/>`;
    for (let y = top + 6; y < hem + 6; y += 14) p += `<rect x="30" y="${y}" width="140" height="5" fill="${a}" opacity=".5"/>`;
    for (let x = 36; x < 170; x += 28) p += `<rect x="${x}" y="${top}" width="1" height="${hem - top + 6}" fill="${b}" opacity=".7"/>`;
    for (let y = top + 12; y < hem + 6; y += 28) p += `<rect x="30" y="${y}" width="140" height="1" fill="${b}" opacity=".7"/>`;
    detail += p;
  }
  // Pleats: each a shadowed fold opening toward the hem.
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const xt = 200 - xr(top + 8) + (2 * xr(top + 8) - 200) * t;
    const xb = 200 - x1 + (2 * x1 - 200) * t;
    detail += path(`M${f2(xt)} ${top + 8} L${f2(xb)} ${hem + 2} L${f2(xb + 3.2)} ${hem + 2} Z`, SHADOW, ` opacity=".16"`);
    detail += line(`M${f2(xt - 0.6)} ${top + 8} L${f2(xb - 1.2)} ${hem + 1}`, mix(ink.C, "#ffffff", 0.5), 0.6, ` opacity=".35"`);
  }
  return (
    clipOf(clip, shape) + path(shape, ink.C) + path(shape, `url(#${ctx.sh.torso})`) +
    `<g clip-path="url(#${clip})">${detail}${ao(ctx.uid, 100, top + 6, 40, 8, 0.25)}</g>`
  );
}

export function bottomSvg(style: string, ctx: BottomCtx): BottomParts {
  const { g, C, uid } = ctx;
  const ink = inkOf(C);
  const stitchGold = mix(C, GOLD, 0.55);
  // A loose top's hem throws a soft shadow on the trousers just under it.
  // The hem is in the torso's units; the trousers are drawn in the legs'.
  const hemShade = (() => {
    if (ctx.topHem === undefined) return "";
    const y = FIT.belt + (torsoY(ctx.topHem) - torsoY(FIT.belt)) / FIT.legs;
    return ao(uid, 100, y + 2, g.torso(Math.min(ctx.topHem, 330)) + 6, 7, 0.42);
  })();
  const legsFill = (t: { d: string; legs: [string, string] }, detail: string, fill = C) =>
    clipOf(`${uid}bt`, t.d) +
    path(t.d, fill) +
    path(t.legs[0], `url(#${ctx.sh.legL})`) +
    path(t.legs[1], `url(#${ctx.sh.legR})`) +
    `<g clip-path="url(#${uid}bt)">${detail}${crotchShadow(uid)}${hemShade}</g>`;

  /** Side seams, knee creases and folds stacked at the ankle, for any trousers. */
  const folds = (o: TrouserOpt, k = 1, seams = true): string => {
    let s = "";
    for (const leg of g.legs) {
      if (seams) {
        const pts: P[] = [];
        for (let y = 330; y <= o.hem - 6; y += 18) {
          const [c, h] = legWidth(leg, y, o);
          pts.push([c + leg.o * (h + o.ease - 1.2), y]);
        }
        s += line(curve(pts), ink.E, 0.7, ` opacity=".45"`);
      }
      const [kc, kh] = legWidth(leg, Y.knee, o);
      s += crease([[kc - kh, Y.knee + 4], [kc, Y.knee + 1], [kc + kh * 0.8, Y.knee + 5]], 1.8 * k, ink.D, ink.Lt, 0.26);
      s += crease([[kc - kh * 0.6, Y.knee - 12], [kc + leg.o * 2, Y.knee - 16], [kc + kh * 0.7, Y.knee - 11]], 1.5 * k, ink.D, ink.Lt, 0.18);
      if (o.hem > 470) {
        const [ac, ah] = legWidth(leg, o.hem - 6, o);
        for (const [dy, kk] of [[-16, 0.8], [-7, 1]] as const) {
          s += crease([[ac - ah - o.ease, o.hem + dy], [ac, o.hem + dy - 3], [ac + ah + o.ease, o.hem + dy + 1]], 1.9 * kk * k, ink.D, ink.Lt, 0.28);
        }
      }
    }
    return s;
  };

  const jeansDetail = (o: TrouserOpt, ripped: boolean): string => {
    let s = folds(o);
    for (const leg of g.legs) {
      for (const [dy, len, k] of [[0, 13, 1], [6, 11, 0.85], [12, 9, 0.7]] as const) {
        const x0 = 100 + leg.o * 3;
        s += crease([[x0, 346 + dy], [x0 + leg.o * len * 0.55, 343 + dy], [x0 + leg.o * len, 338 + dy * 0.9]], 1.6 * k, ink.Lt, ink.D, 0.3);
      }
      if (ripped) {
        const [kc, kh] = legWidth(leg, Y.knee - 6, o);
        const holeD = `M${f2(kc - kh * 0.6)} ${Y.knee - 12} Q${f2(kc)} ${Y.knee - 15} ${f2(kc + kh * 0.6)} ${Y.knee - 12} Q${f2(kc + kh * 0.7)} ${Y.knee - 4} ${f2(kc + kh * 0.5)} ${Y.knee + 2} Q${f2(kc)} ${Y.knee + 4} ${f2(kc - kh * 0.5)} ${Y.knee + 2} Q${f2(kc - kh * 0.7)} ${Y.knee - 4} ${f2(kc - kh * 0.6)} ${Y.knee - 12} Z`;
        let threads = "";
        for (let y = Y.knee - 10; y < Y.knee + 2; y += 3) threads += `M${f2(kc - kh * 0.55)} ${y} Q${f2(kc)} ${y + 1.2} ${f2(kc + kh * 0.55)} ${y} `;
        s += path(holeD, ctx.skin) + path(holeD, "#7a2e1c", ` opacity=".12"`) + line(threads, CHALK, 1, ` opacity=".9"`);
        s += line(`M${f2(kc - kh * 0.4)} 372 l${f2(kh * 0.5)} 1 M${f2(kc - kh * 0.2)} 376 l${f2(kh * 0.4)} 0.6`, CHALK, 0.8, ` opacity=".7"`);
      }
    }
    const pocket = (o2: number) =>
      line(`M${100 + o2 * 30} ${Y.belt + 4} Q${100 + o2 * 32} ${Y.belt + 18} ${f2(100 + o2 * (g.torso(318) + 2.4))} ${Y.belt + 22}`, ink.D, 1.4, ` opacity=".55"`) +
      stitchLine(`M${100 + o2 * 28.6} ${Y.belt + 5} Q${100 + o2 * 30.4} ${Y.belt + 17} ${f2(100 + o2 * (g.torso(318) + 1))} ${Y.belt + 20.6}`, stitchGold) +
      dot(100 + o2 * 30.4, Y.belt + 5, 1, "#D6B25E");
    s += pocket(-1) + pocket(1);
    s += stitchLine(`M104.5 ${Y.belt + 5} L104.5 ${Y.belt + 32} Q104.5 ${Y.belt + 40} 100 ${Y.belt + 43}`, stitchGold, 0.75, 0.65) +
      line(`M100 ${Y.belt + 5} L100 ${Y.belt + 42}`, ink.D, 0.9, ` opacity=".5"`);
    return s;
  };

  switch (style) {
    case "chinos":
    case "trousers":
    case "cargos":
    case "wideleg": {
      const o: TrouserOpt =
        style === "chinos" ? { ease: 3, straight: 0.8, hem: 488 }
        : style === "trousers" ? { ease: 3.6, straight: 1, hem: 498 }
        : style === "cargos" ? { ease: 5, straight: 1, hem: 498, wide: 1.5 }
        : { ease: 5, straight: 1, hem: 514, wide: 14, top: Y.belt - 10 };
      const t = trousers(g, o);
      let s = folds(o, style === "trousers" ? 0.6 : 1);
      if (style === "trousers" || style === "wideleg") {
        // A pressed crease down the front of each leg.
        for (const leg of g.legs) {
          const [c1] = legWidth(leg, 330, o);
          const [c2] = legWidth(leg, o.hem, o);
          s += line(`M${f2(c1 - leg.o * 2)} 332 L${f2(c2 - leg.o * 1)} ${o.hem - 2}`, mix(C, "#ffffff", 0.45), 0.8, ` opacity=".55"`);
          s += line(`M${f2(c1 - leg.o * 2 + 1)} 332 L${f2(c2 - leg.o * 1 + 1)} ${o.hem - 2}`, ink.D, 0.7, ` opacity=".25"`);
        }
      }
      if (style === "cargos") {
        for (const leg of g.legs) {
          const [c, h] = legWidth(leg, 384, o);
          const x = c + leg.o * (h * 0.3);
          s += path(`M${f2(x - 9)} 376 L${f2(x + 9)} 376 L${f2(x + 9)} 404 Q${f2(x)} 407 ${f2(x - 9)} 404 Z`, shade(C, 0.04)) +
            path(`M${f2(x - 9.6)} 372 L${f2(x + 9.6)} 372 L${f2(x + 9.6)} 381 L${f2(x - 9.6)} 381 Z`, shade(C, 0.07)) +
            line(`M${f2(x - 9.6)} 381.4 L${f2(x + 9.6)} 381.4`, SHADOW, 1, ` opacity=".25"`) +
            stitchLine(`M${f2(x - 8)} 378 L${f2(x - 8)} 402 M${f2(x + 8)} 378 L${f2(x + 8)} 402`, ink.E, 0.5, 0.5) +
            dot(x, 377, 1.1, mix(C, SHADOW, 0.4));
        }
      }
      // Slanted side pockets.
      s += line(`M${f2(100 - g.torso(306) - 1)} ${Y.belt + 6} L${f2(100 - g.torso(306) + 9)} ${Y.belt + 22} M${f2(100 + g.torso(306) + 1)} ${Y.belt + 6} L${f2(100 + g.torso(306) - 9)} ${Y.belt + 22}`, ink.D, 1.2, ` opacity=".5"`);
      s += line(`M100 ${Y.belt + 5} L100 ${Y.belt + 40}`, ink.D, 0.9, ` opacity=".45"`) + stitchLine(`M103.8 ${Y.belt + 5} L103.8 ${Y.belt + 32} Q103.8 ${Y.belt + 39} 100 ${Y.belt + 41}`, ink.E, 0.6, 0.5);
      if (style === "chinos") {
        // A turned-up cuff.
        for (const leg of g.legs) {
          const [c, h] = legWidth(leg, o.hem - 3, o);
          s += path(`M${f2(c - h - o.ease - 0.6)} ${o.hem - 7} L${f2(c + h + o.ease + 0.6)} ${o.hem - 7} L${f2(c + h + o.ease + 0.6)} ${o.hem + 0.4} L${f2(c - h - o.ease - 0.6)} ${o.hem + 0.4} Z`, shade(C, 0.05)) +
            line(`M${f2(c - h - o.ease)} ${o.hem - 7} L${f2(c + h + o.ease)} ${o.hem - 7}`, SHADOW, 1, ` opacity=".25"`);
        }
      }
      const belt = style === "trousers" ? "#2B2420" : style === "chinos" ? "#6B4429" : "";
      return {
        legs: legsFill(t, s),
        waist: waistband(g, ink, o.ease, ink.E, belt ? "belt" : "button", belt || undefined),
        hem: o.hem,
      };
    }

    case "joggers": {
      const o: TrouserOpt = { ease: 5.4, straight: 0.4, hem: 488, cuffIn: 11 };
      const t = trousers(g, o);
      // Down to the shoe's collar, which covers the cuff's lower edge.
      const cuffEnd = 499.5;
      let s = folds(o, 1.1, false);
      let cuffs = "";
      g.legs.forEach((leg, i) => {
        const [c, h] = legWidth(leg, o.hem - o.cuffIn!, o);
        // The cloth gathers into the cuff in short pleats.
        for (const k of [-0.75, 0, 0.75]) {
          s += crease([[c + k * (h + 3), o.hem - 13], [c + k * (h + 1.5), o.hem - 7], [c + k * (h * 0.45 + 1), o.hem]], 1.7, ink.D, ink.Lt, 0.3);
        }
        s += line(`M${f2(c + leg.o * (h + 3.6))} 320 L${f2(c + leg.o * (h + 4.4))} ${o.hem - 14}`, ink.E, 0.8, ` opacity=".35"`);
        // A ribbed elastic cuff, snug round the ankle and round like it.
        const y0 = o.hem - 1;
        const w0 = leg.at(y0)[1] + CUFF_EASE;
        const w1 = leg.at(cuffEnd)[1] + CUFF_EASE;
        const d = `M${f2(c - w0)} ${y0} Q${f2(c)} ${y0 - 1.4} ${f2(c + w0)} ${y0} L${f2(c + w1)} ${cuffEnd} Q${f2(c)} ${cuffEnd + 1.6} ${f2(c - w1)} ${cuffEnd} Z`;
        let ribs = "";
        for (let k = -3; k <= 3; k++) ribs += `M${f2(c + (k * w0) / 3.7)} ${y0 + 0.8} L${f2(c + (k * w1) / 3.7)} ${cuffEnd - 0.6} `;
        cuffs += shaded(d, shade(C, -0.04), i === 0 ? ctx.sh.legL : ctx.sh.legR) +
          line(ribs, ink.E, 0.5, ` opacity=".5"`) +
          // The gathered cloth hangs over the cuff's top and shades it.
          line(`M${f2(c - w0 + 1)} ${y0 + 0.9} Q${f2(c)} ${y0 - 0.2} ${f2(c + w0 - 1)} ${y0 + 0.9}`, SHADOW, 1.8, ` opacity=".22"`);
      });
      return { legs: legsFill(t, s) + cuffs, waist: waistband(g, ink, o.ease, ink.E, "draw"), hem: cuffEnd, cuffed: true };
    }

    case "shorts": {
      const o: TrouserOpt = { ease: 5, straight: 1, hem: 396, wide: 2 };
      const t = trousers(g, o);
      let s = "";
      for (const leg of g.legs) {
        const [c, h] = legWidth(leg, o.hem, o);
        s += line(`M${f2(c - h - o.ease)} ${o.hem - 6} L${f2(c + h + o.ease)} ${o.hem - 6}`, ink.E, 0.8, ` opacity=".5" stroke-dasharray="1.4 1.2"`);
        s += crease([[c - h, 372], [c, 366], [c + h * 0.6, 360]], 1.8, ink.D, ink.Lt, 0.24);
      }
      s += line(`M${f2(100 - g.torso(306) - 1)} ${Y.belt + 6} L${f2(100 - g.torso(306) + 9)} ${Y.belt + 22} M${f2(100 + g.torso(306) + 1)} ${Y.belt + 6} L${f2(100 + g.torso(306) - 9)} ${Y.belt + 22}`, ink.D, 1.2, ` opacity=".5"`);
      s += line(`M100 ${Y.belt + 5} L100 ${Y.belt + 38}`, ink.D, 0.9, ` opacity=".45"`);
      return { legs: legsFill(t, s), waist: waistband(g, ink, o.ease, ink.E, "button"), hem: o.hem, bareFrom: o.hem };
    }

    case "leggings": {
      const o: TrouserOpt = { ease: 0.6, straight: 0, hem: 490, inEase: 0.4 };
      const t = trousers(g, o);
      let s = "";
      for (const leg of g.legs) {
        const [kc] = legWidth(leg, Y.knee, o);
        s += ell(kc - leg.o * 3, Y.knee - 30, 3, 40, "#ffffff", ` opacity=".1"`);
      }
      return { legs: legsFill(t, s), waist: waistband(g, ink, 0.6, ink.E, "none"), hem: o.hem };
    }

    case "pleated":
    case "plaidskirt":
    case "midi": {
      const hem = style === "midi" ? 462 : 386;
      const s = skirtSvg(g, ctx, ink, hem, style === "midi" ? 22 : 16, style === "midi" ? 7 : 10, style === "plaidskirt");
      return { legs: s, waist: waistband(g, ink, 2, ink.E, "none"), hem, bareFrom: hem };
    }

    case "ripped":
    case "jeans":
    default: {
      const ripped = style === "ripped";
      const o: TrouserOpt = ripped ? { ease: 1.8, straight: 0.3, hem: 494 } : { ease: 2.8, straight: 0.75, hem: 497 };
      const t = trousers(g, o);
      return {
        legs: legsFill(t, jeansDetail(o, ripped)),
        waist: waistband(g, ink, o.ease, stitchGold, "button"),
        hem: o.hem,
      };
    }
  }
}

/* ------------------------------------------------------------------- bags */

export interface BagParts {
  /** Behind the body. */
  back: string;
  /** Over the top, under the arms. */
  front: string;
  /** Held in the hand on the viewer's left, drawn before the hand. */
  hand: string;
  /** Held in the hand on the viewer's right. */
  handR: string;
  /**
   * The same thing carried in the viewer's-left hand instead, for when a pose
   * takes the right hand and the left still hangs free.
   */
  altL?: string;
}

export function bagSvg(style: string, C: string, g: Geo): BagParts {
  const strap = shade(C, -0.18);
  const none = { back: "", front: "", hand: "", handR: "" };
  switch (style) {
    case "backpack": {
      // The pack sits behind; its straps come over the shoulders.
      const xo = Math.max(g.b.sh - 4, 50);
      const strapPath = (o: number) => {
        const top: P = [100 + o * 26, 156];
        const mid: P = [100 + o * 32, 214];
        const bot: P = [100 + o * (g.torso(270) - 3), 268];
        return `M${pt(top)} Q${pt([100 + o * 34, 170])} ${pt(mid)} L${pt(bot)}`;
      };
      return {
        back:
          path(`M${100 - xo} 168 Q${100 - xo} 152 ${100 - xo + 14} 150 L${100 + xo - 14} 150 Q${100 + xo} 152 ${100 + xo} 168 L${100 + xo + 2} 290 Q100 298 ${100 - xo - 2} 290 Z`, C) +
          path(`M${100 + xo - 16} 152 Q${100 + xo} 154 ${100 + xo} 170 L${100 + xo + 2} 290 L${100 + xo - 8} 291 Z`, SHADOW, ` opacity=".2"`) +
          line(`M${100 - 14} 150 Q100 142 ${100 + 14} 150`, strap, 3),
        front:
          line(strapPath(-1), strap, 6.4) + line(strapPath(1), strap, 6.4) +
          line(strapPath(-1), mix(strap, "#ffffff", 0.25), 1, ` opacity=".5" stroke-dasharray="1.4 1.2"`) +
          line(strapPath(1), mix(strap, "#ffffff", 0.25), 1, ` opacity=".5" stroke-dasharray="1.4 1.2"`) +
          `<rect x="${100 - 34.6}" y="212" width="7.4" height="5" rx="1.2" fill="#2B2D35"/><rect x="${100 + 27.2}" y="212" width="7.4" height="5" rx="1.2" fill="#2B2D35"/>`,
        hand: "",
        handR: "",
      };
    }
    case "tote": {
      // A canvas tote carried by its handles in the viewer's-right hand, or
      // the left one. The bag is the same either way: its shadow side stays
      // away from the light.
      const tote = (a: Arm) => {
        const [wx, wy] = a.wrist;
        const x = wx + 3 * a.o;
        const top = wy + 22;
        const bag = `M${f2(x - 15)} ${top} L${f2(x + 15)} ${top} L${f2(x + 18)} ${top + 40} Q${f2(x)} ${top + 43} ${f2(x - 18)} ${top + 40} Z`;
        return (
          line(`M${f2(x - 9)} ${top + 1} C${f2(x - 10)} ${top - 14} ${f2(x - 3)} ${wy + 8} ${f2(wx)} ${wy + 12}`, strap, 2.6) +
          line(`M${f2(x + 9)} ${top + 1} C${f2(x + 10)} ${top - 14} ${f2(x + 3)} ${wy + 8} ${f2(wx)} ${wy + 12}`, strap, 2.6) +
          path(bag, C) +
          path(`M${f2(x + 5)} ${top} L${f2(x + 15)} ${top} L${f2(x + 18)} ${top + 40} L${f2(x + 7)} ${top + 42} Z`, SHADOW, ` opacity=".12"`) +
          line(`M${f2(x - 15)} ${top + 2} L${f2(x + 15)} ${top + 2}`, mix(C, SHADOW, 0.3), 1, ` opacity=".5"`) +
          // An open book printed on the canvas.
          path(`M${f2(x - 8)} ${top + 16} Q${f2(x - 4)} ${top + 13} ${f2(x)} ${top + 16} Q${f2(x + 4)} ${top + 13} ${f2(x + 8)} ${top + 16} L${f2(x + 8)} ${top + 28} Q${f2(x + 4)} ${top + 25} ${f2(x)} ${top + 28} Q${f2(x - 4)} ${top + 25} ${f2(x - 8)} ${top + 28} Z`, printOn(C)) +
          line(`M${f2(x)} ${top + 16} L${f2(x)} ${top + 28}`, C, 0.8)
        );
      };
      return { ...none, handR: tote(g.arms[1]), altL: tote(g.arms[0]) };
    }
    case "crossbody": {
      // Strap from the viewer's right shoulder across to a small bag at the left hip.
      const bx = 100 - g.torso(300) + 4;
      return {
        ...none,
        front:
          line(`M128 164 C118 200 92 246 ${bx + 6} 290`, strap, 3.8) +
          stitchLine(`M128 164 C118 200 92 246 ${bx + 6} 290`, mix(strap, "#ffffff", 0.25), 0.8, 0.5) +
          `<rect x="${bx - 12}" y="288" width="26" height="20" rx="5" fill="${C}"/>` +
          path(`M${bx - 12} 293 Q${bx - 12} 288 ${bx - 7} 288 L${bx + 9} 288 Q${bx + 14} 288 ${bx + 14} 293 L${bx + 14} 299 Q${bx + 1} 303 ${bx - 12} 299 Z`, shade(C, 0.08)) +
          dot(bx + 1, 299.6, 1.5, "#C9B26A") +
          path(`M${bx + 6} 290 L${bx + 14} 293 L${bx + 14} 308 L${bx + 8} 308 Z`, SHADOW, ` opacity=".12"`),
      };
    }
    case "books": {
      // A stack of books held against the side by the viewer's-left hand,
      // covers to the front, the hand round their outer edge.
      const a = g.arms[0];
      const [wx, wy] = a.wrist;
      const cx = wx + 12;
      const cy = wy + 24;
      const cols = [C, "#2F4C80", "#E8B73A"];
      let books = "";
      cols.forEach((c, k) => {
        const dx = (2 - k) * 2.2;
        const dy = (2 - k) * -1.6;
        books +=
          `<rect x="${f2(cx - 13 + dx)}" y="${f2(cy - 17 + dy)}" width="26" height="34" rx="1.6" fill="${c}"/>` +
          `<rect x="${f2(cx - 13 + dx)}" y="${f2(cy - 17 + dy)}" width="3" height="34" rx="1" fill="${mix(c, SHADOW, 0.3)}"/>` +
          (k === 2 ? "" : `<rect x="${f2(cx + 12.4 + dx)}" y="${f2(cy - 16 + dy)}" width="1.6" height="32" fill="#F4EEDD"/>`);
      });
      const top = cols[2];
      books +=
        `<rect x="${f2(cx - 6)}" y="${f2(cy - 8)}" width="14" height="5" rx="1" fill="${mix(top, "#ffffff", 0.45)}"/>` +
        line(`M${f2(cx - 5)} ${f2(cy + 2)} h12 M${f2(cx - 5)} ${f2(cy + 5)} h9`, mix(top, SHADOW, 0.35), 0.9, ` opacity=".6"`);
      return { ...none, hand: `<g transform="rotate(-4 ${f2(cx)} ${f2(cy)})">${books}</g>` };
    }
    default:
      return none;
  }
}
