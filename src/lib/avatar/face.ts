/**
 * Facial features: eyes, brows, nose and mouth.
 *
 * Drawn in the avatar's 200-unit box with the eyes centred on (82, 96) and
 * (118, 96). Proportions follow a real face more than a sticker: almond eyes
 * a fifth of the face wide with the iris tucked under the upper lid, a lash
 * line that swells toward the outer corner, a nose drawn by its shadows and
 * nostrils rather than an outline, and lips with an upper and a lower lip
 * instead of a single curved stroke.
 *
 * Every colour is derived from the skin, hair or iris colour passed in, so
 * one drawing works for every combination.
 */

import { luminance, mix, shade, skinShadow } from "./color";
import {
  cubic, dot, ell, f2, fillRect, line, linear, path, pt, quad, radial, smooth, soft, taper, type P,
} from "./svg";
import { heartPath, sparklePath } from "./wear";

export const EYE_Y = 96;
export const EYE_X = { L: 82, R: 118 } as const;

/* ------------------------------------------------------------------- eyes */

export interface EyeOut {
  defs: string;
  body: string;
  /** Open eyes that can blink; closed or heart eyes cannot. */
  blinks: boolean;
}

interface EyeShape {
  /** Half the width of the eye opening. */
  w: number;
  /** Height of the upper lid's control points above the eye line. */
  up: number;
  /** Depth of the lower lid's control points below it. */
  low: number;
  /** How far the outer corner lifts above the inner one. */
  tilt: number;
  /** Iris radius. */
  r: number;
  /** Iris offset. `ix` is the same for both eyes, so they look one way. */
  ix?: number;
  iy?: number;
  /** How far the upper lid has come down over the eye: 0 open, 1 shut. */
  lid?: number;
  /** A crease above the lid. Off for monolids. */
  crease?: boolean;
  /** Weight of the lash line at its heaviest. */
  liner: number;
  /** A flick of liner past the outer corner. */
  wing?: number;
  /** Separate lashes along the outer half of the lid. */
  lashes?: boolean;
  /** A star for the catchlight. */
  star?: boolean;
  /** Monolid: the lid fold rests on the lash line. */
  fold?: boolean;
}

const CLASSIC: EyeShape = { w: 9.3, up: 7.9, low: 5.9, tilt: 0.9, r: 5.45, lid: 0.12, crease: true, liner: 2.1 };
const BIG: EyeShape = { w: 9.9, up: 10.2, low: 7.6, tilt: 0.5, r: 6.5, crease: true, liner: 2.2 };

const EYE_SHAPES: Record<string, EyeShape> = {
  classic: CLASSIC,
  almond: { w: 10.1, up: 6.9, low: 4.7, tilt: 2.7, r: 5.05, crease: true, liner: 2.3, wing: 2.4 },
  big: BIG,
  starry: { ...BIG, star: true },
  sleepy: { ...CLASSIC, lid: 0.46, liner: 2.3 },
  glance: { ...CLASSIC, ix: 3, lid: 0.24 },
  lashes: { ...CLASSIC, liner: 2.6, wing: 1.6, lashes: true },
  focused: { w: 9.8, up: 6.4, low: 4.6, tilt: -0.2, r: 5.1, lid: 0.14, crease: true, liner: 2.5 },
  monolid: { w: 10.2, up: 6.3, low: 4.3, tilt: 1.7, r: 4.95, fold: true, liner: 2.4 },
};

/** The corners and lid curves of one eye. `o` points to the outer corner. */
function eyeGeo(s: EyeShape, cx: number, cy: number, o: number) {
  const I: P = [cx - o * s.w, cy + 0.9 + s.tilt * 0.35];
  const O: P = [cx + o * s.w, cy - s.tilt * 0.65];
  const u1: P = [cx - o * s.w * 0.42, cy - s.up];
  const u2: P = [cx + o * s.w * 0.5, cy - s.up * 0.97 - s.tilt * 0.3];
  const l1: P = [cx + o * s.w * 0.42, cy + s.low];
  const l2: P = [cx - o * s.w * 0.44, cy + s.low * 0.94];
  return {
    I, O, u1, u2, l1, l2,
    upper: cubic(I, u1, u2, O),
    lower: cubic(O, l1, l2, I),
    sclera: `M${pt(I)} C${pt(u1)} ${pt(u2)} ${pt(O)} C${pt(l1)} ${pt(l2)} ${pt(I)} Z`,
  };
}

interface EyeInk {
  iris: string;
  skin: string;
  /** Lash line and pupil. */
  ink: string;
}

