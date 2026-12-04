/**
 * The avatar renderer: an AvatarConfig in, a self-contained SVG string out.
 *
 * WHY A STRING AND NOT JSX
 *
 * The same drawing has three destinations. Lists and navbars show it as an
 * `<img>` with a data URI, which the browser rasterises once and caches, so a
 * leaderboard of fifty characters costs fifty image nodes rather than four
 * thousand SVG elements in the React tree. The live preview injects it inline
 * so CSS can animate its parts. The 4K download draws it onto a canvas. A pure
 * string builder serves all three without pulling react-dom/server into the
 * bundle.
 *
 * Every value interpolated below comes from a fixed list in `schema.ts`,
 * indexed by a number that `decodeAvatar` has already range-checked. Nothing a
 * user types ever reaches this markup.
 *
 * SCALE
 *
 * The box is 200 units. Vectors with flat fills and no filters rasterise
 * crisply at any size, 24px in a chat row or 3840px in the download, and cost
 * the same to paint at both.
 */

import { luminance, mix, shade, skinShadow } from "./color";
import { browSvg, EYE_X, EYE_Y, eyeSvg, MOUTH_BOTTOM, mouthSvg, noseLight, noseSvg } from "./face";
import { dot, ell, fillRect, line, linear, path, radial, soft, softTurned, taper, quad, f2 } from "./svg";
import { CLOSE_CROPS, CLOSE_HAIRLINE, HAIR_FLOW, hairLayers, LONG_STYLES, type HairFlow, type HairInk } from "./hair";
import { glassesSvg, headwearSvg, hijabDefs, NECK, neckwearSvg, sparklePath, starPath, heartPath } from "./wear";
import {
  figureGeo, forearmPath, groundDefs, groundShadow, handSvg as limbHand, legPath, shades, shaded, torsoPath, tube,
  upperArmPath, poseAngles, Y, TORSO_FIT, LEGS_FIT, FIT, unfit, POSE_ARMS, fitX, torsoY, FLOOR,
} from "./body";
import { bagSvg, bottomSvg, topSvg } from "./clothes";
import { campusScene, chalkboardScene, libraryScene } from "./scenes";
import { shoesSvg } from "./shoes";
import {
  ACCENT_COLORS, BG_COLORS, BG_PATTERNS, BOTTOM_COLORS, BOTTOMS, BROW_STYLES, BUILDS, EARRINGS, EYE_COLORS,
  EYE_STYLES, EYESHADOW, HAIR_DYE, LIP_COLORS, PIERCINGS, SHOE_COLORS, SHOES, BAGS, POSES,
  FACE_MARKS, FACE_SHAPES, FACIAL_HAIR, GLASSES, HAIR_COLORS, HAIR_STYLES, HEADWEAR,
  MOUTH_STYLES, NECKWEAR, NOSE_STYLES, OUTFITS, SKIN_TONES, type AvatarConfig, type AvatarField,
} from "./schema";

/* ------------------------------------------------------------------- head */

/**
 * T skull top, W half-width at the cheekbones (height Cy), J half-width at
 * the jaw corner (height Jy), B chin, R chin roundness, Tk how square the
 * crown is (low makes a narrow forehead).
 */
interface FaceGeo { T: number; W: number; Cy: number; J: number; Jy: number; B: number; R: number; Tk?: number }

const FACE_GEO: Record<string, FaceGeo> = {
  round:   { T: 46, W: 46, Cy: 94, J: 38, Jy: 121, B: 137, R: 24 },
  oval:    { T: 44, W: 42, Cy: 92, J: 32, Jy: 125, B: 142, R: 14 },
  square:  { T: 46, W: 45, Cy: 90, J: 41, Jy: 124, B: 139, R: 24, Tk: 0.78 },
  heart:   { T: 45, W: 47, Cy: 86, J: 27, Jy: 119, B: 143, R: 5, Tk: 0.66 },
  long:    { T: 40, W: 40, Cy: 92, J: 34, Jy: 129, B: 147, R: 14 },
  soft:    { T: 47, W: 48, Cy: 100, J: 43, Jy: 125, B: 139, R: 27 },
  diamond: { T: 48, W: 47, Cy: 98, J: 28, Jy: 125, B: 143, R: 5, Tk: 0.34 },
};

function headPath({ T, W, Cy, J, Jy, B, R, Tk = 0.56 }: FaceGeo): string {
  const r = (x: number) => (100 + x).toFixed(1);
  const l = (x: number) => (100 - x).toFixed(1);
  const topC = T + (Cy - T) * 0.38;
  const jawC = Cy + (Jy - Cy) * 0.55;
  const jx = J + (W - J) * 0.45;
  const chinC = Jy + (B - Jy) * 0.75;
  return (
    `M100 ${T} C${r(W * Tk)} ${T} ${r(W)} ${topC} ${r(W)} ${Cy} ` +
    `C${r(W)} ${jawC} ${r(jx)} ${Jy - 3} ${r(J)} ${Jy} ` +
    `C${r(J * 0.72)} ${chinC} ${r(R)} ${B} 100 ${B} ` +
    `C${l(R)} ${B} ${l(J * 0.72)} ${chinC} ${l(J)} ${Jy} ` +
    `C${l(jx)} ${Jy - 3} ${l(W)} ${jawC} ${l(W)} ${Cy} ` +
    `C${l(W)} ${topC} ${l(W * Tk)} ${T} 100 ${T} Z`
  );
}

/**
 * Hair under a hat: everything below the hat line, and beside the hat a puff
 * that rises a little above it and rounds off outward, the way hair pushed
 * out from under a brim looks. Hair beside the hat at any height read as two
 * wings cut off straight where the crown curves in. Every part winds the same
 * way: the worker merges them into one path and clips with nonzero, so
 * opposite windings would cancel where they overlap.
 */
function hatHairClip(id: string, y: number, [l, r]: [number, number]): string {
  const top = y - 14;
  const out = y + 10;
  return (
    `<clipPath id="${id}"><rect x="0" y="${y}" width="200" height="200"/>` +
    `<path d="M-20 ${out} Q${l - 12} ${top - 1} ${l} ${top} L${l} 200 L-20 200 Z"/>` +
    `<path d="M${r} ${top} Q${r + 12} ${top - 1} 220 ${out} L220 200 L${r} 200 Z"/></clipPath>`
  );
}

function marksSvg(style: string, skin: string, uid: string): string {
  const freck = skinShadow(skin, 0.5);
  switch (style) {
    case "rosy":
      // A second, wider coat of the blush every face already has.
      return soft(`${uid}bl`, 73, 113, 14, 9.5) + soft(`${uid}bl`, 127, 113, 14, 9.5);
    case "freckles":
      return [
        [86, 108], [90, 111.5], [84, 113.5], [79.5, 109.5], [114, 108], [110, 111.5],
        [116, 113.5], [120.5, 109.5], [95, 105.5], [105, 105.5],
      ].map(([x, y]) => dot(x, y, 1.15, freck, ` opacity=".8"`)).join("");
    case "mole": return dot(116.5, 118.5, 1.6, "#3b2416");
    case "bandage":
      return `<g transform="rotate(-24 123 112)"><rect x="113" y="108" width="20" height="8" rx="4" fill="#F6D7B0"/><rect x="119.5" y="108" width="7" height="8" fill="#E8BE8E"/>` +
        dot(121.4, 110.6, 0.6, "#C99B6A") + dot(124.4, 110.6, 0.6, "#C99B6A") + dot(121.4, 113.4, 0.6, "#C99B6A") + dot(124.4, 113.4, 0.6, "#C99B6A") +
        `</g>`;
    case "sticker":
      return path(starPath(125, 111, 5.6, 2.5), "#FFD93D", ` stroke="#FFB020" stroke-width=".8" stroke-linejoin="round"`) +
        path(sparklePath(132, 105, 2.2), "#FFD93D");
    case "eyeblack":
      return path("M74 107 L90 107 L89 111 L75 111 Z", "#1B1B22") + path("M110 107 L126 107 L125 111 L111 111 Z", "#1B1B22");
    case "dimples":
      return line("M86.5 121 Q87.4 124 86.4 126 M113.5 121 Q112.6 124 113.6 126", skinShadow(skin, 0.4), 1.4);
    case "cheekhearts":
      return path(heartPath(71, 113, 3.6), "#FF4F86", ` opacity=".9"`) + path(heartPath(129, 113, 3.6), "#FF4F86", ` opacity=".9"`);
    case "glitter":
      return ([[68, 106, 2.6], [72.5, 110.5, 1.6], [65, 112, 1.3], [132, 106, 2.6], [127.5, 110.5, 1.6], [135, 112, 1.3]] as const)
        .map(([x, y, r], i) => path(sparklePath(x, y, r), i % 3 === 1 ? "#ffffff" : "#FFE57A")).join("");
    case "rainbow":
      return ([["#FF4D5E", 9], ["#FFD93D", 6.6], ["#3D8BFF", 4.2]] as const)
        .map(([c, r]) => line(`M${70 - r} 116 A${r} ${r} 0 0 1 ${70 + r} 116`, c, 2.2)).join("");
    default:
      return "";
  }
}

