/**
 * Shoes.
 *
 * Seen from the front, the way a standing figure shows them: toe toward the
 * viewer, the sole a band underneath, laces up the middle of the vamp, each
 * foot turned a little out. A shoe is drawn once, for the foot on the viewer's
 * left, in a local frame: the ankle at the origin, "out" toward -x, the ground
 * at y = G. The right foot is the same drawing mirrored.
 *
 * Volume is overlays, not gradients: the inner side turns into shadow, the
 * outer edge and the top of the toe catch the light.
 */

import { luminance, mix, shade } from "./color";
import { FIT, type Geo, GROUND, Y } from "./body";
import { dot, ell, f2, line, loop, path } from "./svg";

/** The ground in the shoe's own frame. */
const G = GROUND - Y.ankle;
/** Shoes are big and chunky, the way Snapchat draws them. */
const SCALE = 1.34;
/** A touch lower in profile than drawn: seen from a little above. */
const PROFILE = 0.86;
const SHADOW = "#140b1f";

export interface ShoeCtx {
  g: Geo;
  C: string;
  skin: string;
  /** The ankles show (shorts, a skirt): socks and the top of the shoe are visible. */
  bare: boolean;
  /** An elastic cuff wraps the ankle (joggers), so no sock shows past it. */
  cuffed?: boolean;
}

export function shoesSvg(style: string, ctx: ShoeCtx): string {
  const out: string[] = [];
  for (const leg of ctx.g.legs) {
    const [ax] = leg.at(Y.ankle);
    const flip = leg.o === 1 ? " scale(-1 1)" : "";
    const k = SCALE * Math.max(0.94, Math.min(1.12, 0.72 + 0.28 * ctx.g.b.leg));
    // Stood on the ground and drawn at their own size inside the legs' fit
    // (which they undo), moved a little out from the ankle so the two never
    // touch.
    out.push(
      `<g transform="translate(${f2(ax)} ${GROUND}) scale(${f2(1 / FIT.sx)} ${f2(PROFILE / FIT.legs)})${flip} translate(-2.4 0) scale(${f2(k)}) translate(0 ${-G})">${shoe(style, ctx)}</g>`,
    );
  }
  return out.join("");
}

/* -------------------------------------------------------------- the last */

/** A low shoe's upper from the front, its collar at `top`. */
const lowUpper = (top: number) =>
  loop([
    [-7.6, top], [0, top - 0.8], [7.4, top], [8.6, top + 2.6], [10.2, Math.max(top + 5, 12)], [11.6, 16.6], [12, 20.6],
    [8.4, 22.6], [-2, 23], [-12.4, 22.6], [-15.4, 20.6], [-14.2, 16.8], [-11.6, Math.max(top + 5, 12)], [-9, top + 2.6],
  ]);

/** A tall upper (boot, high-top) from `top` down the shin to the same toe. */
const tallUpper = (top: number) =>
  loop([
    [-8.8, top], [0, top - 0.8], [8.4, top], [9.2, top + 10], [10, 4], [10.8, 11], [11.8, 16.6], [12.2, 20.6],
    [8.4, 22.6], [-2, 23], [-12.6, 22.6], [-15.6, 20.6], [-14.4, 16.8], [-11.8, 11], [-10, 4], [-9.4, top + 10],
  ]);

/** The sole under the toe and the foot: `h` thick, its front bowed toward the viewer. */
const soleD = (h: number) =>
  `M-16.6 ${G - h + 0.2} Q-17.8 ${G - 0.6} -14.6 ${G} L11.4 ${G} Q14 ${G - 0.4} 13.4 ${G - h + 0.2} Q-1.6 ${G - h + 2.8} -16.6 ${G - h + 0.2} Z`;
/** Its underside, a shade darker. */
const treadD = (h = 1.5) =>
  `M-14.6 ${G} L11.4 ${G} Q13.6 ${G - 0.2} 13.7 ${G - h} L-17.1 ${G - h} Q-16.8 ${G - 0.2} -14.6 ${G} Z`;