/** The iris: lit from below the pupil, darker toward its rim, with a catchlight. */
function irisSvg(x: number, y: number, r: number, star: boolean, gid: string, c: EyeInk): { def: string; body: string } {
  const def = radial(gid, x, y + r * 0.42, r * 1.22, [
    [0, shade(c.iris, 0.45)], [0.42, c.iris], [0.82, shade(c.iris, -0.3)], [1, shade(c.iris, -0.5)],
  ]);
  const catchlight = star
    ? path(sparklePath(f2(x - r * 0.3), f2(y - r * 0.34), f2(r * 0.6)), "#ffffff")
    : ell(x - r * 0.33, y - r * 0.4, r * 0.3, r * 0.26, "#ffffff");
  const body =
    `<g class="pfa-iris">` +
    dot(x, y, r, `url(#${gid})`) +
    `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(r - 0.45)}" fill="none" stroke="${shade(c.iris, -0.55)}" stroke-width=".9" opacity=".8"/>` +
    dot(x, y, r * 0.44, "#120b09") +
    catchlight +
    dot(x + r * 0.34, y + r * 0.36, r * 0.12, "#ffffff", ` opacity=".75"`) +
    `</g>`;
  return { def, body };
}

/**
 * The lash line along the upper lid: hairline-thin at the inner corner,
 * heaviest toward the outer one, with an optional wing past it.
 */
function lashLine(upper: (t: number) => P, s: EyeShape, O: P, o: number, ink: string): string {
  const heavy = (t: number) => s.liner * (0.3 + 0.7 * smooth(0, 0.75, t)) * (1 - 0.25 * smooth(0.9, 1, t));
  let out = path(taper(upper, heavy, 18), ink);
  if (s.wing) {
    const from = upper(0.86);
    out += path(taper(quad(from, [O[0] + o * s.wing * 0.55, O[1] - s.wing * 0.12], [O[0] + o * s.wing, O[1] - s.wing * 0.62]), (t) => s.liner * 0.85 * (1 - t), 8), ink);
  }
  if (s.lashes) {
    for (const t of [0.6, 0.72, 0.84, 0.95]) {
      const [x, y] = upper(t);
      const [x2, y2] = upper(Math.min(1, t + 0.02));
      const len = 2.4 + (t - 0.6) * 4;
      // Out along the lid's normal, swept toward the outer corner.
      const dx = x2 - x;
      const dy = y2 - y;
      const n = Math.hypot(dx, dy) || 1;
      const nx = (dy / n) * o * -1;
      const ny = -Math.abs(dx / n);
      const tip: P = [x + (nx * 0.7 + o * 0.75) * len, y + (ny * 0.85 - 0.15) * len];
      const mid: P = [x + nx * 0.45 * len, y + ny * 0.8 * len];
      out += path(taper(quad([x, y], mid, tip), (k) => 1.15 * (1 - k * 0.9), 6), ink);
    }
  }
  return out;
}

/**
 * `lidTint` is the id of a unit radial gradient in the eyeshadow colour, when
 * eyeshadow is worn: a soft wash over the lid, under the eye itself.
 */