/**
 * Short hairs over a beard, clipped to its shape: dark and light flecks
 * slanting out from the chin the way facial hair grows.
 */
function beardTexture(clip: string, d: string, H: string, from: number, to: number, step = 3.1, k = 1, inside = ""): string {
  let dark = "";
  let lit = "";
  let row = 0;
  for (let y = from; y <= to; y += step * 0.8, row++) {
    for (let x = 52 + (row % 2) * step * 0.5; x <= 148; x += step) {
      const k = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const r = k - Math.floor(k);
      const jx = x + (r - 0.5) * 1.6;
      const jy = y + (r - 0.5) * 1.2;
      const seg = `M${f2(jx)} ${f2(jy)} l${f2((jx - 100) * 0.018)} ${f2((1.5 + r) * (k < 1 ? 0.7 : 1))} `;
      if (r < 0.62) dark += seg;
      else lit += seg;
    }
  }
  return (
    `<clipPath id="${clip}"><path d="${d}"/></clipPath>` +
    `<g clip-path="url(#${clip})">` +
    inside +
    line(dark.trim(), shade(H, -0.35), 0.75, ` opacity="${f2(0.4 * k)}"`) +
    line(lit.trim(), shade(H, 0.28), 0.7, ` opacity="${f2(0.26 * k)}"`) +
    `</g>`
  );
}

/** `head` is the face's outline, so a beard that hugs the jaw follows any face shape. */
function facialHairSvg(style: string, H: string, uid: string, head: string): { under: string; over: string } {
  const F = shade(H, -0.08);
  const STACHE = "M86 120 Q93 113.5 100 116.6 Q107 113.5 114 120 Q107 121.6 100 119.6 Q93 121.6 86 120 Z";
  const GOATEE = "M92.5 131 Q100 128.5 107.5 131 L106 141.5 Q100 145.5 94 141.5 Z";
  const stache = path(STACHE, F) + beardTexture(`${uid}fs1`, STACHE, H, 113, 122, 2.4);
  const goatee = path(GOATEE, F) + beardTexture(`${uid}fs2`, GOATEE, H, 128, 146, 2.6);
  switch (style) {
    case "mustache": return { under: "", over: stache };
    case "goatee": return { under: goatee, over: "" };
    case "vandyke": return { under: goatee, over: stache };
    case "chinstrap": {
      // A strip of beard just inside the jaw line: the face's own outline,
      // stroked and clipped to the face below the ears, fading in from the
      // sideburns. Dashes across the strip are the short hairs, growing
      // out from the jaw. A fixed curve floated off narrow jaws and read as
      // a drawn outline.
      const band = (w: number, paint: string, extra = "") => path(head, "none", ` stroke="${paint}" stroke-width="${w}"${extra}`);
      return {
        under:
          linear(`${uid}fcg`, 0, 95, 0, 108, [[0, F, 0], [1, F]]) +
          `<clipPath id="${uid}fcj"><rect x="0" y="95" width="200" height="80"/></clipPath>` +
          `<g clip-path="url(#${uid}h)"><g clip-path="url(#${uid}fcj)">` +
          band(13, `url(#${uid}fcg)`, ` opacity=".4"`) +
          band(8.6, `url(#${uid}fcg)`) +
          band(8.6, shade(H, -0.35), ` stroke-dasharray=".7 2.1 .5 1.6 .8 2.6" opacity=".34"`) +
          band(7, shade(H, 0.28), ` stroke-dasharray=".6 3.3 .5 2.4" opacity=".24"`) +
          `</g></g>`,
        over: "",
      };
    }
    case "beard": {
      const BEARD = "M55.5 97 C55.5 126 74 149.5 100 150.5 C126 149.5 144.5 126 144.5 97 L138.5 99 C137.5 116 130 126.5 118 126.5 C112 118.5 88 118.5 82 126.5 C70 126.5 62.5 116 61.5 99 Z";
      return {
        under:
          path(BEARD, F) +
          // Fuller and darker toward the jaw line, thinner up the cheeks:
          // a dark edge kept inside the beard, so none of it shows past the face.
          beardTexture(`${uid}fs3`, BEARD, H, 96, 151, 3.1, 1, path(BEARD, "none", ` stroke="${shade(H, -0.3)}" stroke-width="7" opacity=".3"`)),
        over: stache,
      };
    }
    default: return { under: "", over: "" };
  }
}

function earringSvg(style: string, armTo: number, earY: number, uid: string): string {
  const GOLD = `url(#${uid}au)`;
  const SILVER = `url(#${uid}ag)`;
  const xs = [100 - armTo - 0.5, 100 + armTo + 0.5];
  const y = earY + 8.5;
  const each = (fn: (x: number) => string) => xs.map(fn).join("");
  switch (style) {
    case "goldstud": return each((x) => dot(x, y, 2.4, GOLD) + dot(x - 0.7, y - 0.7, 0.8, "#FFF2B0"));
    case "silverstud": return each((x) => dot(x, y, 2.4, SILVER) + dot(x - 0.7, y - 0.7, 0.8, "#ffffff"));
    case "goldhoop": return each((x) => `<circle cx="${x}" cy="${y + 5}" r="5.2" fill="none" stroke="${GOLD}" stroke-width="2"/>`);
    case "silverhoop": return each((x) => `<circle cx="${x}" cy="${y + 5}" r="5.2" fill="none" stroke="${SILVER}" stroke-width="2"/>`);
    case "pearl": return each((x) => line(`M${x} ${y} L${x} ${y + 4}`, GOLD, 1.2) + dot(x, y + 6.5, 3, "#FBF7EE") + dot(x - 0.9, y + 5.6, 0.9, "#ffffff"));
    case "star": return each((x) => line(`M${x} ${y} L${x} ${y + 3.5}`, GOLD, 1.2) + path(starPath(x, y + 7.5, 4.4, 2), "#FFD93D"));
    case "drops":
      return each((x) => dot(x, y, 1.6, GOLD) + path(`M${x} ${y + 2.5} Q${x + 3.8} ${y + 8} ${x} ${y + 11} Q${x - 3.8} ${y + 8} ${x} ${y + 2.5} Z`, "#38BDF8") +
        dot(x - 1, y + 7.4, 0.9, "#ffffff", ` opacity=".8"`));
    case "hearts": return each((x) => line(`M${x} ${y} L${x} ${y + 2.5}`, GOLD, 1.1) + path(heartPath(x, y + 6, 3.6), "#FF3B6B"));
    case "cuff":
      return xs.map((x, i) => {
        const o = i === 0 ? -1 : 1;
        // Hugging the outer rim of the ear, above the lobe.
        const rim = x + o * 5.2;
        return line(`M${rim} ${y - 18} q${o * 2.2} 4 0 8`, GOLD, 2.4) + dot(x, y, 1.8, GOLD);
      }).join("");
    case "moons":
      return each((x) => line(`M${x} ${y} L${x} ${y + 2.5}`, GOLD, 1.1) +
        path(`M${x + 1.5} ${y + 3} A4.8 4.8 0 1 0 ${x + 1.5} ${y + 12.4} A6.4 6.4 0 0 1 ${x + 1.5} ${y + 3} Z`, "#FFD93D"));
    default: return "";
  }
}

/* ------------------------------------------------------------- background */

const CONFETTI: [number, number, number, number][] = [
  [22, 30, 0, 20], [46, 14, 1, 70], [160, 22, 2, 15], [182, 52, 0, 60], [14, 72, 2, 30],
  [176, 94, 1, 45], [30, 118, 0, 80], [172, 140, 2, 10], [148, 10, 1, 35], [60, 36, 2, 50],
  [140, 46, 0, 25], [8, 150, 1, 65], [190, 176, 0, 40], [100, 8, 2, 0],
];
const CONFETTI_INK = ["#FF4D5E", "#FFD93D", "#3D8BFF", "#2ECC8F", "#FF5FA8", "#7B5CFF"];

/** The background, with any moving pattern kept apart so it can be its own layer. */
interface BgParts {
  base: string;
  fx?: string;
  /** Which loop the moving pattern runs: "rays", "drift" or "twinkle". */
  fxKind?: string;
  /** A scene's own floor colour, and what lies on it (see scenes.ts). */
  floor?: string;
  floorFx?: string;
}

/** The area a backdrop has to cover, as [x0, y0, x1, y1]. */
export type Box = [number, number, number, number];
export const BUST_BOX: Box = [0, 0, 200, 200];

/**
 * The backdrop, filling `box`. Patterns are laid on the same lattice whatever
 * the box, so the head-and-shoulders crop of a full-figure backdrop matches
 * the profile picture exactly.
 */