/**
 * Light and shade every shoe shares: the inner side turning away, a lit
 * streak down the outer edge, and a soft gleam on top of the toe.
 */
function volume(C: string, top: number, gloss = 1): string {
  const lightCloth = luminance(C) > 0.8;
  return (
    path(`M5 ${top} C9.6 ${top + 1.6} 12.2 ${top + 8} 12 20.6 C11 22 9.4 22.6 6.4 22.8 C8.2 17 7.8 ${top + 6} 5 ${top} Z`, SHADOW, ` opacity="${lightCloth ? 0.12 : 0.22}"`) +
    line(`M-14.8 19.8 C-14 15.8 -11.8 12.6 -9 ${Math.max(top + 4, 9.6)}`, "#ffffff", 1.2, ` opacity="${f2(0.4 * gloss)}"`) +
    path("M-11.8 17.6 C-8.4 14.8 -2.2 14.4 2 15.4 C-2.2 15.9 -7.2 16.9 -10.4 19.2 Z", "#ffffff", ` opacity="${f2((lightCloth ? 0.55 : 0.24) * gloss)}"`)
  );
}

/** Laces up the vamp, from `from` to `to`, crossing at each eyelet pair. */
function laces(color: string, eyelet: string, from: number, to: number, n: number): string {
  let s = "";
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    const y = from + (to - from) * t;
    const half = 4.2 - 0.8 * t;
    s += line(`M${f2(-half)} ${f2(y + 0.7)} L${f2(half - 0.6)} ${f2(y - 0.3)}`, color, 1.2);
    s += dot(-half - 0.3, y + 0.7, 0.55, eyelet) + dot(half - 0.2, y - 0.3, 0.55, eyelet);
  }
  return s;
}

/** The tongue under the laces. */
const tongue = (C: string, top: number, bottom: number) =>
  path(`M-4.4 ${top - 1.4} Q0 ${top - 2.8} 4.2 ${top - 1.4} L3.4 ${bottom} Q0 ${bottom + 1.4} -3.6 ${bottom} Z`, shade(C, -0.07));

/** Socks, for bare ankles: a ribbed band above the shoe. */
function sock(color: string, top: number, bottom: number): string {
  let ribs = "";
  for (let x = -5.4; x <= 5.6; x += 1.8) ribs += `M${f2(x)} ${top + 1} L${f2(x)} ${bottom - 1} `;
  return (
    path(`M-6.8 ${top} L6.8 ${top} L7.6 ${bottom} L-7.6 ${bottom} Z`, color) +
    line(ribs, shade(color, -0.14), 0.45, ` opacity=".6"`) +
    path(`M3 ${top} L6.8 ${top} L7.6 ${bottom} L3.4 ${bottom} Z`, SHADOW, ` opacity=".1"`)
  );
}

/** The shadow the trouser hem or the ankle throws on the top of the shoe. */
const collarShadow = (top: number) =>
  path(`M-8.6 ${top + 0.4} Q0 ${top - 0.6} 8.4 ${top + 0.4} L9.2 ${top + 3.4} Q0 ${top + 2} -9.4 ${top + 3.4} Z`, SHADOW, ` opacity=".16"`);