export function eyeSvg(style: string, side: "L" | "R", iris: string, skin: string, ink: string, uid: string, lidTint?: string): EyeOut {
  const cx = EYE_X[side];
  const cy = EYE_Y;
  const o = side === "L" ? -1 : 1;
  const c: EyeInk = { iris, skin, ink };
  const crease = skinShadow(skin, 0.5);
  const lowerInk = mix(ink, skinShadow(skin, 0.4), 0.55);
  const wash = lidTint ? soft(lidTint, cx + o * 1.4, cy - 5.4, 11.8, 6.6) : "";

  if (style === "happy" || style === "closed") return { defs: "", body: wash + shutEye(style, cx, cy, o, c), blinks: false };
  if (style === "wink") {
    return side === "L"
      ? eyeSvg("classic", side, iris, skin, ink, uid, lidTint)
      : { defs: "", body: wash + shutEye("happy", cx, cy, o, c), blinks: false };
  }
  if (style === "hearts") {
    const gid = `${uid}hh${side}`;
    return {
      defs: radial(gid, cx - 2, cy - 3, 11, [[0, "#FF7A9A"], [0.6, "#FF3B6B"], [1, "#D81E50"]]),
      body:
        path(heartPath(cx, cy, 9.2), `url(#${gid})`) +
        ell(cx - 3.4, cy - 3.6, 2.3, 1.5, "#ffffff", ` opacity=".8" transform="rotate(-24 ${cx - 3.4} ${cy - 3.6})"`),
      blinks: false,
    };
  }

  const s = EYE_SHAPES[style] ?? CLASSIC;
  const g = eyeGeo(s, cx, cy, o);
  const clip = `${uid}e${side}`;
  const sclId = `${uid}s${side}`;
  const lidId = `${uid}l${side}`;
  const ir = irisSvg(cx + (s.ix ?? 0) + o * 0.15, cy + (s.iy ?? 0.35), s.r, !!s.star, `${uid}i${side}`, c);

  // The white of the eye is a ball: brightest in the middle, cooler at its
  // rim, and in the shadow of the upper lid along its top.
  const defs =
    `<clipPath id="${clip}"><path d="${g.sclera}"/></clipPath>` +
    ir.def +
    radial(sclId, cx, cy, s.w * 1.15, [[0, "#FFFFFF"], [0.55, "#FBF8F8"], [1, "#DCD2DA"]]) +
    linear(lidId, 0, cy - s.up * 0.8, 0, cy + 0.6, [[0, skinShadow(skin, 0.6), 0.55], [1, skinShadow(skin, 0.6), 0]]);

  let inside = ir.body + fillRect(cx - 14, cy - 16, 28, 16, `url(#${lidId})`);
  let lidCurve = g.upper;
  if (s.lid) {
    // A heavy lid: skin comes down over the top of the eye and the lash line
    // follows its lower edge.
    const k = s.lid * (s.up + s.low * 0.6);
    const a: P = [g.u1[0], g.u1[1] + k];
    const b: P = [g.u2[0], g.u2[1] + k * 0.92];
    inside += path(`M${pt(g.I)} C${pt(a)} ${pt(b)} ${pt(g.O)} L${f2(g.O[0])} ${cy - 18} L${f2(g.I[0])} ${cy - 18} Z`, skin);
    inside += path(`M${pt(g.I)} C${pt(a)} ${pt(b)} ${pt(g.O)} L${f2(g.O[0])} ${cy - 18} L${f2(g.I[0])} ${cy - 18} Z`, skinShadow(skin, 0.3), ` opacity=".35"`);
    lidCurve = cubic(g.I, a, b, g.O);
  }

  let body =
    wash +
    path(g.sclera, `url(#${sclId})`) +
    `<g clip-path="url(#${clip})">${inside}</g>` +
    // Lower lid: a soft line under the outer two thirds.
    path(taper(g.lower, (t) => 0.95 * (1 - smooth(0.25, 0.8, t)), 12), lowerInk, ` opacity=".55"`) +
    lashLine(lidCurve, s, g.O, o, ink);

  if (s.lid) {
    // The rounded edge of the lid where the eye used to be.
    body += path(taper(g.upper, (t) => 1.1 * Math.sin(Math.PI * t), 14), crease, ` opacity=".45"`);
  }
  if (s.crease && !(s.lid && s.lid > 0.2)) {
    const from: P = [cx - o * s.w * 0.62, cy - s.up * 0.66];
    const ctl: P = [cx + o * s.w * 0.12, cy - s.up - 3.5];
    const to: P = [cx + o * (s.w + 0.5), cy - s.up * 0.48 - s.tilt * 0.6];
    body += path(taper(quad(from, ctl, to), (t) => 1.2 * Math.sin(Math.PI * (0.15 + 0.75 * t)), 14), crease, ` opacity=".5"`);
  }
  if (s.fold) {
    // A monolid's fold sits just over the lash line, a soft shadow rather
    // than a crease.
    const a: P = [g.u1[0], g.u1[1] - 1.6];
    const b: P = [g.u2[0], g.u2[1] - 1.4];
    body += path(taper(cubic([g.I[0] + o * 1.5, g.I[1] - 1.2], a, b, [g.O[0] + o * 0.6, g.O[1] - 1.1]), (t) => 1.5 * Math.sin(Math.PI * t), 14), crease, ` opacity=".35"`);
  }
  return { defs, body, blinks: true };
}