function backgroundParts(pattern: string, bg: string, box: Box = BUST_BOX): BgParts {
  const [x0, y0, x1, y1] = box;
  const ink = luminance(bg) > 0.6 ? shade(bg, -0.1) : shade(bg, 0.14);
  const rect = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${bg}"/>`;
  // Lattice steps covering the box, aligned to the profile picture's grid.
  const from = (v: number, step: number, origin: number) => origin + Math.floor((v - origin) / step) * step;
  const reach = Math.max(...[[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => Math.hypot(x - 100, y - 110)));
  // Tiles of the 200-unit motif, for the scattered patterns.
  const tiles: [number, number][] = [];
  for (let ty = from(y0, 200, 0); ty < y1; ty += 200) for (let tx = from(x0, 200, 0); tx < x1; tx += 200) tiles.push([tx, ty]);
  switch (pattern) {
    case "rays": {
      let d = "";
      const R = Math.max(170, reach + 10);
      for (let i = 0; i < 16; i += 2) {
        const a1 = (i * 22.5 * Math.PI) / 180;
        const a2 = ((i + 1) * 22.5 * Math.PI) / 180;
        d += `M100 110 L${(100 + R * Math.cos(a1)).toFixed(1)} ${(110 + R * Math.sin(a1)).toFixed(1)} L${(100 + R * Math.cos(a2)).toFixed(1)} ${(110 + R * Math.sin(a2)).toFixed(1)} Z `;
      }
      return { base: rect, fx: path(d, ink), fxKind: "rays" };
    }
    case "dots": {
      let s = "";
      for (let y = from(y0, 20, 10); y < y1 + 10; y += 20)
        for (let x = from(x0, 20, (y / 20) % 2 ? 20 : 10) - 20; x < x1 + 10; x += 20) if (x >= x0 - 4 && y >= y0 - 4) s += dot(x, y, 2.8, ink);
      return { base: rect + s };
    }
    case "confetti":
      return { base: rect, fxKind: "drift", fx: tiles.map(([tx, ty]) => CONFETTI.map(([cx, cy, k, rot], i) => {
        const x = cx + tx;
        const y = cy + ty;
        const c = CONFETTI_INK[i % CONFETTI_INK.length];
        if (k === 0) return `<rect x="${x - 2}" y="${y - 5}" width="4" height="10" rx="1.5" fill="${c}" transform="rotate(${rot} ${x} ${y})"/>`;
        if (k === 1) return dot(x, y, 3.4, c);
        return path(`M${x} ${y - 4} L${x + 4} ${y + 3} L${x - 4} ${y + 3} Z`, c, ` transform="rotate(${rot} ${x} ${y})"`);
      }).join("")).join("") };
    case "rings": {
      let s = "";
      for (let r = 34; r < Math.max(170, reach + 12); r += 24) s += `<circle cx="100" cy="110" r="${r}" fill="none" stroke="${ink}" stroke-width="7"/>`;
      return { base: rect + s };
    }
    case "sparkles":
      return {
        base: rect,
        fxKind: "twinkle",
        fx: tiles.map(([tx, ty]) => ([[26, 30, 9], [170, 26, 7], [180, 120, 8], [20, 140, 6], [150, 64, 4], [44, 76, 4], [100, 12, 5]] as const)
          .map(([x, y, s]) => path(sparklePath(x + tx, y + ty, s), ink)).join("")).join(""),
      };
    case "waves": {
      let s = "";
      for (let y = from(y0, 28, 18); y < y1 + 20; y += 28) {
        let d = `M${from(x0, 50, -10)} ${y}`;
        d += ` Q${from(x0, 50, -10) + 25} ${y - 9} ${from(x0, 50, -10) + 50} ${y}`;
        for (let x = from(x0, 50, -10) + 100; x <= x1 + 60; x += 50) d += ` T${x} ${y}`;
        s += line(d, ink, 6);
      }
      return { base: rect + s };
    }
    case "hearts": {
      let s = "";
      for (let y = from(y0, 26, 16), row = Math.round((y - 16) / 26); y < y1 + 10; y += 26, row++)
        for (let x = from(x0, 32, (row & 1) ? 26 : 10) - 32; x < x1 + 10; x += 32) s += path(heartPath(x, y, 5.4), ink);
      return { base: rect + s };
    }
    case "stars": {
      let s = "";
      for (let y = from(y0, 30, 18), row = Math.round((y - 18) / 30); y < y1 + 10; y += 30, row++)
        for (let x = from(x0, 36, (row & 1) ? 30 : 12) - 36; x < x1 + 10; x += 36) s += path(starPath(x, y, 6.4, 2.8, 5, -90 + ((((x + y) % 40) + 40) % 40)), ink);
      return { base: rect + s };
    }
    case "checker": {
      let s = "";
      for (let y = from(y0, 25, 0); y < y1; y += 25)
        for (let x = from(x0, 25, 0); x < x1; x += 25) if (((x / 25) + (y / 25)) & 1) s += `<rect x="${x}" y="${y}" width="25" height="25" fill="${ink}"/>`;
      return { base: rect + s };
    }
    case "zigzag": {
      let s = "";
      for (let y = from(y0, 26, 20); y < y1 + 20; y += 26) {
        const start = from(x0, 26, -10);
        let d = `M${start} ${y}`;
        for (let x = start, up = true; x < x1 + 13; x += 13, up = !up) d += ` L${x + 13} ${up ? y - 9 : y}`;
        s += line(d, ink, 4.6);
      }
      return { base: rect + s };
    }
    // Scenes fill the box themselves and bring their own floor.
    case "library":
    case "chalkboard":
    case "campus": {
      const sc = (pattern === "library" ? libraryScene : pattern === "chalkboard" ? chalkboardScene : campusScene)(bg, box);
      return { base: sc.wall, floor: sc.floor, floorFx: sc.floorFx };
    }
    default:
      return { base: rect };
  }
}

const FX_CLASS: Record<string, string> = { rays: "pfa-rays", drift: "pfa-drift", twinkle: "pfa-twinkle" };

/* --------------------------------------------------------------- compose */

/**
 * The default framing: head and shoulders, a little tighter than the drawing
 * box so the face fills a small circle the way a messenger avatar should.
 */
export const AVATAR_VIEWBOX = "14 12 172 172";

/** The whole figure, head to toe, with a little room round it. */
export const FULL_VIEWBOX = "-16 2 232 420";

export interface RenderOptions {
  /** Prefix for clip-path ids. Must be unique per inline SVG in a document. */
  uid?: string;
  /** Adds the classes the live preview animates. */
  animated?: boolean;
  /** viewBox override, for zoomed option tiles. */
  viewBox?: string;
  /** Plays the pop animation on one layer, after a trait changes. */
  pop?: AvatarField | null;
  /** Leave out the background, for transparent stickers. */
  transparent?: boolean;
  /** Receives the drawing split into layers. Used by `renderAvatarLayers`. */
  layers?: (parts: AvatarLayers) => void;
  /**
   * Draw the whole figure, or only what a head-and-shoulders crop shows.
   * Defaults to whatever the viewBox reaches.
   */
  figure?: "bust" | "full";
  /** Area the backdrop must cover. Defaults to the viewBox. */
  stage?: Box;
}

/** Which layer group a trait lives in, for the pop animation. */
const LAYER_OF: Partial<Record<AvatarField, string>> = {
  skin: "head", face: "head", eyes: "eyes", eyeColor: "eyes", brows: "brows", nose: "nose",
  mouth: "mouth", hair: "hair", hairColor: "hair", facialHair: "fhair", glasses: "glasses",
  glassesColor: "glasses", headwear: "hat", headwearColor: "hat", earrings: "ears", marks: "marks",
  outfit: "body", outfitColor: "body", bg: "bg", bgPattern: "bg", neck: "body", neckColor: "body", pose: "body",
  build: "body", bottoms: "legs", bottomsColor: "legs", shoes: "legs", shoesColor: "legs", bag: "body", bagColor: "body",
};

const POP_ORIGIN: Record<string, string> = {
  head: "100px 92px", eyes: "100px 96px", brows: "100px 81px", nose: "100px 110px",
  mouth: "100px 124px", hair: "100px 70px", fhair: "100px 130px", glasses: "100px 96px",
  hat: "100px 40px", ears: "100px 100px", marks: "100px 110px", body: "100px 180px", bg: "100px 100px",
  legs: "100px 430px",
};

/**
 * Strands of hair along a flow: shadowed strands and lit ones, each set one
 * path of many lines so a head of hair costs two elements.
 */
/** Highlights for styles that have no flow of their own. */
const STREAK_FLOW: HairFlow = { o: [100, 26], from: 20, to: 160, bend: 0.4 };

function strands(f: HairFlow, ink: HairInk, opt: { n?: number; w?: number; a?: number; onlyLit?: boolean } = {}): string {
  const n = opt.n ?? f.n ?? 36;
  const bend = f.bend ?? 0;
  const down = Math.PI / 2;
  let dark = "";
  let lit = "";
  for (let i = 0; i < n; i++) {
    // An even fan, nudged off its grid so it does not read as ruled lines.
    const t = (i + 0.5 + 0.35 * Math.sin(i * 12.9898)) / n;
    const a0 = ((f.from + (f.to - f.from) * t) * Math.PI) / 180;
    let [x, y] = f.o;
    // Start out from the crown at staggered distances, so the strands never
    // converge on one point and read as a starburst.
    const r0 = 9 + 7 * (0.5 + 0.5 * Math.sin(i * 7.31));
    x += Math.cos(a0) * r0;
    y += Math.sin(a0) * r0;
    let d = `M${f2(x)} ${f2(y)}`;
    const steps = 30;
    for (let k = 1; k <= steps; k++) {
      const s = k / steps;
      const a = a0 + (down - a0) * bend * Math.min(1, Math.max(0, (s - 0.12) / 0.6));
      const w = f.wave ? Math.sin(s * 14 + i * 0.5) * f.wave * 0.5 : 0;
      x += Math.cos(a) * 5.2 - Math.sin(a) * w;
      y += Math.sin(a) * 5.2 + Math.cos(a) * w * 0.4;
      d += ` L${f2(x)} ${f2(y)}`;
    }
    if (opt.onlyLit) lit += d + " ";
    else if (i % 3 === 1) lit += d + " ";
    else dark += d + " ";
  }
  if (opt.onlyLit) return line(lit.trim(), ink.H, opt.w ?? 2, ` opacity="${opt.a ?? 0.8}"`);
  // Dark strands show far more on light hair; keep them quieter there.
  const da = (0.44 - 0.2 * luminance(ink.H)).toFixed(2);
  // Each dark strand is a groove between locks: a soft wide shade with a
  // finer line down its middle, so the hair reads as clumps, not scratches.
  return (
    line(dark.trim(), ink.D, 2.8, ` opacity="${(+da * 0.32).toFixed(2)}"`) +
    line(dark.trim(), ink.D, 0.8, ` opacity="${da}"`) +
    line(lit.trim(), ink.L, 1.3, ` opacity=".3"`)
  );
}

/* -------------------------------------------------------------- piercings */

/** A small steel ball, lit from above. */
const stud = (x: number, y: number, r: number) =>
  dot(x, y, r, "#C9D0D8") + dot(x - r * 0.32, y - r * 0.34, r * 0.42, "#ffffff", ` opacity=".9"`);
const STEEL = "#C9D0D8";

function nosePiercing(kind: string): string {
  switch (kind) {
    case "nosestud": return stud(105.6, 110.2, 1.2);
    case "nosering":
      return `<path d="M104.6 111.2 a2.4 2.4 0 1 0 2.4 2.6" fill="none" stroke="${STEEL}" stroke-width="1.1" stroke-linecap="round"/>`;
    case "septum":
      return `<path d="M97.5 113.4 a2.5 2.6 0 0 0 5 0" fill="none" stroke="${STEEL}" stroke-width="1.15" stroke-linecap="round"/>` +
        stud(97.5, 113.6, 0.85) + stud(102.5, 113.6, 0.85);
    default: return "";
  }
}

function browPiercing(kind: string): string {
  switch (kind) {
    case "brow": return line("M125 76.4 L127.6 83.6", STEEL, 0.9) + stud(125, 76.4, 1.15) + stud(127.6, 83.6, 1.15);
    case "browstud": return stud(125.4, 77.4, 1.05) + stud(127.6, 81.6, 1.05);
    default: return "";
  }
}

/** Drawn with the mouth, where `bottom` is the lower edge of its lower lip. */
function lipPiercing(kind: string, mouth: string): string {
  const bottom = MOUTH_BOTTOM[mouth] ?? 128;
  switch (kind) {
    case "lipring":
      return `<path d="M104.6 ${bottom - 2.4} a2.3 2.3 0 1 0 2.8 1.8" fill="none" stroke="${STEEL}" stroke-width="1" stroke-linecap="round"/>`;
    case "labret": return stud(100, bottom + 1.8, 1.1);
    default: return "";
  }
}

/** Hairstyles smooth enough to carry a band of gloss. */
const GLOSSY_HAIR = new Set([
  "crop", "sidepart", "quiff", "curtains", "long", "wavy", "bob", "pixie", "ponytail", "topbun",
  "spacebuns", "pigtails", "braids", "manbun", "slick", "shag", "bowl", "highpony", "sidebraid",
]);

/** Five o'clock shadow: the full-beard outline, so its edge follows the jaw. */
const STUBBLE =
  "M55.5 97 C55.5 126 74 149.5 100 150.5 C126 149.5 144.5 126 144.5 97 L138.5 99 C137.5 112 132 119 122 121 C114 116 86 116 78 121 C68 119 62.5 112 61.5 99 Z";

const at = <T,>(list: T[], i: number) => list[Math.max(0, Math.min(list.length - 1, i | 0))];

export function renderAvatarSvg(c: AvatarConfig, opts: RenderOptions = {}): string {
  const uid = opts.uid ?? "a";
  const popLayer = opts.pop ? LAYER_OF[opts.pop] : undefined;
  // The pop gets its own wrapper so it never replaces a layer's idle motion,
  // and its own origin so the parts of one trait (hair behind the head and
  // hair in front of it) grow from the same point instead of drifting apart.
  const g = (layer: string, inner: string, cls = "") => {
    if (!inner) return "";
    const body = popLayer === layer
      ? `<g class="pfa-pop" style="transform-origin:${POP_ORIGIN[layer] ?? "100px 100px"}">${inner}</g>`
      : inner;
    return `<g${cls ? ` class="${cls}"` : ""}>${body}</g>`;
  };

  const skin = at(SKIN_TONES, c.skin).hex;
  const skinD = skinShadow(skin, 0.2);
  const skinDeep = skinShadow(skin, 0.45);
  const geo = FACE_GEO[at(FACE_SHAPES, c.face).id] ?? FACE_GEO.round;
  const H = at(HAIR_COLORS, c.hairColor).hex;
  const hairInk: HairInk = {
    H, D: shade(H, -0.24), L: shade(H, luminance(H) > 0.7 ? -0.08 : 0.3), skin,
    F: `url(#${uid}hf)`, B: `url(#${uid}hb)`,
  };
  const ink = luminance(skin) < 0.32 ? "#120a07" : "#2A1A14";
  const browColor = luminance(H) > 0.72 ? shade(H, -0.38) : shade(H, -0.12);
  const outfitColor = at(ACCENT_COLORS, c.outfitColor).hex;
  const bgColor = at(BG_COLORS, c.bg).hex;

  const viewBox = opts.viewBox ?? AVATAR_VIEWBOX;
  const vbox = viewBox.split(/\s+/).map(Number);
  const full = opts.figure ? opts.figure === "full" : vbox[1] + vbox[3] > 205;
  const stage: Box = opts.stage ?? [vbox[0] - 1, vbox[1] - 1, vbox[0] + vbox[2] + 1, vbox[1] + vbox[3] + 1];
  const pose = POSE_ARMS[at(POSES, c.pose ?? 0).id] ?? POSE_ARMS.relaxed;
  const fig = figureGeo(at(BUILDS, c.build ?? 0).id, pose.legs);
  const sh = shades(fig, uid, skin);

  const hairStyle = at(HAIR_STYLES, c.hair).id;
  const hatStyle = at(HEADWEAR, c.headwear).id;
  const hatColor = at(ACCENT_COLORS, c.headwearColor).hex;
  const hat = headwearSvg(hatStyle, hatColor, H, `url(#${uid}hw)`, uid);
  const hair = hat.hidesHair ? {} : hairLayers(hairStyle, hairInk);

  // Hair and hats are drawn for the reference head and stretched to this one.
  const sx = +(geo.W / 45).toFixed(3);
  const dy = geo.T - 46;
  const fit = `transform="matrix(${sx} 0 0 1 ${(100 - 100 * sx).toFixed(2)} ${dy})"`;
  const hairClip = hat.hairClipY !== undefined ? ` clip-path="url(#${uid}hc)"` : "";

  const head = headPath(geo);
  const earY = geo.Cy + 6;
  const earX = geo.W - 1;
  const ears = hat.hidesEars ? "" : earSvg(100 - earX, earY, -1, skin) + earSvg(100 + earX, earY, 1, skin);

  const eyeStyle = at(EYE_STYLES, c.eyes).id;
  const iris = at(EYE_COLORS, c.eyeColor).hex;
  const lipTint = c.lips ? at(LIP_COLORS, c.lips).hex : undefined;
  const pierce = at(PIERCINGS, c.piercing ?? 0).id;
  const lidTint = c.eyeshadow ? `${uid}es` : undefined;
  const eL = eyeSvg(eyeStyle, "L", iris, skin, ink, uid, lidTint);
  const eR = eyeSvg(eyeStyle, "R", iris, skin, ink, uid, lidTint);
  const blinks = eL.blinks && eR.blinks;

  const fh = facialHairSvg(at(FACIAL_HAIR, c.facialHair).id, H, uid, head);
  const glasses = glassesSvg(at(GLASSES, c.glasses).id, at(ACCENT_COLORS, c.glassesColor).hex, geo.W);
  const earrings = hat.hidesEars ? "" : earringSvg(at(EARRINGS, c.earrings).id, earX, earY, uid);
  const longHair = LONG_STYLES.has(hairStyle) && !hat.hidesHair;
  // A glossy band of light across the crown of smooth hair, clipped to the
  // hair's own outline. Curls, coils and locs already break up the light.
  const glossy = !!hair.shadow && GLOSSY_HAIR.has(hairStyle);
  const flow = hat.hidesHair ? undefined : HAIR_FLOW[hairStyle];
  // Over the hair, inside its outline: the edges turn away into shadow, which
  // is what gives it volume, then the strands, then the gloss.
  const dye = hat.hidesHair ? "none" : at(HAIR_DYE, c.hairDye ?? 0).id;
  const dyeHex = at(HAIR_COLORS, c.hairDyeColor ?? 12).hex;
  const dyeInk: HairInk = { H: dyeHex, D: shade(dyeHex, -0.15), L: shade(dyeHex, 0.3), skin };
  const reachesShoulders = !!hair.backShape || longHair;
  // Where the colour starts and where it is full, for tips and ombre.
  const [dy0, dy1] =
    dye === "tips" ? (reachesShoulders ? [116, 132] : [54, 68])
    : dye === "peekaboo" ? [74, 104]
    : reachesShoulders ? [56, 140] : [34, 74];
  const dyeOver = (back: boolean) => {
    switch (dye) {
      case "tips":
      case "ombre":
        return fillRect(0, 0, 200, 200, `url(#${uid}dy)`);
      case "streaks":
        return strands((back ? flow?.back : flow?.front) ?? STREAK_FLOW, dyeInk, { n: 20, w: 1.5, a: 0.62, onlyLit: true });
      case "peekaboo":
        // Colour underneath, showing at the sides below the ears.
        return back ? fillRect(0, 0, 200, 200, dyeHex) : fillRect(40, 60, 28, 140, `url(#${uid}dy)`) + fillRect(132, 60, 28, 140, `url(#${uid}dy)`);
      default:
        return "";
    }
  };
  const close = !!hair.shadow && CLOSE_CROPS.has(hairStyle);
  const gloss = hair.shadow
    ? `<g clip-path="url(#${uid}hs)">` +
      (close
        ? path(hair.shadow, "none", ` stroke="${hairInk.D}" stroke-width="5" opacity=".2"`) +
          (hairStyle === "buzz" ? beardTexture(`${uid}bz`, hair.shadow, H, 36, 94, 2.3, 0.9) : "") +
          // Thinning into the skin at the hairline, and a soft sheen of scalp.
          line(CLOSE_HAIRLINE, skin, 7, ` opacity=".3"`) +
          line(CLOSE_HAIRLINE, skin, 3, ` opacity=".35"`) +
          softTurned(`${uid}hl`, 96, 47, 20, 7, -6, ` opacity=".45"`)
        : path(hair.shadow, "none", ` stroke="${hairInk.D}" stroke-width="7" opacity=".38"`)) +
      (hair.overlay ?? "") +
      (flow?.front ? strands(flow.front, hairInk) : "") +
      dyeOver(false) +
      (glossy
        ? softTurned(`${uid}hl`, 78, 52, 15, 5.5, -28) +
          softTurned(`${uid}hl`, 100, 45, 15, 5.5, 0) +
          softTurned(`${uid}hl`, 122, 52, 15, 5.5, 28)
        : "") +
      `</g>`
    : "";
  const backStrands = hair.backShape
    ? `<g clip-path="url(#${uid}hk)">` +
      (flow?.back ? strands(flow.back, { ...hairInk, L: mix(hairInk.D, hairInk.L, 0.5) }) : "") +
      (dye === "peekaboo" ? `<g opacity=".9">${dyeOver(true)}</g>` : dyeOver(true)) +
      `</g>`
    : "";

  // Soft light, from above and to the viewer's left.
  const sheen = mix(skin, "#ffffff", 0.72);
  const sheenA = +(0.27 + 0.07 * Math.min(1, luminance(skin) / 0.75)).toFixed(2);
  // The backdrop's light on the skin: the skin lifted, tinted by the backdrop.
  // Backdrop and white alone read as a grey or yellow stripe on skin.
  const rimLight = mix(mix(skin, "#ffffff", 0.42), bgColor, 0.3);
  // Every face's own blush is a faint warmth, fainter still on deep skin,
  // where a red patch reads as a bruise. Rosy cheeks add the full coat.
  const blushA = +(0.3 + 0.25 * Math.min(1, luminance(skin) / 0.6)).toFixed(2);
  const blush = mix("#FF5C7A", "#C42E4E", Math.max(0, Math.min(1, (0.62 - luminance(skin)) / 0.34)));
  const light =
    // The face turns away from it: the far cheek and the jaw fall into shadow,
    // starting near the middle of the face so it reads round, not flat with a
    // dark edge. A plain radial, no focal point: a focal point makes a
    // different kind of gradient that costs the GPU one more shader to
    // compile on a first visit.
    radial(`${uid}fv`, 88, 78, 64, [[0, skinDeep, 0], [0.4, skinDeep, 0], [0.78, skinDeep, 0.24], [1, skinDeep, 0.56]]) +
    // Sheen on the brow and the near cheekbone.
    // A warm sheen, the skin's own colour lifted, so it never reads as ashy
    // on deep skin the way plain white does.
    radial(`${uid}fs`, 0, 0, 1, [[0, sheen, sheenA], [1, sheen, 0]]) +
    radial(`${uid}bl`, 0, 0, 1, [[0, blush, 0.22], [0.5, blush, 0.12], [1, blush, 0]]) +
    // Under the nose and the lower lip, and down the far side of the nose.
    radial(`${uid}ns`, 0, 0, 1, [[0, skinDeep, 0.42], [1, skinDeep, 0]]) +
    // The tongue's shine, and teeth that fall into shadow toward the gums.
    radial(`${uid}tg`, 0, 0, 1, [[0, "#ffffff", 0.45], [1, "#ffffff", 0]]) +
    radial(`${uid}lp`, 0, 0, 1, [[0, "#ffffff", 0.42], [1, "#ffffff", 0]]) +
    linear(`${uid}th`, 0, 119.5, 0, 127.5, [[0, "#E2D9DE"], [0.3, "#FFFFFF"], [0.75, "#F8F4F6"], [1, "#D8CED5"]]) +
    // The shadow the chin casts on the neck, and the head on the chest.
    radial(`${uid}cs`, 0, 0, 1, [[0, skinDeep, 0.85], [0.55, skinDeep, 0.5], [1, skinDeep, 0]]) +
    radial(`${uid}ch`, 0, 0, 1, [[0, "#000000", 0.2], [1, "#000000", 0]]) +
    // Hair is lit on the crown and deepens toward the ends.
    linear(`${uid}hf`, 0, 14, 0, 150, [[0, mix(H, hairInk.L, 0.55)], [0.34, H], [1, shade(H, -0.16)]]) +
    linear(`${uid}hb`, 0, 30, 0, 180, [[0, hairInk.D], [1, shade(hairInk.D, -0.2)]]) +
    // Gloss on the hair, in the hair's own highlight colour.
    radial(`${uid}hl`, 0, 0, 1, [[0, mix(hairInk.L, "#ffffff", 0.45), 0.5], [0.55, mix(hairInk.L, "#ffffff", 0.45), 0.22], [1, hairInk.L, 0]]) +
    (c.eyeshadow ? radial(`${uid}es`, 0, 0, 1, [[0, at(EYESHADOW, c.eyeshadow).hex, 0.72], [0.55, at(EYESHADOW, c.eyeshadow).hex, 0.42], [1, at(EYESHADOW, c.eyeshadow).hex, 0]]) : "") +
    (dye === "tips" || dye === "ombre" || dye === "peekaboo" ? linear(`${uid}dy`, 0, dy0, 0, dy1, [[0, dyeHex, 0], [1, dyeHex, 0.95]]) : "") +
    // Hats: lit at the crown, deeper toward the brim.
    linear(`${uid}hw`, 0, 14, 0, 92, [[0, shade(hatColor, 0.2)], [0.5, hatColor], [1, shade(hatColor, -0.2)]]) +
    (hatStyle === "hijab" ? hijabDefs(uid) : "") +
    // Metals for earrings, lit from above.
    linear(`${uid}au`, 0, earY + 4, 0, earY + 24, [[0, "#FFF3B8"], [0.35, "#F5C542"], [0.75, "#D9A030"], [1, "#A8761C"]]) +
    linear(`${uid}ag`, 0, earY + 4, 0, earY + 24, [[0, "#FFFFFF"], [0.4, "#DCE1E7"], [1, "#8E97A2"]]) +
    // Shading for the body and clothes, and the soft shadows where parts meet.
    sh.defs +
    radial(`${uid}ao`, 0, 0, 1, [[0, "#120a1c", 0.5], [0.55, "#120a1c", 0.22], [1, "#120a1c", 0]]) +
    // And the light's own soft spot, for gloss on shiny cloth.
    radial(`${uid}gl`, 0, 0, 1, [[0, "#ffffff", 0.5], [0.5, "#ffffff", 0.2], [1, "#ffffff", 0]]) +
    (full ? groundDefs(uid) : "") +
    // Rim light along the far cheek, fading in and out along its length.
    linear(`${uid}rl`, 0, 82, 0, 128, [[0, rimLight, 0], [0.45, rimLight, 0.3], [1, rimLight, 0]]) +
    // The lit cheek still turns away at its edge, a little.
    // The lit cheek's edge: a radial fade, so it dies out on every side
    // without a clip edge.
    radial(`${uid}tl`, 50, 102, 38, [[0, skinDeep, 0.26], [0.55, skinDeep, 0.15], [1, skinDeep, 0]]) +
    // A glow on the backdrop behind the head, and for the whole figure a wider
    // pool of light behind it, as if it stood in a studio.
    radial(`${uid}bg`, 100, 92, 104, [[0, "#ffffff", luminance(bgColor) > 0.6 ? 0.34 : 0.2], [1, "#ffffff", 0]]) +
    (full ? radial(`${uid}bw`, 100, 300, 330, [[0, "#ffffff", luminance(bgColor) > 0.6 ? 0.22 : 0.13], [1, "#ffffff", 0]]) : "") +
    // Shade just in front of the horizon, where the floor meets the wall.
    (full ? linear(`${uid}fl`, 0, FLOOR - 34, 0, FLOOR - 8, [[0, "#140b1f", luminance(bgColor) > 0.6 ? 0.12 : 0.2], [1, "#140b1f", 0]]) : "");

  const defs =
    `<clipPath id="${uid}h"><path d="${head}"/></clipPath>` +
    `<clipPath id="${uid}n"><path d="${NECK}"/></clipPath>` +
    `<clipPath id="${uid}rim"><rect x="128" y="60" width="44" height="90"/></clipPath>` +
    (hat.hairClipY !== undefined ? hatHairClip(`${uid}hc`, hat.hairClipY, hat.hatSpan ?? [44, 156]) : "") +
    light +
    (hair.shadow ? `<clipPath id="${uid}hs"><path d="${hair.shadow}"/></clipPath>` : "") +
    (hair.backShape ? `<clipPath id="${uid}hk"><path d="${hair.backShape}"/></clipPath>` : "") +
    eL.defs + eR.defs;

  const faceShade =
    fillRect(40, 30, 120, 130, `url(#${uid}fv)`) +
    soft(`${uid}fs`, 88, 70, 22, 13) +
    soft(`${uid}fs`, 73, 104, 6, 3.6) +
    // The eyes sit in sockets under the brow: shade between brow and lid.
    soft(`${uid}ns`, EYE_X.L + 1, EYE_Y - 7.5, 11, 4, ` opacity=".42"`) +
    soft(`${uid}ns`, EYE_X.R - 1, EYE_Y - 7.5, 11, 4, ` opacity=".55"`) +
    // Under the cheekbones, and the jaw turning under toward the neck.
    soft(`${uid}ns`, 100 - geo.W * 0.66, 117, 9, 5, ` opacity=".3"`) +
    soft(`${uid}ns`, 100 + geo.W * 0.66, 117, 9, 5, ` opacity=".45"`) +
    soft(`${uid}ns`, 100, geo.B - 1, geo.J * 0.85, 5, ` opacity=".45"`) +
    // Light on the chin and the bridge between the brows.
    soft(`${uid}fs`, 98, geo.B - 7, 6.5, 3.2) +
    soft(`${uid}fs`, 100, 86, 3.6, 4.6, ` opacity=".7"`) +
    // A soft fold under each eye.
    soft(`${uid}ns`, EYE_X.L, EYE_Y + 11.5, 7.5, 1.7, ` opacity=".55"`) +
    soft(`${uid}ns`, EYE_X.R, EYE_Y + 11.5, 7.5, 1.7, ` opacity=".55"`) +
    // Rim light: the backdrop's colour catching the far edge of the face.
    // Two widths, so it fades in from the edge instead of ending in a seam.
    // The lit cheek turns away a little at its edge too; two widths, so it
    // softens in from the edge instead of reading as a border.
    path(head, "none", ` stroke="url(#${uid}tl)" stroke-width="16" opacity=".5"`) +
    path(head, "none", ` stroke="url(#${uid}tl)" stroke-width="7"`) +
    `<g clip-path="url(#${uid}rim)">${path(head, "none", ` stroke="url(#${uid}rl)" stroke-width="9" opacity=".55"`)}` +
    `${path(head, "none", ` stroke="url(#${uid}rl)" stroke-width="3.6"`)}</g>` +
    // The nose has volume: shade down its far side and under it, light on its tip.
    noseLight(at(NOSE_STYLES, c.nose).id, `${uid}ns`, `${uid}fs`) +
    soft(`${uid}bl`, 74, 112, 10, 6.5, ` opacity="${blushA}"`) +
    soft(`${uid}bl`, 126, 112, 10, 6.5, ` opacity="${blushA}"`) +
    (hair.shadow && !close ? `<g ${fit}>${path(hair.shadow, skinD, ` transform="translate(0 4)" opacity=".6"`)}</g>` : "") +
    (hat.faceShadow ? `<g ${fit}>${path(hat.faceShadow, skinD, ` opacity=".55"`)}</g>` : "") +
    (at(FACIAL_HAIR, c.facialHair).id === "stubble"
      ? path(STUBBLE, H, ` opacity=".1"`) + beardTexture(`${uid}fs4`, STUBBLE, H, 98, 150, 2.4, 0.55)
      : "") +
    // The frames' shadow on the face, a little below them.
    (glasses.shadow
      ? `<g transform="translate(.6 2.8)" opacity=".2">${glasses.shadow.replace(/currentColor/g, skinShadow(skin, 0.75))}</g>`
      : "");

  // The figure: clothes cut to the build, over the skin.
  // How the pose turns each arm, solved for this build.
  // Arms that a pose moves draw their sleeves the same way whatever the top,
  // so whether they are posed is known before the top is drawn.
  const posedBy = (t: { L: [number, number]; R: [number, number] }) => (i: 0 | 1) => (i ? t.R : t.L).some((a) => a !== 0);
  const top = topSvg(at(OUTFITS, c.outfit).id, {
    g: fig, C: outfitColor, skin, uid, sh: { torso: sh.cloth.torso, armL: sh.cloth.armL, armR: sh.cloth.armR },
    posed: [posedBy(poseAngles(pose, fig))(0), posedBy(poseAngles(pose, fig))(1)],
  });
  // Hands in pockets: the pockets of the trousers, just below the hem of a
  // top that ends near them, or the top's own if it hangs over the hips.
  const pocketed = pose.hands.L === "pocket" || pose.hands.R === "pocket";
  // Where the wrists go in, and whether the top hangs far enough past that
  // (as fitted, since the torso and the legs fit differently) to take the
  // hands in its own pockets.
  const pocketY = pocketed && pose.reach ? Math.max(...[pose.reach.L, pose.reach.R].map((v) => (Array.isArray(v) ? v[1] : 0))) : 0;
  const overHips = pocketed && torsoY(top.hem) >= pocketY + 8;
  // A hem that ends just over the pockets pushes the hands down below it.
  const underHem = torsoY(top.hem + 6);
  const turns = pocketed && !overHips && pose.reach
    ? poseAngles(
        {
          ...pose,
          reach: Object.fromEntries(
            Object.entries(pose.reach).map(([k, v]) => [k, Array.isArray(v) ? [v[0], Math.max(v[1], underHem)] : v]),
          ),
        },
        fig,
      )
    : poseAngles(pose, fig);
  const posed = posedBy(turns);
  // Overalls bring their own trousers, in the outfit's colour.
  const bottoms = full || top.tucked || top.overalls
    ? bottomSvg(top.overalls ? "jeans" : at(BOTTOMS, c.bottoms ?? 0).id, {
        g: fig, C: top.overalls ? outfitColor : at(BOTTOM_COLORS, c.bottomsColor ?? 1).hex, skin, uid,
        sh: { legL: sh.cloth.legL, legR: sh.cloth.legR, torso: sh.cloth.torso },
        topHem: top.tucked || top.overalls ? undefined : top.hem,
      })
    : null;
  const bag = bagSvg(at(BAGS, c.bag ?? 0).id, at(ACCENT_COLORS, c.bagColor ?? 8).hex, fig);
  const neckStyle = at(NECKWEAR, c.neck ?? 0).id;
  const neckwear = neckwearSvg(neckStyle, at(ACCENT_COLORS, c.neckColor ?? 0).hex, uid);
  // Under an open jacket, a tie or a necklace sits on the shirt, not the lapels.
  const neckInside = !!top.open && !["scarf", "phones", "lanyard"].includes(neckStyle);
  const body =
    bag.back +
    top.behind +
    shaded(NECK, skin, sh.skin.neck) +
    `<g clip-path="url(#${uid}n)">` +
    soft(`${uid}cs`, 100, geo.B + 3, 21, 11) +
    // The neck is round: its far side turns into shadow.
    soft(`${uid}ns`, 116, 140, 5, 22, ` opacity=".7"`) +
    soft(`${uid}ns`, 84, 140, 3.5, 22, ` opacity=".35"`) +
    `</g>` +
    shaded(torsoPath(fig), skin, sh.skin.torso) +
    top.under +
    (top.tucked && bottoms && !top.overalls ? bottoms.waist : "") +
    (neckInside ? neckwear : "") +
    top.body +
    bag.front +
    (neckInside ? "" : neckwear);

  // Arms: the upper arm turns at the shoulder, the forearm and hand at the
  // elbow. Skin first, the sleeve over it. Under a sleeve only the part of
  // the arm below it is skin, so no sliver of it shows past the armhole.
  const [armL, armR] = fig.arms;
  // A posed arm can bring the forearm and hand up into a head-and-shoulders crop.
  const drawFore = full || posed(0) || posed(1);
  const skinUpper = (i: 0 | 1) =>
    top.sleeveless
      ? upperArmPath(fig, fig.arms[i])
      : tube(fig.arms[i].shoulder, fig.arms[i].elbow, fig.arms[i].o, fig.arms[i].upper, 0.3, 1, { capEnd: true });
  const upperArm = (i: 0 | 1) => shaded(skinUpper(i), skin, i ? sh.skin.armR : sh.skin.armL) + top.upper[i];
  const foreArm = (i: 0 | 1) => (drawFore ? shaded(forearmPath(fig.arms[i]), skin, i ? sh.skin.armR : sh.skin.armL) + top.fore[i] : "");
  // Something carried is drawn at its own size, like the hand holding it,
  // and only by an arm hanging at the side. When a pose takes the hand that
  // carries the tote, the free hand carries it, so a pose never quietly
  // drops the bag.
  const carried = (i: 0 | 1) =>
    posed(i) ? "" : i === 0 ? bag.hand || (posed(1) ? bag.altL ?? "" : "") : bag.handR;
  const held = (i: 0 | 1) => {
    const item = carried(i);
    const [wx, wy] = fig.arms[i].wrist;
    return item ? `<g transform="${unfit(wx, wy, FIT.torso)}">${item}</g>` : "";
  };
  const hand = (i: 0 | 1, open: boolean) => {
    if (!drawFore) return "";
    const which = open ? "open" : i ? pose.hands.R : pose.hands.L;
    const [u, f] = i ? turns.R : turns.L;
    // A hand in a pocket goes under whatever covers the hips: the trousers,
    // or a top long enough to hang over them.
    const cloth = top.overalls ? outfitColor : overHips ? (top.hipColor ?? outfitColor) : at(BOTTOM_COLORS, c.bottomsColor ?? 1).hex;
    return (which === "relaxed" ? held(i) : "") + limbHand(i ? armR : armL, skin, which, u + f, cloth);
  };

  // Legs, then the shoes, then the trousers over the tops of the shoes.
  const legs = full && bottoms
    ? // Each leg runs on under the shoe, so an open shoe shows the instep.
      shaded(legPath(fig.legs[0], 322, Y.ankle + 16), skin, sh.skin.legL) +
      shaded(legPath(fig.legs[1], 322, Y.ankle + 16), skin, sh.skin.legR) +
      shoesSvg(at(SHOES, c.shoes ?? 0).id, { g: fig, C: at(SHOE_COLORS, c.shoesColor ?? 0).hex, skin, bare: bottoms.bareFrom !== undefined, cuffed: bottoms.cuffed }) +
      bottoms.legs
    : "";

  const bgp = opts.transparent ? null : backgroundParts(at(BG_PATTERNS, c.bgPattern).id, bgColor, stage);
  const glow = (id: string) => fillRect(stage[0], stage[1], stage[2] - stage[0], stage[3] - stage[1], `url(#${uid}${id})`);
  const bgPart = bgp ? g("bg", bgp.base + glow("bg") + (full ? glow("bw") : "")) : "";
  const bgFx = bgp?.fx ? g("bg", bgp.fx) : "";
  const backPart = hair.back ? g("hair", `<g ${fit}><g${hairClip}>${hair.back}${backStrands}</g></g>`) : "";
  const backSwing = hair.swing ? g("hair", `<g ${fit}><g${hairClip}>${hair.swing}</g></g>`) : "";
  // Everything below the neck goes through the figure's fit (see FIT).
  const fitT = (inner: string) => (inner ? `<g transform="${TORSO_FIT}">${inner}</g>` : "");
  const fitL = (inner: string) => (inner ? `<g transform="${LEGS_FIT}">${inner}</g>` : "");
  const bodyPart = g("body", fitT(body));
  const legsPart = g("legs", fitL(legs));
  const shadowPart = full && !opts.transparent ? fitL(groundShadow(uid)) : "";
  const armsPart = {
    armL: g("body", fitT(upperArm(0))), armR: g("body", fitT(upperArm(1))),
    foreL: g("body", fitT(foreArm(0))), foreR: g("body", fitT(foreArm(1))),
    handL: g("body", fitT(hand(0, false))), handR: g("body", fitT(hand(1, false))),
    palmL: fitT(hand(0, true)), palmR: fitT(hand(1, true)),
  };
  // The pose turns each arm about its fitted shoulder, and the forearm about
  // its fitted elbow. Static drawings bake it in; the live avatar turns its
  // arm planes instead, so reactions can move from the pose and back.
  const joint = (p: [number, number]) => `${f2(fitX(p[0]))} ${f2(torsoY(p[1]))}`;
  const turnUpper = (i: 0 | 1) => `rotate(${(i ? turns.R : turns.L)[0]} ${joint(fig.arms[i].shoulder)})`;
  const turnFore = (i: 0 | 1) => `${turnUpper(i)} rotate(${(i ? turns.R : turns.L)[1]} ${joint(fig.arms[i].elbow)})`;
  const posedArm = (i: 0 | 1) => {
    const [u, f] = [i ? armsPart.armR : armsPart.armL, (i ? armsPart.foreR : armsPart.foreL) + (i ? armsPart.handR : armsPart.handL)];
    return posed(i) ? `<g transform="${turnUpper(i)}">${u}</g><g transform="${turnFore(i)}">${f}</g>` : u + f;
  };
  // The floor the figure stands on: the backdrop's own colour a step
  // darker from a horizon behind the feet, as in a Snapchat profile scene.
  const floor = full && !opts.transparent && stage[3] > FLOOR - 34
    ? (() => {
        const hy = FLOOR - 34;
        // A scene brings its own floor (boards, a lawn); otherwise the
        // backdrop's colour a step darker or lighter.
        const ref = bgp?.floor ?? bgColor;
        const light = luminance(ref) > 0.6;
        const fc = bgp?.floor ?? (light ? shade(bgColor, -0.07) : shade(bgColor, 0.07));
        return (
          fillRect(stage[0], hy, stage[2] - stage[0], stage[3] - hy, fc) +
          (bgp?.floorFx ?? "") +
          fillRect(stage[0], hy, stage[2] - stage[0], 26, `url(#${uid}fl)`) +
          `<path d="M${stage[0]} ${hy} L${stage[2]} ${hy}" stroke="${light ? shade(ref, -0.16) : shade(ref, 0.18)}" stroke-width="1" opacity=".55"/>`
        );
      })()
    : "";
  const stagePart = floor + shadowPart;
  // The pose tips the head about the neck (the live avatar's head planes turn
  // about the same point). Inside the head-bob groups, so a bob animated on
  // them adds to the tilt instead of replacing it.
  const tilted = (inner: string) => (pose.tilt ? `<g transform="rotate(${pose.tilt} 100 150)">${inner}</g>` : inner);
  const headA =
    g("ears", ears + (longHair ? "" : earrings)) +
    g("head", path(head, skin)) +
    `<g clip-path="url(#${uid}h)">${faceShade}${g("marks", marksSvg(at(FACE_MARKS, c.marks).id, skin, uid))}</g>` +
    g("fhair", fh.under);
  // A pose can set where the eyes rest (the thinker looks up and away).
  const gazeAt = pose.gaze ? ` transform="translate(${pose.gaze[0]} ${pose.gaze[1]})"` : "";
  const gazed = (eyes: string) => (gazeAt ? eyes.split(`<g class="pfa-iris">`).join(`<g class="pfa-iris"${gazeAt}>`) : eyes);
  const eyesPart = g("eyes", `<g class="pfa-look">${gazed(eL.body + eR.body)}</g>`);
  const browsPart = g("brows", browSvg(at(BROW_STYLES, c.brows).id, browColor) + browPiercing(pierce));
  const mouthStyle = at(MOUTH_STYLES, c.mouth).id;
  const mouthPart = g("mouth", `<g transform="${MOUTH_FIT}">${mouthSvg(mouthStyle, skin, uid, uid, lipTint)}${lipPiercing(pierce, mouthStyle)}</g>`);
  const nosePart =
    g("nose", noseSvg(at(NOSE_STYLES, c.nose).id, skin) + nosePiercing(pierce)) +
    // The mustache is scaled with the mouth so it still covers the upper lip.
    g("fhair", fh.over ? `<g transform="${MOUTH_FIT}">${fh.over}</g>` : "");
  const glassesBack = g("glasses", glasses.arms);
  const hairFront = hair.front ? g("hair", `<g ${fit}><g${hairClip}>${hair.front}${gloss}</g></g>`) : "";
  const earFront = longHair ? g("ears", earrings) : "";
  const glassesFront = g("glasses", glasses.lenses);
  const hatFront = g("hat", hat.front ? `<g ${fit}>${hat.front}</g>` : "");
  const headB = nosePart + glassesBack + hairFront + earFront + glassesFront + hatFront;
  const hatSwing = hat.swing ? g("hat", `<g ${fit}>${hat.swing}</g>`) : "";

  if (opts.layers) {
    // Alternate faces for the live preview's reactions. Each is drawn whole,
    // with its own clip ids, so it can be laid over the face and taken away
    // again without touching the rest of the drawing.
    const face = (key: string, left: string, right: string, mouth: string) => {
      const u = `${uid}x${key}`;
      const l = eyeSvg(left, "L", iris, skin, ink, u, lidTint);
      const r = eyeSvg(right, "R", iris, skin, ink, u, lidTint);
      return (
        `<defs>${l.defs}${r.defs}</defs>` +
        `<g class="pfa-look">${gazed(l.body + r.body)}</g>` +
        `<g transform="${MOUTH_FIT}">${mouthSvg(mouth, skin, u, uid, lipTint)}${lipPiercing(pierce, mouth)}</g>`
      );
    };
    const openEye = ["happy", "hearts", "wink"].includes(eyeStyle) ? "classic" : eyeStyle;
    opts.layers({
      viewBox, defs,
      bg: bgPart,
      bgFx, bgFxKind: bgp?.fxKind ?? "",
      back: backPart,
      backSwing,
      shadow: stagePart,
      // Hands held in place (together, or one at the chin) answer a tap with
      // a bow rather than letting go to wave.
      pose: { L: turns.L, R: turns.R, tilt: pose.tilt ?? 0, clasp: pose.clasp !== undefined || pose.reach !== undefined, gaze: pose.gaze ?? [0, 0] },
      legs: legsPart,
      body: bodyPart,
      ...armsPart,
      headA, eyes: eyesPart, blinks, brows: browsPart, mouth: mouthPart, headB,
      nose: nosePart, glassesBack, hairFront, earFront, glasses: glassesFront, hat: hatFront,
      eyesClosed: blinks
        ? eyeSvg("closed", "L", iris, skin, ink, uid, lidTint).body + eyeSvg("closed", "R", iris, skin, ink, uid, lidTint).body
        : "",
      hatSwing, hatSwingKind: hat.swingClass === "pfa-float" ? "float" : hat.swing ? "tassel" : "",
      expressions: {
        joy: face("j", "happy", "happy", "laugh"),
        wink: face("w", openEye, "happy", "cheeky"),
        wow: face("o", "big", "big", "wow"),
        love: face("l", "hearts", "hearts", "grin"),
      },
      hand: handSvg(skin, outfitColor),
      holds: { L: !!carried(0), R: !!carried(1) },
    });
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid slice"` +
    ` class="pfa${opts.animated ? " pfa-anim" : ""}">` +
    `<defs>${defs}</defs>` +
    bgPart +
    (bgFx ? `<g class="${FX_CLASS[bgp?.fxKind ?? ""] ?? ""}">${bgFx}</g>` : "") +
    `<g class="pfa-headbob">${tilted(backPart + (backSwing ? `<g class="pfa-swing">${backSwing}</g>` : ""))}</g>` +
    stagePart +
    legsPart +
    `<g class="pfa-breathe">${bodyPart}</g>` +
    `<g class="pfa-headbob">${tilted(
      headA + (blinks ? `<g class="pfa-blink">${eyesPart}</g>` : eyesPart) + browsPart + mouthPart + headB +
      (hatSwing ? `<g class="${hat.swingClass ?? ""}">${hatSwing}</g>` : ""),
    )}</g>` +
    // The arms go in front of the head, so a hand raised beside the face
    // covers the hair falling past it (the live avatar stacks its planes the
    // same way).
    `<g class="pfa-breathe">${posedArm(0)}${posedArm(1)}</g>` +
    `</svg>`
  );
}

/**
 * One ear, at (x, y), with `o` pointing away from the face: the rim, the fold
 * inside it and the hollow, which the head covers on its inner side.
 */
function earSvg(x: number, y: number, o: number, skin: string): string {
  const fold = skinShadow(skin, 0.36);
  return (
    ell(x + o * 0.6, y, 7.2, 10.4, skin) +
    ell(x + o * 1.4, y + 0.6, 3, 5.4, skinShadow(skin, 0.24), ` opacity=".8"`) +
    path(taper(quad([x + o * 1.2, y - 7], [x + o * 6.4, y - 5.4], [x + o * 3.8, y + 4.2]), (t) => 1.9 * Math.sin(Math.PI * (0.1 + 0.8 * t)), 12), fold, ` opacity=".75"`) +
    // The lobe, lit.
    ell(x + o * 2.4, y + 7.2, 2.4, 1.8, mix(skin, "#ffffff", 0.3), ` opacity=".5"`)
  );
}

/** The mouth is drawn small and scaled up into place; the mustache follows it. */
const MOUTH_FIT = "matrix(1.14 0 0 1.14 -14 -17.4)";

/**
 * A hand raised beside the face, palm out, for the wave. The wrist sits at
 * (166, 160); the sleeve runs off the bottom of the frame.
 */
function handSvg(skin: string, sleeve: string): string {
  const crease = skinShadow(skin, 0.32);
  const finger = (d: string) =>
    `<path d="${d}" fill="none" stroke="${skin}" stroke-width="6.6" stroke-linecap="round"/>`;
  return (
    path("M151 206 L155.5 158 Q166 152.5 177 158 L183 206 Z", sleeve) +
    path("M154.6 161 Q166 155.5 177.6 161 L178.2 167.5 Q166 162.5 154 167.5 Z", shade(sleeve, -0.16)) +
    finger("M155.6 141 L146.6 131.6") +
    ell(165.6, 141, 12.4, 13.4, skin) +
    finger("M157.4 134 L155.6 118.4") +
    finger("M163.4 131.4 L163 113") +
    finger("M169.4 131.6 L170.4 114.4") +
    finger("M174.6 135.4 L177 121.8") +
    line("M160.4 129.6 L160 124 M166.4 128.8 L166.6 123.4 M172.2 130.6 L173 125.6", crease, 1.2, ` opacity=".7"`) +
    line("M158 146 Q164 150.5 171 147", crease, 1.3, ` opacity=".6"`) +
    line("M155 139 Q153.4 143 155.6 147", crease, 1.2, ` opacity=".55"`)
  );
}

export type AvatarExpression = "joy" | "wink" | "wow" | "love";

/**
 * The same drawing split into the planes that move independently. The live
 * preview stacks these as separate layers so every looping motion (the head
 * bob, breathing, blinking, a swinging tassel, a spinning background) is a
 * compositor transform of a whole layer. A transform inside one SVG can only
 * be honoured by repainting the entire drawing every frame, which at 4K held
 * the editor well under 60fps.
 */
export interface AvatarLayers {
  viewBox: string;
  /** Clip paths and gradients shared by every layer. Render once per document. */
  defs: string;
  bg: string;
  bgFx: string;
  bgFxKind: string;
  back: string;
  backSwing: string;
  /** The floor and the figure's shadow on it. */
  shadow: string;
  /**
   * How the pose turns each arm: [upper arm about the shoulder, forearm
   * about the elbow], degrees; how far it tips the head about the neck; and
   * whether it holds the hands together (a wave would pull them apart).
   */
  pose: { L: [number, number]; R: [number, number]; tilt: number; clasp: boolean; gaze: [number, number] };
  /** Legs, shoes and whatever is worn on the legs. */
  legs: string;
  body: string;
  /** Each arm in three pieces: the upper arm, the forearm, the hand, for the viewer's left and right. */
  armL: string;
  foreL: string;
  handL: string;
  armR: string;
  foreR: string;
  handR: string;
  /** Open hands, palm out, for waving. */
  palmL: string;
  palmR: string;
  headA: string;
  eyes: string;
  blinks: boolean;
  /** Brows and mouth are planes of their own so a reaction can move or swap them. */
  brows: string;
  mouth: string;
  /** Everything in front of the face, in one piece, for a single-plane renderer. */
  headB: string;
  /**
   * The same front, split by part, so a change to one (a new hat, new
   * glasses) can be animated on its own: nose and mustache, the glasses'
   * arms (under the hair), the hair, earrings worn over long hair, the
   * lenses, the hat.
   */
  nose: string;
  glassesBack: string;
  hairFront: string;
  earFront: string;
  glasses: string;
  hat: string;
  /** The eyes shut, for blinking; empty when the eyes do not blink. */
  eyesClosed: string;
  hatSwing: string;
  hatSwingKind: string;
  /** Faces for the reactions, each with its own defs, laid over eyes and mouth. */
  expressions: Record<AvatarExpression, string>;
  /** The waving hand, in front of everything. */
  hand: string;
  /** Which hands carry something (books, a tote), and so stay closed. */
  holds: { L: boolean; R: boolean };
}

export function renderAvatarLayers(c: AvatarConfig, opts: Omit<RenderOptions, "layers"> = {}): AvatarLayers {
  let out: AvatarLayers | null = null;
  renderAvatarSvg(c, { ...opts, layers: (l) => (out = l) });
  return out!;
}

/** Data URI for an `<img>`. Cached by the caller. */
export function avatarDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