function shoe(style: string, ctx: ShoeCtx): string {
  const { C, bare } = ctx;
  // A dark sock fills the gap under a trouser hem; a cuff covers it instead.
  const under = (color: string, top: number, bottom: number) => (ctx.cuffed ? "" : sock(color, top, bottom));
  const light = luminance(C) > 0.8;
  const accent = light ? "#2F5FD0" : "#F4F2EE";
  const white = "#F4F2EE";
  const whiteD = "#D9D4CA";
  const E = luminance(C) < 0.25 ? shade(C, 0.25) : shade(C, -0.24);
  const dark = mix(C, SHADOW, 0.62);
  switch (style) {
    case "hightops": {
      // A canvas high-top: up over the ankle, rubber toe cap, ankle patch.
      const top = -12;
      return (
        (bare ? sock(white, -16, -9) : "") +
        path(tallUpper(top), C) +
        volume(C, top) +
        tongue(C, top + 1, 15) +
        laces(white, E, top + 3, 14.2, 7) +
        dot(7.4, -3, 3.3, white) + dot(7.4, -3, 2.3, light ? "#2F5FD0" : C) +
        path("M-15.8 20.8 C-14.6 16.6 -9 15 -2 15 C5 15 10.6 16.4 12.2 20.4 L12 22.4 L-15.4 22.4 Z", white) +
        line("M-15 19.4 C-13 16.6 -8 15.8 -2 15.8 C4 15.8 9.6 16.6 11.6 19", whiteD, 0.6) +
        path(soleD(4.4), white) +
        line(`M-17 ${G - 2.8} L13.4 ${G - 2.8}`, light ? "#2F5FD0" : "#C2423A", 0.9) +
        path(treadD(), whiteD) +
        collarShadow(top)
      );
    }

    case "loafers": {
      // A leather loafer: low, a saddle strap across the vamp, a stitched moc toe.
      const top = 8.4;
      return (
        under(bare ? white : "#2B2D35", 1.4, 9.6) +
        path(lowUpper(top), C) +
        path(`M-7 ${top} Q0 ${top + 3.4} 7 ${top} Q0 ${top - 1.8} -7 ${top} Z`, mix(C, SHADOW, 0.55)) +
        volume(C, top, 1.3) +
        path("M-10 12.6 Q0 15 9.8 12.6 L10.4 15.2 Q0 17.8 -10.6 15.2 Z", shade(C, -0.1)) +
        path("M-2.6 13.6 Q0 14.4 2.6 13.6 L2.6 14.6 Q0 15.4 -2.6 14.6 Z", mix(C, SHADOW, 0.55)) +
        line("M-12.6 18.2 C-7.6 15.8 5.6 15.6 10.6 17.8", E, 0.55, ` opacity=".8" stroke-dasharray="1 .9"`) +
        path(soleD(2.4), dark) +
        path(treadD(1), mix(C, SHADOW, 0.78))
      );
    }

    case "boots": {
      // A lace-up boot: a shaft up the shin, a chunky lugged sole.
      const top = -20;
      let lugs = "";
      for (let x = -14; x <= 10; x += 4) lugs += `M${x} ${G - 0.2} l1.6 0 `;
      return (
        (bare ? sock(mix(C, "#ffffff", 0.75), -25, -18) : "") +
        path(tallUpper(top), C) +
        volume(C, top, 0.8) +
        tongue(C, top + 1, 14) +
        laces(luminance(C) < 0.3 ? "#C9A75C" : "#2B2D35", "#C9A75C", top + 3, 13.6, 8) +
        path("M-15.8 20.8 C-14.6 16.4 -8.6 14.6 -2 14.6 C4.6 14.6 10.6 16.2 12.4 20.4 L12.2 22.4 L-15.6 22.4 Z", mix(C, SHADOW, 0.18)) +
        line("M-15 19.6 C-13 16.4 -8 15.4 -2 15.4 C4 15.4 9.8 16.2 11.8 19", E, 0.6, ` stroke-dasharray="1 .8" opacity=".8"`) +
        path(soleD(5.2), "#2A2620") +
        line(lugs, "#4A443A", 2.2) +
        collarShadow(top)
      );
    }

    case "oxfords": {
      // Polished lace-ups: closed lacing, a toe cap with brogue holes, a glossy shine.
      const top = 6;
      return (
        under(bare ? white : "#2B2D35", 0, 7.4) +
        path(lowUpper(top), C) +
        volume(C, top, 1.5) +
        path("M-3.4 6.4 L3.2 6.4 L1.8 12.2 L-1.8 12.2 Z", mix(C, SHADOW, 0.3)) +
        laces(luminance(C) < 0.3 ? "#3A3A40" : "#2B2D35", mix(C, SHADOW, 0.4), 7.6, 11.4, 3) +
        line("M-14.4 18.6 C-8.2 15.2 5 15 11.6 18", E, 0.7, ` opacity=".9"`) +
        [-11, -7.4, -3.6, 0.2, 4, 7.6].map((x) => dot(x, 17.6 - 1.4 * Math.sin(((x + 14) / 26) * Math.PI), 0.32, E)).join("") +
        path(soleD(2.4), mix(C, SHADOW, 0.7)) +
        path(treadD(1), mix(C, SHADOW, 0.82))
      );
    }

    case "runners": {
      // A running shoe: mesh upper, a deep wavy midsole, a reflective swoop.
      const top = 5;
      let mesh = "";
      // Only inside the upper, which widens toward the toe.
      for (let y = 9; y < 21; y += 2.6) {
        const x0 = -8.6 - (y - 9) * 0.42;
        const x1 = 8.4 + (y - 9) * 0.26;
        for (let x = x0 + 1; x < x1 - 0.6; x += 2.6) mesh += `M${f2(x + ((y / 2.6) % 2) * 1.3)} ${y} l.01 0 `;
      }
      return (
        (bare ? sock(white, -4, 6) : "") +
        path(lowUpper(top), C) +
        line(mesh, E, 0.9, ` opacity=".3"`) +
        volume(C, top) +
        tongue(C, top + 1, 14.6) +
        laces(white, E, top + 2, 14, 4) +
        path("M-15.2 20.4 C-13.4 15 -10.4 11.8 -7.4 10 L-6.2 11.4 C-9.2 13.4 -11.8 16.6 -13.2 21.2 Z", accent, ` opacity=".92"`) +
        path(`M-17.2 19.4 C-10 21.4 -2 19.8 4 21 C8 21.8 11 20 13.8 19.4 L13.8 ${G - 1.2} Q13.6 ${G} 11 ${G} L-14.6 ${G} Q-17.8 ${G - 0.4} -17.2 19.4 Z`, white) +
        path(`M-13 ${G - 3.4} C-6 ${G - 4.6} 3 ${G - 2.8} 12 ${G - 4.4}`, "none", ` stroke="${light ? "#2F5FD0" : C}" stroke-width=".9" opacity=".8"`) +
        path(treadD(1.6), light ? "#2B2D35" : whiteD) +
        collarShadow(top)
      );
    }

    case "slides": {
      // Slides: a thick footbed and one wide strap over the instep; the leg
      // runs on down under the strap, and the front of the foot and the toes
      // show in front of it.
      const skin = ctx.skin;
      const toeShade = mix(skin, "#7a2e1c", 0.28);
      const front = loop([[-10.4, 13], [8.6, 13], [11, 18], [10.8, 21.6], [-13, 21.8], [-14.2, 18]]);
      const toes = ([[6.6, 20, 2.8], [2.4, 20.6, 2.2], [-1.4, 20.8, 2], [-5, 20.6, 1.8], [-8.4, 20.2, 1.6]] as const)
        .map(([x, y, r]) => ell(x, y, r, r * 1.1, skin) + ell(x - 0.3, y - 0.6, r * 0.55, r * 0.4, mix(skin, "#ffffff", 0.5), ` opacity=".6"`) +
          line(`M${f2(x - r * 0.8)} ${f2(y + r * 0.55)} Q${x} ${f2(y + r * 1.1)} ${f2(x + r * 0.8)} ${f2(y + r * 0.55)}`, toeShade, 0.5, ` opacity=".6"`))
        .join("");
      const strap = "M-13.2 9.6 Q0 5.8 10.8 9.2 L11.8 17.4 Q0 15.6 -14.4 17.8 Z";
      return (
        path(front, skin) +
        path("M3 13 L8.6 13 L11 18 L10.8 21.6 L5 21.8 Z", "#7a2e1c", ` opacity=".1"`) +
        path(soleD(3.6), mix(C, "#ffffff", 0.18)) +
        path(treadD(1.4), mix(C, SHADOW, 0.3)) +
        toes +
        path(strap, C) +
        path("M4.6 7.6 Q8.6 8 10.8 9.2 L11.8 17.4 Q8.6 16.4 5.6 16.2 Z", SHADOW, ` opacity="${light ? 0.12 : 0.2}"`) +
        line("M-13.4 16.6 Q0 14.8 11.4 16.6", SHADOW, 0.8, ` opacity=".25"`) +
        path("M-6.6 13 Q0 10.8 6.6 12.6", "none", ` stroke="${light ? "#2F5FD0" : white}" stroke-width="1.8" stroke-linecap="round" opacity=".9"`) +
        line("M-12 10.4 Q-4 8 4 8", "#ffffff", 1, ` opacity=".35"`)
      );
    }

    case "maryjanes": {
      // Round-toed shoes with a buckled strap over the instep, white socks.
      const top = 9.4;
      return (
        under(bare ? white : mix(C, "#ffffff", 0.6), -4, 10.8) +
        path(lowUpper(top), C) +
        path(`M-7 ${top} Q0 ${top + 3} 7 ${top} Q0 ${top - 1.6} -7 ${top} Z`, mix(C, SHADOW, 0.55)) +
        volume(C, top, 1.4) +
        path("M-9.6 7.4 Q0 5.2 9.2 7.2 L9.4 9.6 Q0 7.8 -9.8 9.8 Z", C) +
        `<rect x="-8.8" y="6.6" width="3.4" height="3.4" rx=".8" fill="${C}" stroke="#D9B44A" stroke-width=".8"/>` +
        path(soleD(2.2), mix(C, SHADOW, 0.65))
      );
    }

    case "platforms": {
      // A platform sneaker: the low upper on a tall stacked sole.
      const lift = 7;
      const top = 5;
      return (
        (bare ? sock(white, -10, -1) : "") +
        `<g transform="translate(0 ${-lift})">` +
        path(lowUpper(top), C) +
        volume(C, top) +
        tongue(C, top + 1, 14.6) +
        laces(light ? "#2B2D35" : white, E, top + 2, 14, 4) +
        path("M-15.2 20.4 C-13.4 15 -10.4 11.8 -7.4 10 L-6.2 11.4 C-9.2 13.4 -11.8 16.6 -13.2 21.2 Z", accent, ` opacity=".85"`) +
        `</g>` +
        path(`M-17 ${G - 11.6} Q-1.6 ${G - 9.4} 13.6 ${G - 11.6} L13.8 ${G - 1.2} Q13.8 ${G} 12 ${G} L-15.2 ${G} Q-17.2 ${G} -17.2 ${G - 1.4} Z`, white) +
        line(`M-17.1 ${G - 7.2} Q-1.6 ${G - 5.6} 13.7 ${G - 7.2}`, whiteD, 0.6) +
        line(`M-17.1 ${G - 3.8} Q-1.6 ${G - 2.4} 13.7 ${G - 3.8}`, whiteD, 0.6) +
        path(treadD(1.4), whiteD) +
        collarShadow(top - lift)
      );
    }

    case "sneakers":
    default: {
      // Low-top trainers: a stripe down the outer side, a toe cap, a thick cupsole.
      const top = 5;
      return (
        (bare ? sock(white, -4, 6) : "") +
        path(lowUpper(top), C) +
        volume(C, top) +
        path("M-15.4 20.6 C-14.2 16.6 -9 15.2 -2 15.2 C5 15.2 10.4 16.4 12 20.4 L11.8 22.4 L-15.2 22.4 Z", shade(C, light ? -0.03 : 0.06)) +
        line("M-14.6 19.2 C-12.6 16.4 -8 15.8 -2 15.8 C4 15.8 9.4 16.6 11.4 19", E, 0.5, ` opacity=".5"`) +
        path("M-15 20.2 C-13.4 15.2 -10.6 11.8 -7.8 9.8 L-6.6 11.2 C-9.4 13.4 -11.8 16.6 -13.2 21 Z", accent, ` opacity=".92"`) +
        tongue(C, top + 1, 14.6) +
        laces(white, E, top + 2, 14, 4) +
        path(soleD(4.6), white) +
        line(`M-16.9 ${G - 2.6} Q-1.6 ${G - 1.4} 13.5 ${G - 2.6}`, whiteD, 0.6) +
        path(treadD(), light ? "#C8C2B6" : whiteD) +
        collarShadow(top)
      );
    }
  }
}