/** Eyes shut: smiling (curving up) or just closed (curving down), as for a blink. */
function shutEye(kind: "happy" | "closed", cx: number, cy: number, o: number, c: EyeInk): string {
  const crease = skinShadow(c.skin, 0.5);
  const w = 9.1;
  if (kind === "happy") {
    const I: P = [cx - o * w, cy + 2.4];
    const O: P = [cx + o * w, cy + 1.8];
    const curve = cubic(I, [cx - o * w * 0.4, cy - 5.4], [cx + o * w * 0.45, cy - 5.6], O);
    return (
      path(taper(curve, (t) => 2.5 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.08))), 18), c.ink) +
      path(taper(quad(curve(0.9), [O[0] + o * 1.4, O[1] - 0.6], [O[0] + o * 2.4, O[1] - 2.2]), (t) => 1.6 * (1 - t), 6), c.ink) +
      // The cheek pushed up under a smile.
      path(taper(quad([cx - o * 6, cy + 6.6], [cx, cy + 4.6], [cx + o * 6.5, cy + 6]), (t) => 1.1 * Math.sin(Math.PI * t), 10), crease, ` opacity=".45"`)
    );
  }
  const I: P = [cx - o * w, cy + 0.6];
  const O: P = [cx + o * w, cy - 0.2];
  const curve = cubic(I, [cx - o * w * 0.4, cy + 4.2], [cx + o * w * 0.45, cy + 4], O);
  let lashes = "";
  for (const t of [0.62, 0.76, 0.9]) {
    const [x, y] = curve(t);
    lashes += path(taper(quad([x, y], [x + o * 0.8, y + 1.6], [x + o * 2.2, y + 2.4]), (k) => 1.05 * (1 - k * 0.9), 5), c.ink);
  }
  return (
    path(taper(curve, (t) => 2.2 * (0.35 + 0.65 * smooth(0, 0.7, t)), 18), c.ink) +
    lashes +
    // The lid's crease, still there with the eye shut.
    path(taper(quad([cx - o * 6, cy - 3.6], [cx, cy - 7.4], [cx + o * 8.6, cy - 3.8]), (t) => 1.1 * Math.sin(Math.PI * t), 10), crease, ` opacity=".45"`)
  );
}

/* ------------------------------------------------------------------ brows */

/**
 * A brow as a filled stroke that swells toward the nose and thins to a point
 * at the tail, along the quadratic from p0 (the tail) through c to p2.
 */
function taperedBrow(p0: P, c: P, p2: P, wTail: number, wHead: number, fill: string): string {
  const d = taper(quad(p0, c, p2), (t) => wTail + (wHead - wTail) * Math.sin((Math.min(1, t * 1.25) * Math.PI) / 2), 14);
  return `<path d="${d}" fill="${fill}" stroke="${fill}" stroke-width=".7" stroke-linejoin="round"/>`;
}

export function browSvg(style: string, color: string): string {
  const one = (side: "L" | "R") => {
    const cx = EYE_X[side];
    const o = side === "L" ? -1 : 1;
    const by = EYE_Y - 16.5;
    const P = (xo: number, y: number): P => [f2(cx + o * xo), f2(by + y)];
    const T = (a: P, b: P, c: P, w: number) => taperedBrow(P(...a), P(...b), P(...c), w * 0.3, w, color);
    switch (style) {
      case "thick": return T([10, 1.2], [1, -2.6], [-8.6, 0.8], 4.8);
      case "arched": return T([10.4, 3.4], [3.6, -5], [-8.4, 1.2], 2.5);
      case "raised": return T([9.8, -0.6], [1, -7.4], [-8.8, -1.6], 3.1);
      case "fierce": return T([10.2, -2.6], [1, -0.6], [-8.4, 3.8], 3.7);
      case "worried": return T([10.2, 3.2], [1, 0.2], [-8.4, -3.2], 3.2);
      case "straight": return T([9.8, 0.4], [0.5, 0], [-8.8, 0.2], 3.4);
      case "bushy": {
        const base = T([10, 1.4], [1, -2.8], [-8.8, 0.8], 5.6);
        let hairs = "";
        for (const [x, y, dx] of [[7, -0.6, -1], [3.5, -1.8, -0.6], [-0.5, -2.2, -0.2], [-4.5, -1.6, 0.2]] as const) {
          const a = P(x, y);
          hairs += line(`M${pt(a)} l${f2(o * dx)} -2.4`, color, 1.2);
        }
        return base + hairs;
      }
      case "slit":
        return T([10.4, 1.8], [8, 0.6], [5.6, -0.2], 3) + T([2, -1], [-3, -1.6], [-8.8, 0.6], 3.2);
      case "natural":
      default:
        return T([10, 1.8], [2, -3.6], [-8.6, 0.8], 3.3);
    }
  };
  return one("L") + one("R");
}

/* ------------------------------------------------------------------- nose */

/**
 * The nose is mostly light and shadow, which the face shading supplies
 * (`noseLight` in render.ts). What is drawn here is what a soft light leaves
 * as lines: the wings of the nostrils and the nostrils themselves.
 */
export function noseSvg(style: string, skin: string): string {
  const nostrilInk = mix(skinShadow(skin, 0.7), "#2a0f08", 0.22);
  const wingInk = skinShadow(skin, 0.42);
  const nostril = (x: number, y: number, rx: number, ry: number, deg: number, a = 0.62) =>
    `<ellipse cx="${f2(x)}" cy="${f2(y)}" rx="${rx}" ry="${ry}" fill="${nostrilInk}" opacity="${a}" transform="rotate(${deg} ${f2(x)} ${f2(y)})"/>`;
  // The curve of each nostril wing, from the side of the nose down and in.
  const wings = (dx: number, y: number, h: number, bulge: number, w = 1.25) =>
    path(taper(quad([100 - dx + 0.4, y - h], [100 - dx - bulge, y - h * 0.15], [100 - dx + 1.6, y + 1.3]), (t) => w * Math.sin(Math.PI * (0.1 + 0.8 * t)), 10), wingInk, ` opacity=".5"`) +
    path(taper(quad([100 + dx - 0.4, y - h], [100 + dx + bulge, y - h * 0.15], [100 + dx - 1.6, y + 1.3]), (t) => w * Math.sin(Math.PI * (0.1 + 0.8 * t)), 10), wingInk, ` opacity=".5"`);
  switch (style) {
    case "curve":
      // A profile line down the shadow side, hooking into the nostril.
      return path(taper(cubic([103.2, 97], [105.4, 104.5], [106, 110], [102.4, 113.1]), (t) => 1.45 * Math.sin(Math.PI * (0.08 + 0.84 * t)), 14), wingInk) +
        nostril(96.8, 112.5, 1.45, 0.8, 18) + nostril(102.2, 112.7, 1.3, 0.75, -18);
    case "round":
      return wings(5.4, 111.4, 4.4, 2.6, 1.4) + nostril(96.6, 112.6, 1.6, 0.9, 16) + nostril(103.4, 112.6, 1.6, 0.9, -16);
    case "pointed":
      return path(taper(cubic([102.6, 96], [104.4, 104], [104.4, 109.6], [101.8, 112.4]), (t) => 1.3 * Math.sin(Math.PI * (0.08 + 0.84 * t)), 14), wingInk, ` opacity=".85"`) +
        wings(4.2, 111.6, 3.4, 1.6, 1.1) + nostril(97.4, 112.4, 1.25, 0.7, 22) + nostril(102.6, 112.4, 1.25, 0.7, -22);
    case "wide":
      return wings(6.6, 111.2, 4.6, 2.8, 1.45) + nostril(96, 112.6, 1.8, 0.95, 10) + nostril(104, 112.6, 1.8, 0.95, -10);
    case "tiny":
      return nostril(97.8, 111.6, 1.1, 0.62, 18, 0.55) + nostril(102.2, 111.6, 1.1, 0.62, -18, 0.55) +
        path(taper(quad([97, 110], [100, 111.8], [103, 110]), (t) => 0.9 * Math.sin(Math.PI * t), 8), wingInk, ` opacity=".5"`);
    case "button":
    default:
      return wings(4.6, 111.2, 3.8, 2, 1.25) + nostril(97, 112.4, 1.4, 0.78, 18) + nostril(103, 112.4, 1.4, 0.78, -18);
  }
}

/** Light and shadow that model the nose, for every nose style. */
export function noseLight(style: string, shadowId: string, lightId: string): string {
  const wide = style === "wide" || style === "round" ? 1.2 : style === "tiny" ? 0.75 : 1;
  return (
    // Down the far side of the bridge (deepest where it turns), under the
    // tip and nostrils, and a light on the tip.
    soft(shadowId, 104.4, 104.5, 3.2 * wide, 8.4) +
    soft(shadowId, 103.8, 106, 2.2 * wide, 6.4, ` opacity=".55"`) +
    soft(shadowId, 100, 114.6, 6.4 * wide, 2.2) +
    soft(shadowId, 101.5, 114.2, 4 * wide, 1.5, ` opacity=".5"`) +
    soft(lightId, 99, 108.4, 2.6 * wide, 2.4) +
    soft(lightId, 99.4, 99, 1.5, 4.2, ` opacity=".7"`)
  );
}

/* ------------------------------------------------------------------ mouth */

const MOUTH_DARK = "#4A1420";
const TONGUE = "#E8657A";

export interface LipInk {
  upper: string;
  lower: string;
  line: string;
  shine: string;
}

/**
 * Lip colour from the skin: a little deeper and rosier than the face, the
 * upper lip in shadow and the lower one catching the light. `tint` is a
 * lipstick, when one is worn.
 */
export function lipInk(skin: string, tint?: string): LipInk {
  const base = tint ?? mix(skinShadow(skin, 0.34), "#C24D63", luminance(skin) > 0.55 ? 0.32 : 0.22);
  return {
    upper: shade(base, -0.16),
    lower: base,
    line: mix(shade(base, -0.6), "#3a0d16", 0.25),
    shine: mix(base, "#ffffff", 0.6),
  };
}

/** Where each mouth's lower edge sits, for the shadow under the lip. */
export const MOUTH_BOTTOM: Record<string, number> = {
  smile: 128.6, grin: 133, laugh: 137.4, smirk: 128.2, neutral: 128, wow: 132.6, tongue: 133.4,
  braces: 133, cheeky: 129, pucker: 129.4, gap: 133, lips: 129.6,
};

/** A closed mouth: corners L and R, the middle of the lip line at M. */
function closedLips(L: P, M: P, R: P, up: number, low: number, k: LipInk, g: string, bow = 0.9): string {
  const [lx, ly] = L;
  const [mx, my] = M;
  const [rx, ry] = R;
  const lineFwd = `Q${f2((lx + mx) / 2)} ${f2(my)} ${pt(M)} Q${f2((mx + rx) / 2)} ${f2(my)} ${pt(R)}`;
  const lineBack = `Q${f2((mx + rx) / 2)} ${f2(my)} ${pt(M)} Q${f2((lx + mx) / 2)} ${f2(my)} ${pt(L)}`;
  const top = my - up;
  const upper =
    `M${pt(L)} C${f2(lx + (mx - lx) * 0.3)} ${f2(ly - up * 0.45)} ${f2(mx - 5.6)} ${f2(top - 0.2)} ${f2(mx - 2.6)} ${f2(top)} ` +
    `Q${f2(mx - 1.2)} ${f2(top)} ${f2(mx)} ${f2(top + bow)} Q${f2(mx + 1.2)} ${f2(top)} ${f2(mx + 2.6)} ${f2(top)} ` +
    `C${f2(mx + 5.6)} ${f2(top - 0.2)} ${f2(rx - (rx - mx) * 0.3)} ${f2(ry - up * 0.45)} ${pt(R)} ${lineBack} Z`;
  const bottom = my + low;
  const lower =
    `M${pt(R)} C${f2(rx - (rx - mx) * 0.22)} ${f2(ry + low * 0.7)} ${f2(mx + 6)} ${f2(bottom)} ${f2(mx)} ${f2(bottom)} ` +
    `C${f2(mx - 6)} ${f2(bottom)} ${f2(lx + (mx - lx) * 0.22)} ${f2(ly + low * 0.7)} ${pt(L)} ${lineFwd} Z`;
  const seam = `M${pt(L)} ${lineFwd}`;
  return (
    path(upper, k.upper) +
    path(lower, k.lower) +
    // The lower lip catches the light just under its middle.
    soft(`${g}lp`, mx + 1, my + low * 0.48, Math.min(5, (rx - lx) * 0.2), low * 0.26) +
    line(seam, k.line, 1.1) +
    // The corners tuck in.
    dot(lx, ly, 0.75, k.line, ` opacity=".7"`) + dot(rx, ry, 0.75, k.line, ` opacity=".7"`)
  );
}

interface OpenMouth {
  L: P;
  R: P;
  /** Height of the middle of the opening's top and bottom edges. */
  top: number;
  bottom: number;
  up: number;
  low: number;
  teeth: number;
  lowerTeeth?: number;
  tongue?: number;
  extra?: string;
}

/** An open mouth: dark inside, upper teeth, tongue, framed by both lips. */
function openLips(m: OpenMouth, k: LipInk, clip: string, g: string): string {
  const [lx, ly] = m.L;
  const [rx, ry] = m.R;
  const cTop = (4 * m.top - ly - ry) / 2;
  const topFwd = `Q100 ${f2(cTop)} ${pt(m.R)}`;
  const topBack = `Q100 ${f2(cTop)} ${pt(m.L)}`;
  const botBack = `C${f2(rx - 0.9)} ${f2(ry + (m.bottom - ry) * 0.92)} ${f2(100 + (rx - 100) * 0.56)} ${f2(m.bottom)} 100 ${f2(m.bottom)} ` +
    `C${f2(100 - (100 - lx) * 0.56)} ${f2(m.bottom)} ${f2(lx + 0.9)} ${f2(ly + (m.bottom - ly) * 0.92)} ${pt(m.L)}`;
  const botFwd = `C${f2(lx + 0.9)} ${f2(ly + (m.bottom - ly) * 0.92)} ${f2(100 - (100 - lx) * 0.56)} ${f2(m.bottom)} 100 ${f2(m.bottom)} ` +
    `C${f2(100 + (rx - 100) * 0.56)} ${f2(m.bottom)} ${f2(rx - 0.9)} ${f2(ry + (m.bottom - ry) * 0.92)} ${pt(m.R)}`;
  const opening = `M${pt(m.L)} ${topFwd} ${botBack} Z`;

  const up = m.top - m.up;
  const upper =
    `M${f2(lx - 0.6)} ${f2(ly + 0.2)} C${f2(lx + 2.4)} ${f2(ly - m.up * 0.8)} ${f2(97.2 - 3.4)} ${f2(up - 0.2)} ${f2(97.4)} ${f2(up)} ` +
    `Q${f2(98.8)} ${f2(up)} 100 ${f2(up + 0.8)} Q${f2(101.2)} ${f2(up)} ${f2(102.6)} ${f2(up)} ` +
    `C${f2(102.8 + 3.4)} ${f2(up - 0.2)} ${f2(rx - 2.4)} ${f2(ry - m.up * 0.8)} ${f2(rx + 0.6)} ${f2(ry + 0.2)} ` +
    `L${pt(m.R)} ${topBack} Z`;
  const lo = m.bottom + m.low;
  const lower =
    `M${pt(m.R)} C${f2(rx + 0.4)} ${f2(ry + (lo - ry) * 0.9)} ${f2(100 + (rx - 100) * 0.6)} ${f2(lo)} 100 ${f2(lo)} ` +
    `C${f2(100 - (100 - lx) * 0.6)} ${f2(lo)} ${f2(lx - 0.4)} ${f2(ly + (lo - ly) * 0.9)} ${pt(m.L)} ${botFwd} Z`;

  const teethTop = m.top - 4;
  const teeth =
    path(`M${f2(lx - 2)} ${f2(teethTop)} L${f2(rx + 2)} ${f2(teethTop)} L${f2(rx + 2)} ${f2(m.top + m.teeth)} Q100 ${f2(m.top + m.teeth + 1.8)} ${f2(lx - 2)} ${f2(m.top + m.teeth)} Z`, `url(#${g}th)`) +
    (m.lowerTeeth
      ? path(`M${f2(lx + 3)} ${f2(m.bottom + 3)} L${f2(rx - 3)} ${f2(m.bottom + 3)} L${f2(rx - 3)} ${f2(m.bottom - m.lowerTeeth)} Q100 ${f2(m.bottom - m.lowerTeeth - 1)} ${f2(lx + 3)} ${f2(m.bottom - m.lowerTeeth)} Z`, "#EFE8EC")
      : "");
  const tongue = m.tongue
    ? ell(100, m.bottom - 0.6, (rx - lx) * 0.3, m.tongue, TONGUE) + soft(`${g}tg`, 98.4, m.bottom - m.tongue * 0.55, 3.2, 1.3)
    : "";
  return (
    `<clipPath id="${clip}"><path d="${opening}"/></clipPath>` +
    path(opening, MOUTH_DARK) +
    `<g clip-path="url(#${clip})">${tongue}${teeth}${m.extra ?? ""}` +
    `</g>` +
    path(upper, k.upper) +
    path(lower, k.lower) +
    soft(`${g}lp`, 101, m.bottom + m.low * 0.55, (rx - lx) * 0.18, m.low * 0.3)
  );
}

/**
 * `uid` names this mouth's own clip; `g` is the prefix of the drawing's shared
 * gradients, which differs from `uid` for the alternate faces of a reaction.
 */
export function mouthSvg(style: string, skin: string, uid: string, g = uid, tint?: string): string {
  const under = soft(`${g}ns`, 100, (MOUTH_BOTTOM[style] ?? 128) + 2.6, 8, 2.4);
  return under + mouthShape(style, skin, uid, g, tint);
}

function mouthShape(style: string, skin: string, uid: string, g: string, tint?: string): string {
  const k = lipInk(skin, tint);
  const clip = `${uid}m`;
  const grin: OpenMouth = { L: [88.2, 120.6], R: [111.8, 120.6], top: 121.6, bottom: 129.8, up: 2.2, low: 2.7, teeth: 4.4, tongue: 3 };
  switch (style) {
    case "grin":
      return openLips(grin, k, clip, g);
    case "laugh":
      return openLips({ L: [86.4, 119.6], R: [113.6, 119.6], top: 120.8, bottom: 134.4, up: 2.1, low: 2.7, teeth: 4.6, tongue: 4.4 }, k, clip, g);
    case "braces":
      return openLips({
        ...grin,
        extra:
          line("M88 123.6 Q100 125.3 112 123.6", "#A8B0BA", 1.2) +
          [91.5, 95.8, 100, 104.2, 108.5].map((x) => `<rect x="${x - 0.95}" y="${(122.7 + Math.abs(x - 100) * -0.05).toFixed(2)}" width="1.9" height="1.9" rx=".4" fill="#8A94A0"/>`).join(""),
      }, k, clip, g);
    case "gap":
      return openLips({ ...grin, extra: `<rect x="99.1" y="116" width="1.8" height="12" fill="${MOUTH_DARK}"/>` }, k, clip, g);
    case "smirk":
      return closedLips([90.4, 124], [100.6, 124.8], [111.2, 120.4], 2.7, 3.2, k, g);
    case "neutral":
      return closedLips([90.2, 123.4], [100, 124], [109.8, 123.4], 2.8, 3.5, k, g);
    case "cheeky":
      return closedLips([88.2, 121.2], [99.4, 125.6], [112.4, 119], 2.6, 3.3, k, g) +
        path(taper(quad([112.6, 117.4], [114.6, 118.8], [113.6, 121.4]), (t) => 1.1 * Math.sin(Math.PI * t), 8), skinShadow(skin, 0.45), ` opacity=".6"`);
    case "wow": {
      const ring = `M100 118.2 C105.6 118.2 107.4 122.6 107.4 126 C107.4 130.6 104.2 133.4 100 133.4 C95.8 133.4 92.6 130.6 92.6 126 C92.6 122.6 94.4 118.2 100 118.2 Z`;
      const hole = `M100 120.6 C103.4 120.6 104.6 123.2 104.6 125.8 C104.6 128.8 102.6 130.8 100 130.8 C97.4 130.8 95.4 128.8 95.4 125.8 C95.4 123.2 96.6 120.6 100 120.6 Z`;
      return (
        `<clipPath id="${clip}"><path d="${hole}"/></clipPath>` +
        path(hole, MOUTH_DARK) +
        `<g clip-path="url(#${clip})">${ell(100, 130.6, 3.8, 2.4, TONGUE)}${path("M94 119 L106 119 L106 122.4 Q100 123.4 94 122.4 Z", `url(#${g}th)`)}</g>` +
        path(`${ring} ${hole}`, k.lower, ` fill-rule="evenodd"`) +
        path(`M92.6 126 C92.6 122.6 94.4 118.2 100 118.2 C105.6 118.2 107.4 122.6 107.4 126 L104.6 125.8 C104.6 123.2 103.4 120.6 100 120.6 C96.6 120.6 95.4 123.2 95.4 125.8 Z`, k.upper) +
        soft(`${g}lp`, 101, 132, 2.6, 0.8)
      );
    }
    case "tongue":
      return closedLips([88.8, 121.6], [100, 124.2], [111.2, 121.6], 2.8, 3.2, k, g) +
        path("M95.4 124 Q94.8 133.4 100 133.6 Q105.2 133.4 104.6 124 Q100 125.6 95.4 124 Z", TONGUE) +
        line("M100 125.8 L100 130.4", shade(TONGUE, -0.3), 1.1, ` opacity=".7"`) +
        soft(`${g}tg`, 98.2, 129.4, 2.2, 1.4);
    case "pucker":
      return (
        path("M94.6 124.2 C94.8 121 97.4 120.2 99.4 121.4 C101.4 120.2 104 121 104.2 124.2 Q99.4 125.2 94.6 124.2 Z", k.upper) +
        path("M94.6 124.2 Q99.4 125.2 104.2 124.2 C104.4 128 102 129.6 99.4 129.6 C96.8 129.6 94.4 128 94.6 124.2 Z", k.lower) +
        line("M95.6 124.3 Q99.4 125.1 103.2 124.3", k.line, 1) +
        soft(`${g}lp`, 100.2, 127, 2.2, 0.9) +
        line("M93.6 122.6 l-1 -0.8 M93.6 126 l-1.2 0.6", skinShadow(skin, 0.45), 0.8, ` opacity=".5"`)
      );
    case "lips": {
      const gloss = lipInk(skin, tint ?? mix(k.lower, "#D93A64", 0.55));
      return closedLips([88.4, 122.4], [100, 124.4], [111.6, 122.4], 3.8, 4.6, gloss, g, 1.1) +
        ell(103.4, 126.6, 2.4, 0.75, "#ffffff", ` opacity=".6"`) + ell(96.4, 121.6, 1.4, 0.45, "#ffffff", ` opacity=".45"`);
    }
    case "smile":
    default:
      return closedLips([88.6, 121.4], [100, 124.6], [111.4, 121.4], 2.9, 3.6, k, g) +
        // Smile lines just past the corners.
        path(taper(quad([87.6, 119.6], [86.4, 121.4], [87.4, 123.4]), (t) => 0.8 * Math.sin(Math.PI * t), 8), skinShadow(skin, 0.42), ` opacity=".3"`) +
        path(taper(quad([112.4, 119.6], [113.6, 121.4], [112.6, 123.4]), (t) => 0.8 * Math.sin(Math.PI * t), 8), skinShadow(skin, 0.42), ` opacity=".3"`);
  }
}
