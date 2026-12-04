/**
 * Clothes, hats and glasses.
 *
 * Same coordinate system as the rest of the avatar: a 200-unit box, shoulders
 * at the bottom edge, eyes at (82, 96) and (118, 96). Colours arrive as a base
 * and every seam, shadow and highlight is derived from it, so each item works
 * in all twenty accent colours without a second drawing.
 */

import { crease, tieSvg } from "./clothes";
import { luminance, shade } from "./color";
import { linear, radial, softTurned } from "./svg";

const path = (d: string, fill: string, extra = "") => `<path d="${d}" fill="${fill}"${extra}/>`;
const line = (d: string, stroke: string, w: number, extra = "") =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const dot = (cx: number, cy: number, r: number, fill: string, extra = "") =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra}/>`;

const CHALK = "#F4F2EE";
const GOLD = "#F5C542";
const GOLD_D = "#C9962A";

/** A seam colour that stays visible on both very dark and very light cloth. */
const seam = (c: string) => (luminance(c) < 0.22 ? shade(c, 0.22) : shade(c, -0.22));

export function heartPath(cx: number, cy: number, s: number): string {
  return `M${cx} ${cy + s * 0.85} C${cx - s * 1.45} ${cy + s * 0.05} ${cx - s * 0.95} ${cy - s * 0.95} ${cx} ${cy - s * 0.3} C${cx + s * 0.95} ${cy - s * 0.95} ${cx + s * 1.45} ${cy + s * 0.05} ${cx} ${cy + s * 0.85} Z`;
}

export function starPath(cx: number, cy: number, R: number, r: number, n = 5, rot = -90): string {
  let d = "";
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? R : r;
    const a = ((rot + (i * 180) / n) * Math.PI) / 180;
    d += `${i === 0 ? "M" : "L"}${(cx + rad * Math.cos(a)).toFixed(2)} ${(cy + rad * Math.sin(a)).toFixed(2)} `;
  }
  return d + "Z";
}

/** Four-point twinkle, used for eye shine and background sparkles. */
export function sparklePath(cx: number, cy: number, s: number): string {
  return `M${cx} ${cy - s} Q${cx + s * 0.18} ${cy - s * 0.18} ${cx + s} ${cy} Q${cx + s * 0.18} ${cy + s * 0.18} ${cx} ${cy + s} Q${cx - s * 0.18} ${cy + s * 0.18} ${cx - s} ${cy} Q${cx - s * 0.18} ${cy - s * 0.18} ${cx} ${cy - s} Z`;
}

/* ------------------------------------------------------------------- neck */

export const NECK =
  "M82.5 110 L82.5 160 Q100 171 117.5 160 L117.5 110 Z";

/* ---------------------------------------------------------------- glasses */

export function glassesSvg(style: string, C: string, armTo: number): { arms: string; lenses: string; shadow: string } {
  const g = glassesParts(style, C, armTo);
  return { ...g, shadow: frameShadow(g.lenses) };
}

/**
 * The frames again as a flat silhouette, for the shadow they cast on the
 * face: glints dropped, clear lenses left out, everything else one colour
 * the renderer fills in for currentColor.
 */
function frameShadow(markup: string): string {
  return (markup.match(/<[^>]+\/>/g) ?? [])
    .filter((el) => !/#fff(fff)?"|#FFF2B0"/i.test(el))
    .map((el) => {
      let out = el;
      if (/fill-opacity="/.test(out)) out = out.replace(/ fill="[^"]*"/, ' fill="none"').replace(/ fill-opacity="[^"]*"/, "");
      return out
        .replace(/ fill="(?!none)[^"]*"/g, ' fill="currentColor"')
        .replace(/ stroke="(?!none)[^"]*"/g, ' stroke="currentColor"')
        .replace(/ (stroke-)?opacity="[^"]*"/g, "");
    })
    .join("");
}

function glassesParts(style: string, C: string, armTo: number): { arms: string; lenses: string } {
  if (style === "none") return { arms: "", lenses: "" };
  const frame = C;
  const arms = line(`M70 94 L${100 - armTo + 2} 92 M130 94 L${100 + armTo - 2} 92`, frame, 2.4);
  const glare = (x: number) => line(`M${x - 5} 90 L${x - 1} 87`, "#ffffff", 1.6, ` opacity=".7"`);
  const tint = ` fill="#ffffff" fill-opacity=".14"`;
  const bridge = (w = 2.4) => line("M93 94 Q100 90 107 94", frame, w);

  switch (style) {
    case "round":
      return {
        arms,
        lenses:
          `<circle cx="82" cy="96" r="11"${tint} stroke="${frame}" stroke-width="2.4"/>` +
          `<circle cx="118" cy="96" r="11"${tint} stroke="${frame}" stroke-width="2.4"/>` +
          bridge() + glare(82) + glare(118),
      };
    case "square":
      return {
        arms,
        lenses:
          `<rect x="69.5" y="87" width="25" height="18" rx="4"${tint} stroke="${frame}" stroke-width="2.6"/>` +
          `<rect x="105.5" y="87" width="25" height="18" rx="4"${tint} stroke="${frame}" stroke-width="2.6"/>` +
          bridge(2.6) + glare(80) + glare(116),
      };
    case "bold":
      return {
        arms: line(`M68 93 L${100 - armTo + 2} 92 M132 93 L${100 + armTo - 2} 92`, frame, 3.4),
        lenses:
          `<rect x="68.5" y="86" width="27" height="20" rx="7"${tint} stroke="${frame}" stroke-width="4.4"/>` +
          `<rect x="104.5" y="86" width="27" height="20" rx="7"${tint} stroke="${frame}" stroke-width="4.4"/>` +
          line("M95 93 Q100 90 105 93", frame, 4) + glare(80) + glare(116),
      };
    case "cateye": {
      const l = "M67 85 Q80 84 94 89 Q95 101 87 105 Q78 107 72 101 Q68 95 67 85 Z";
      const r = "M133 85 Q120 84 106 89 Q105 101 113 105 Q122 107 128 101 Q132 95 133 85 Z";
      return {
        arms,
        lenses: path(l, "#ffffff", ` fill-opacity=".14" stroke="${frame}" stroke-width="3" stroke-linejoin="round"`) +
          path(r, "#ffffff", ` fill-opacity=".14" stroke="${frame}" stroke-width="3" stroke-linejoin="round"`) +
          bridge(2.6) + glare(82) + glare(118),
      };
    }
    case "aviator": {
      const l = "M69 88 Q82 85 94 89 Q96 104 85 107 Q72 108 70 96 Z";
      const r = "M131 88 Q118 85 106 89 Q104 104 115 107 Q128 108 130 96 Z";
      const lens = ` fill="#5B6B7A" fill-opacity=".5" stroke="${frame}" stroke-width="2"`;
      return {
        arms,
        lenses: `<path d="${l}"${lens}/><path d="${r}"${lens}/>` +
          line("M94 90 L106 90 M93 95 Q100 92 107 95", frame, 1.8) + glare(80) + glare(116),
      };
    }
    case "shades": {
      const l = "M68 88 L95 88 L93 101 Q90 106 81 106 Q71 106 70 100 Z";
      const r = "M132 88 L105 88 L107 101 Q110 106 119 106 Q129 106 130 100 Z";
      return {
        arms: line(`M68 91 L${100 - armTo + 2} 91 M132 91 L${100 + armTo - 2} 91`, frame, 3),
        lenses: path(l, "#17171d", ` stroke="${frame}" stroke-width="2.6" stroke-linejoin="round"`) +
          path(r, "#17171d", ` stroke="${frame}" stroke-width="2.6" stroke-linejoin="round"`) +
          line("M94 91 L106 91", frame, 3) +
          line("M74 92 L80 100 M110 92 L116 100", "#ffffff", 2, ` opacity=".35"`),
      };
    }
    case "hearts":
      return {
        arms,
        lenses: path(heartPath(82, 96, 13.5), C, ` fill-opacity=".9" stroke="${shade(C, -0.25)}" stroke-width="2"`) +
          path(heartPath(118, 96, 13.5), C, ` fill-opacity=".9" stroke="${shade(C, -0.25)}" stroke-width="2"`) +
          line("M93 92 L107 92", shade(C, -0.25), 2.4) +
          `<ellipse cx="76" cy="91" rx="3" ry="2" fill="#fff" opacity=".7"/><ellipse cx="112" cy="91" rx="3" ry="2" fill="#fff" opacity=".7"/>`,
      };
    case "stars":
      return {
        arms,
        lenses: path(starPath(82, 97, 13.5, 6.4), C, ` stroke="${shade(C, -0.25)}" stroke-width="2" stroke-linejoin="round"`) +
          path(starPath(118, 97, 13.5, 6.4), C, ` stroke="${shade(C, -0.25)}" stroke-width="2" stroke-linejoin="round"`) +
          line("M93 94 L107 94", shade(C, -0.25), 2.4) +
          dot(78, 92, 1.8, "#fff", ` opacity=".75"`) + dot(114, 92, 1.8, "#fff", ` opacity=".75"`),
      };
    case "visor":
      return {
        arms: line(`M64 92 L${100 - armTo + 2} 91 M136 92 L${100 + armTo - 2} 91`, shade(C, -0.3), 3),
        lenses: path("M63 87 Q100 79 137 87 L135 103 Q100 111 65 103 Z", C, ` fill-opacity=".88" stroke="${shade(C, -0.3)}" stroke-width="2"`) +
          path("M68 89 Q100 83 132 89 L131 93 Q100 87 69 93 Z", "#ffffff", ` opacity=".45"`),
      };
    case "rimless":
      return {
        arms: line(`M71 94 L${100 - armTo + 2} 92 M129 94 L${100 + armTo - 2} 92`, frame, 1.6),
        lenses:
          `<rect x="70" y="88" width="24" height="17" rx="6" fill="#ffffff" fill-opacity=".12" stroke="${frame}" stroke-width="1" stroke-opacity=".55"/>` +
          `<rect x="106" y="88" width="24" height="17" rx="6" fill="#ffffff" fill-opacity=".12" stroke="${frame}" stroke-width="1" stroke-opacity=".55"/>` +
          line("M94 94 Q100 91 106 94", frame, 1.6) + glare(80) + glare(116),
      };
    case "retro":
      return {
        arms,
        lenses:
          `<circle cx="82" cy="96" r="11" fill="${C}" fill-opacity=".42" stroke="${shade(C, -0.35)}" stroke-width="2.2"/>` +
          `<circle cx="118" cy="96" r="11" fill="${C}" fill-opacity=".42" stroke="${shade(C, -0.35)}" stroke-width="2.2"/>` +
          line("M93 94 Q100 90 107 94", shade(C, -0.35), 2.2) + glare(82) + glare(118),
      };
    case "goggles": {
      const lens = "M62 82 Q100 74 138 82 Q142 98 132 108 Q116 112 108 104 Q100 98 92 104 Q84 112 68 108 Q58 98 62 82 Z";
      return {
        arms: line(`M48 92 L${100 - armTo - 6} 92 M152 92 L${100 + armTo + 6} 92`, "#2B2D35", 7),
        lenses:
          line("M48 92 L62 90 M152 92 L138 90", "#2B2D35", 7) +
          path(lens, C, ` fill-opacity=".85" stroke="#2B2D35" stroke-width="3.2" stroke-linejoin="round"`) +
          path("M68 86 Q100 79 132 86 L131 91 Q100 84 69 91 Z", "#ffffff", ` opacity=".5"`) +
          line("M74 102 L84 92", "#ffffff", 2, ` opacity=".4"`),
      };
    }
    case "monocle":
      return {
        arms: "",
        lenses:
          `<circle cx="118" cy="96" r="11.5" fill="#ffffff" fill-opacity=".14" stroke="${GOLD}" stroke-width="2.6"/>` +
          line("M128 103 Q140 120 134 150", GOLD, 1.2) +
          glare(118),
      };
    default:
      return { arms: "", lenses: "" };
  }
}

/* ---------------------------------------------------------------- headwear */

/**
 * The hijab is one piece of cloth: over the crown, round the face, and down
 * over the shoulders to a hem that curves across the chest.
 */
const HIJAB =
  "M100 29 C60 29 43 64 45 102 C46 128 52 150 61 165 C58 177 55 186 53 193 " +
  "Q100 216 147 193 C145 186 142 177 139 165 C148 150 154 128 155 102 C157 64 140 29 100 29 Z";
const HIJAB_FACE = "M100 50 C78 50 63 69 63 94 C63 121 79 139 100 139 C121 139 137 121 137 94 C137 69 122 50 100 50 Z";
const CLOTH_LIT = "#ffffff";
const CLOTH_DARK = "#120a1c";

/** The hijab's clips and shading, for the renderer's defs. */
export function hijabDefs(uid: string): string {
  const L = CLOTH_LIT;
  const D = CLOTH_DARK;
  return (
    `<clipPath id="${uid}hj"><path d="${HIJAB}"/></clipPath>` +
    `<clipPath id="${uid}hjf"><path d="${HIJAB_FACE}"/></clipPath>` +
    // Round across, like the clothes: both sides turn away, the light falls
    // left of centre.
    linear(`${uid}hjx`, 45, 0, 155, 0, [
      [0, D, 0.2], [0.1, D, 0], [0.13, L, 0], [0.3, L, 0.17], [0.5, L, 0],
      [0.53, D, 0], [0.8, D, 0.32], [0.93, D, 0.44], [1, D, 0.27],
    ]) +
    // Lit on the crown, deeper where the cloth falls under the chin and over
    // the chest.
    linear(`${uid}hjy`, 0, 29, 0, 214, [[0, L, 0.2], [0.24, L, 0], [0.5, D, 0], [1, D, 0.3]]) +
    // The rolled edge round the face catches the light on its upper left.
    linear(`${uid}hjr`, 66, 54, 134, 136, [[0, L, 0.42], [0.5, L, 0.14], [1, L, 0]]) +
    radial(`${uid}hjl`, 0, 0, 1, [[0, L, 0.4], [0.6, L, 0.14], [1, L, 0]])
  );
}

export interface HeadwearLayers {
  back?: string;
  front?: string;
  /** Painted in the face's shadow tone, clipped to the face. A brim's shade. */
  faceShadow?: string;
  /** Hair above this y is under the hat and is not drawn. */
  hairClipY?: number;
  /**
   * The hat's width, left and right edge. Hair outside it rises a little above
   * the hat line in a rounded puff, so volume (an afro, long curls) bulges out
   * under the brim the way it does in life instead of being sliced flat.
   */
  hatSpan?: [number, number];
  hidesHair?: boolean;
  hidesEars?: boolean;
  /** A part that moves on its own (a tassel, a halo). */
  swing?: string;
  /** Which idle motion the moving part gets. */
  swingClass?: string;
}

/**
 * `F` is the paint for the hat's main shapes: by default the flat colour, from
 * the renderer a gradient of it, lit at the crown and deeper toward the brim.
 */
export function headwearSvg(style: string, C: string, hair: string, F: string = C, uid = ""): HeadwearLayers {
  const E = seam(C);
  const Lc = shade(C, 0.24);
  switch (style) {
    case "beanie":
    case "pombeanie": {
      let ribs = "";
      for (let x = 52; x <= 148; x += 6) ribs += `M${x} ${66 - Math.abs(100 - x) * 0.05} l0 12 `;
      return {
        hairClipY: 72,
        hatSpan: [46, 154],
        front:
          path("M48 74 C46 38 70 17 100 17 C130 17 154 38 152 74 Z", F) +
          line("M72 30 Q74 50 70 66 M100 19 L100 64 M128 30 Q126 50 130 66", E, 1.6, ` opacity=".4"`) +
          path("M45 66 Q100 57 155 66 L155 81 Q100 72 45 81 Z", E) +
          line(ribs, shade(E, -0.18), 1.2, ` opacity=".45"`) +
          (style === "pombeanie"
            ? dot(100, 15, 12, Lc) +
              [0, 60, 120, 180, 240, 300]
                .map((a) => dot(100 + 9 * Math.cos((a * Math.PI) / 180), 15 + 9 * Math.sin((a * Math.PI) / 180), 5, Lc))
                .join("") +
              line("M95 11 Q100 8 105 11", "#ffffff", 1.6, ` opacity=".5"`)
            : ""),
      };
    }

    case "cap":
      return {
        hairClipY: 74,
        hatSpan: [48, 152],
        faceShadow: "M30 76 Q100 66 170 76 L170 88 Q100 78 30 88 Z",
        front:
          path("M51 75 C49 38 72 19 100 19 C128 19 151 38 149 75 Q100 67 51 75 Z", F) +
          line("M100 21 L100 69 M73 30 Q79 50 77 71 M127 30 Q121 50 123 71", E, 1.4, ` opacity=".45"`) +
          dot(100, 20.5, 3.6, E) +
          dot(100, 48, 9, Lc) +
          line("M97 53 L97 43 L101.5 43 Q105 43 105 46.5 Q105 50 101.5 50 L97 50", F, 2.4) +
          path("M46 72 Q100 60 154 72 Q162 80 152 85 Q100 75 48 85 Q38 80 46 72 Z", E) +
          line("M50 80 Q100 70 150 80", shade(E, -0.2), 1.2, ` opacity=".5"`),
      };

    case "backcap":
      return {
        hairClipY: 72,
        hatSpan: [48, 152],
        front:
          path("M49 77 C47 38 72 21 100 21 C128 21 153 38 151 77 Q100 69 49 77 Z", F) +
          line("M100 22 L100 60 M74 31 Q80 50 78 72 M126 31 Q120 50 122 72", E, 1.4, ` opacity=".45"`) +
          dot(100, 22, 3.6, E) +
          path("M88 74 Q88 59 100 59 Q112 59 112 74 Z", hair) +
          line("M86 67 L114 67", E, 3) +
          line("M49 77 Q100 69 151 77", E, 3.4),
      };

    case "bucket":
      return {
        hairClipY: 76,
        hatSpan: [40, 160],
        faceShadow: "M36 80 Q100 70 164 80 L164 94 Q100 84 36 94 Z",
        front:
          path("M60 68 C58 36 76 23 100 23 C124 23 142 36 140 68 Z", F) +
          path("M59 60 Q100 53 141 60 L141 68 Q100 61 59 68 Z", E) +
          path("M38 78 C42 62 158 62 162 78 C166 88 150 90 140 84 C120 76 80 76 60 84 C50 90 34 88 38 78 Z", F) +
          line("M45 78 C60 69 140 69 155 78", E, 1.1, ` stroke-dasharray="2.4 2.4" opacity=".7"`),
      };

    case "grad":
      return {
        hairClipY: 56,
        hatSpan: [37, 163],
        front:
          path("M58 64 C58 44 76 36 100 36 C124 36 142 44 142 64 Q100 56 58 64 Z", F) +
          path("M37 36 L100 55 L163 36 L163 40.5 L100 59.5 L37 40.5 Z", shade(C, -0.25)) +
          path("M100 17 L163 36 L100 55 L37 36 Z", F) +
          line("M100 17 L163 36", Lc, 1.4, ` opacity=".7"`) +
          dot(100, 36, 3.2, GOLD) +
          line("M100 36 Q130 38 147 44", GOLD, 2),
        swingClass: "pfa-tassel",
        swing:
          line("M147 44 L148 66", GOLD, 2) +
          path("M143.5 64 L152.5 64 L154 81 L142 81 Z", GOLD) +
          line("M145.5 68 L145 80 M148 68 L148 80 M150.5 68 L151 80", GOLD_D, 1),
      };

    case "headphones":
      return {
        hidesEars: true,
        front:
          line("M51 96 C45 42 70 21 100 21 C130 21 155 42 149 96", F, 7) +
          line("M77 26 Q100 17 123 26", E, 10) +
          `<rect x="37" y="81" width="21" height="36" rx="9" fill="${C}"/>` +
          `<rect x="52" y="85" width="9" height="28" rx="4" fill="${E}"/>` +
          `<rect x="142" y="81" width="21" height="36" rx="9" fill="${C}"/>` +
          `<rect x="139" y="85" width="9" height="28" rx="4" fill="${E}"/>` +
          line("M42 90 L42 108 M158 90 L158 108", Lc, 2.2, ` opacity=".6"`),
      };

    case "headband":
      return {
        front:
          path("M52 75 Q100 60 148 75 L148 86 Q100 71 52 86 Z", F) +
          line("M52 80.5 Q100 65.5 148 80.5", Lc, 1.6, ` opacity=".7"`) +
          path("M146 77 L162 70 L159 84 Z", F) +
          path("M146 82 L159 95 L149 96 Z", E),
      };

    case "crown":
      return {
        front:
          path("M66 54 L62 25 L80 40 L92 16 L100 35 L108 16 L120 40 L138 25 L134 54 Q100 48 66 54 Z", GOLD) +
          path("M66 54 Q100 48 134 54 L134 61 Q100 55 66 61 Z", GOLD_D) +
          dot(62, 25, 3, GOLD) + dot(92, 16, 3, GOLD) + dot(108, 16, 3, GOLD) + dot(138, 25, 3, GOLD) +
          dot(80, 53.5, 3, "#FF4D5E") + dot(100, 51.5, 3.8, C) + dot(120, 53.5, 3, "#2ECC8F") +
          line("M74 34 L78 46", "#FFF2B0", 1.8, ` opacity=".8"`),
      };

    case "flowers": {
      const petals = [C, "#FFD93D", "#FFFFFF", "#FF8FB8", F, "#FFFFFF", "#FFD93D"];
      let s = "";
      for (let i = 0; i < 7; i++) {
        const a = ((200 + (140 * i) / 6) * Math.PI) / 180;
        const x = 100 + 46 * Math.cos(a);
        const y = 68 + 30 * Math.sin(a);
        if (i < 6) {
          const a2 = ((200 + (140 * (i + 0.5)) / 6) * Math.PI) / 180;
          s += `<ellipse cx="${(100 + 47 * Math.cos(a2)).toFixed(1)}" cy="${(70 + 30 * Math.sin(a2)).toFixed(1)}" rx="5" ry="2.6" fill="#4CAF50" transform="rotate(${((a2 * 180) / Math.PI + 90).toFixed(0)} ${(100 + 47 * Math.cos(a2)).toFixed(1)} ${(70 + 30 * Math.sin(a2)).toFixed(1)})"/>`;
        }
        for (let p = 0; p < 5; p++) {
          const pa = (p * 72 * Math.PI) / 180;
          s += dot(+(x + 4.4 * Math.cos(pa)).toFixed(1), +(y + 4.4 * Math.sin(pa)).toFixed(1), 4, petals[i]);
        }
        s += dot(+x.toFixed(1), +y.toFixed(1), 2.8, "#FFB020");
      }
      return { front: s };
    }

    case "catears":
      return {
        front:
          line("M54 72 C56 40 76 28 100 28 C124 28 144 40 146 72", F, 4) +
          path("M56 50 L59 14 L86 36 Z", F, ` stroke="${C}" stroke-width="3" stroke-linejoin="round"`) +
          path("M62 43 L63.5 24 L78 36 Z", "#FF9EC4") +
          path("M144 50 L141 14 L114 36 Z", F, ` stroke="${C}" stroke-width="3" stroke-linejoin="round"`) +
          path("M138 43 L136.5 24 L122 36 Z", "#FF9EC4"),
      };

    case "beret":
      return {
        hairClipY: 58,
        hatSpan: [43, 157],
        front:
          path("M43 62 C37 42 68 25 104 27 C141 29 165 44 157 60 C149 71 57 73 43 62 Z", F) +
          line("M47 62 C66 71 140 71 154 60", E, 3) +
          line("M104 27 L106 19", F, 3.2) +
          line("M66 40 Q88 30 112 32", Lc, 2.6, ` opacity=".5"`),
      };

    case "hijab": {
      const cloth = `${HIJAB} ${HIJAB_FACE}`;
      // A rim of the face outline, grown about the middle of the face.
      const rim = (k: number, stroke: string, w: number, extra = "") =>
        `<g transform="matrix(${k} 0 0 ${k} ${(100 - 100 * k).toFixed(2)} ${(94.5 - 94.5 * k).toFixed(2)})">` +
        line(HIJAB_FACE, stroke, w, extra) + `</g>`;
      return {
        hidesHair: true,
        hidesEars: true,
        front:
          // The hem's shadow on whatever it hangs over.
          softTurned(`${uid}ao`, 100, 204, 50, 9, 0, ` opacity=".7"`) +
          path(cloth, C, ` fill-rule="evenodd"`) +
          path(cloth, `url(#${uid}hjx)`, ` fill-rule="evenodd"`) +
          path(cloth, `url(#${uid}hjy)`, ` fill-rule="evenodd"`) +
          `<g clip-path="url(#${uid}hj)">` +
          softTurned(`${uid}hjl`, 80, 45, 24, 11, -24) +
          // The chin's shadow where the cloth wraps under it.
          softTurned(`${uid}ao`, 100, 144, 30, 8, 0, ` opacity=".55"`) +
          // Gathered under the chin and round the neck.
          crease([[70, 141], [101, 163], [130, 140]], 3.2, CLOTH_DARK, CLOTH_LIT, 0.26) +
          crease([[62, 158], [96, 186], [134, 161]], 2.8, CLOTH_DARK, CLOTH_LIT, 0.26) +
          crease([[80, 181], [105, 199], [133, 177]], 2.2, CLOTH_DARK, CLOTH_LIT, 0.2) +
          // Falling from the temples to the shoulders, and one across the crown.
          crease([[51, 94], [52, 138], [64, 167]], 2.6, CLOTH_DARK, CLOTH_LIT, 0.26) +
          crease([[149, 94], [148, 138], [136, 167]], 2.6, CLOTH_DARK, CLOTH_LIT, 0.26) +
          crease([[99, 32], [83, 40], [72, 61]], 2.2, CLOTH_DARK, CLOTH_LIT, 0.2) +
          `</g>` +
          // The cloth's edge rolls over: lit along its top, a crease behind it.
          rim(1.12, CLOTH_DARK, 1.6, ` opacity=".2"`) +
          rim(1.06, `url(#${uid}hjr)`, 3) +
          line(HIJAB_FACE, E, 1.4, ` opacity=".45"`) +
          // And shades the face just inside it.
          `<g clip-path="url(#${uid}hjf)">` +
          line(HIJAB_FACE, "#2a140c", 12, ` opacity=".09"`) +
          line(HIJAB_FACE, "#2a140c", 5, ` opacity=".12"`) +
          `</g>`,
      };
    }

    case "turban":
      return {
        hairClipY: 72,
        hatSpan: [47, 153],
        front:
          path("M47 79 C41 36 70 13 100 13 C130 13 159 36 153 79 Q100 62 47 79 Z", F) +
          line("M53 70 Q84 40 147 32 M55 55 Q100 30 150 52 M58 77 Q100 50 142 72", E, 2, ` opacity=".5"`) +
          line("M88 69 L100 52 L112 69", E, 2.2) +
          line("M70 30 Q86 20 104 20", Lc, 3, ` opacity=".45"`),
      };

    case "halo":
      return {
        swingClass: "pfa-float",
        swing:
          `<ellipse cx="100" cy="21" rx="30" ry="7" fill="none" stroke="${GOLD}" stroke-width="4.5"/>` +
          `<ellipse cx="100" cy="20" rx="27" ry="5" fill="none" stroke="#FFF2B0" stroke-width="1.4" opacity=".8"/>`,
      };

    case "visor":
      return {
        faceShadow: "M34 78 Q100 68 166 78 L166 90 Q100 80 34 90 Z",
        front:
          path("M52 72 Q100 59 148 72 L148 80 Q100 67 52 80 Z", F) +
          path("M48 76 Q100 64 152 76 Q160 84 150 89 Q100 78 50 89 Q40 84 48 76 Z", E),
      };

    case "bow":
      return {
        front:
          path("M124 40 C112 24 96 28 99 41 C101 50 114 49 124 40 Z", F) +
          path("M124 40 C136 24 152 30 148 43 C145 52 132 49 124 40 Z", F) +
          line("M108 36 Q114 40 118 41 M140 36 Q134 40 130 41", E, 1.4, ` opacity=".6"`) +
          `<ellipse cx="124" cy="40.5" rx="5.6" ry="6.2" fill="${E}"/>` +
          line("M104 32 Q108 30 112 31", "#ffffff", 1.6, ` opacity=".5"`),
      };

    case "tiara":
      return {
        front:
          line("M62 66 Q100 46 138 66", GOLD, 3) +
          path("M84 56 L89 42 L95 51 L100 34 L105 51 L111 42 L116 56 Q100 50 84 56 Z", GOLD) +
          line("M86 55 L89 44 M114 55 L111 44", GOLD_D, 1, ` opacity=".7"`) +
          dot(100, 43, 3.4, C) + dot(89, 47, 2, "#ffffff") + dot(111, 47, 2, "#ffffff") +
          dot(99, 42, 1, "#ffffff", ` opacity=".8"`),
      };

    case "party": {
      // Tipped back on the crown; the pom stays inside the frame, which starts at y=12.
      const cone = "M80 56 L104 22 L126 52 Q103 62 80 56 Z";
      return {
        front:
          path(cone, C) +
          line("M90 42 L114 52 M96 33 L120 46 M86 50 L104 57", Lc, 3, ` opacity=".75"`) +
          dot(98, 40, 1.8, "#FFD93D") + dot(110, 37, 1.8, "#ffffff") + dot(104, 50, 1.8, "#FFD93D") +
          line("M80 56 Q103 62 126 52", E, 2.4),
        swingClass: "pfa-float",
        swing:
          dot(104, 21, 5.6, "#FFD93D") +
          dot(100.5, 19.5, 2.6, "#FF5FA8") + dot(107.5, 20, 2.6, "#3D8BFF") + dot(104, 25, 2.6, "#2ECC8F"),
      };
    }

    case "bandana": {
      let dots = "";
      for (const [x, y] of [[70, 50], [86, 38], [100, 46], [114, 36], [130, 50], [78, 64], [122, 62], [100, 28]])
        dots += dot(x, y, 2.4, CHALK, ` opacity=".85"`) + dot(x + 3, y + 3, 1.2, CHALK, ` opacity=".7"`);
      return {
        hairClipY: 70,
        hatSpan: [48, 152],
        front:
          path("M50 77 C46 40 70 21 100 21 C130 21 154 40 150 77 Q100 63 50 77 Z", F) +
          dots +
          line("M50 77 Q100 63 150 77", E, 2.4) +
          path("M146 70 L166 64 L160 80 Z", F) +
          path("M147 76 L161 93 L150 94 Z", E),
      };
    }

    case "sunnies": {
      const l = "M66 50 L94 53 L92 63 Q88 67 80 67 Q71 66 69 61 Z";
      const r = "M134 50 L106 53 L108 63 Q112 67 120 67 Q129 66 131 61 Z";
      return {
        front:
          line("M66 52 L56 66 M134 52 L144 66", F, 2.6) +
          path(l, "#17171d", ` stroke="${C}" stroke-width="2.6" stroke-linejoin="round"`) +
          path(r, "#17171d", ` stroke="${C}" stroke-width="2.6" stroke-linejoin="round"`) +
          line("M94 55 Q100 52 106 55", F, 2.6) +
          line("M72 55 L77 62 M112 56 L117 63", "#ffffff", 1.8, ` opacity=".35"`),
      };
    }

    case "headset":
      return {
        hidesEars: true,
        front:
          line("M51 96 C45 42 70 21 100 21 C130 21 155 42 149 96", "#2B2D35", 7) +
          line("M77 26 Q100 17 123 26", F, 9) +
          `<rect x="35" y="80" width="23" height="38" rx="10" fill="#2B2D35"/>` +
          `<rect x="142" y="80" width="23" height="38" rx="10" fill="#2B2D35"/>` +
          `<circle cx="46.5" cy="99" r="6.5" fill="none" stroke="${C}" stroke-width="2.4"/>` +
          `<circle cx="153.5" cy="99" r="6.5" fill="none" stroke="${C}" stroke-width="2.4"/>` +
          line("M44 112 Q50 134 80 133", "#2B2D35", 3) +
          `<ellipse cx="82.5" cy="133" rx="4.5" ry="3.4" fill="${C}"/>`,
      };

    case "clips":
      return {
        front:
          `<rect x="62" y="54" width="14" height="5" rx="2.5" fill="${C}" transform="rotate(-28 69 56.5)"/>` +
          `<rect x="70" y="46" width="14" height="5" rx="2.5" fill="#FFD93D" transform="rotate(-24 77 48.5)"/>` +
          `<rect x="58" y="64" width="13" height="5" rx="2.5" fill="#7DD3FC" transform="rotate(-34 64.5 66.5)"/>` +
          path(starPath(130, 50, 6, 2.7), "#FF5FA8") +
          dot(128.6, 48.6, 1, "#ffffff", ` opacity=".7"`),
      };

    default:
      return {};
  }
}

/* --------------------------------------------------------------- neckwear */

/** Points along the curve a necklace hangs in, from one side of the neck to the other. */
function drape(n: number, sag: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = (1 - t) * (1 - t) * 85 + 2 * (1 - t) * t * 100 + t * t * 115;
    const y = (1 - t) * (1 - t) * 150 + 2 * (1 - t) * t * (150 + sag) + t * t * 150;
    out.push([+x.toFixed(1), +y.toFixed(1)]);
  }
  return out;
}

/** Worn at the neck, over the outfit. */
/**
 * Neckwear on the full figure. The long pieces (a tie down to the belt, a
 * scarf's hanging ends, a lanyard's card) are drawn for the whole torso; the
 * rest sit at the collar and keep the shapes they were first drawn with.
 */
export function neckwearSvg(style: string, C: string, uid: string): string {
  const E = seam(C);
  switch (style) {
    case "tie":
      return tieSvg(C, uid);
    case "scarf": {
      let knit = "";
      for (let y = 176; y < 248; y += 6) knit += `M110 ${y} L122 ${y + 1} `;
      return (
        path("M108 160 L124 158 L126 248 L110 250 Z", C) +
        path("M117 160 L124 158 L126 248 L119 249 Z", "#140b1f", ` opacity=".12"`) +
        line(knit, E, 0.8, ` opacity=".45"`) +
        line("M111 250 l0 6 M115 250 l0 6 M119 250 l0 6 M123 249 l0 6", E, 1.4) +
        path("M77.6 141 Q100 155 122.4 141 L125.6 157 Q100 173 74.4 157 Z", C) +
        line("M83 147 L82 160 M92 150 L92 165 M108 150 L108 165 M117 147 L118 160", E, 1.6, ` opacity=".55"`) +
        path("M96 160 L110 158 L114 196 L100 200 Z", shade(C, 0.05)) +
        line("M100 166 L103 196 M106 164 L109 194", E, 1, ` opacity=".45"`)
      );
    }
    case "lanyard":
      return (
        line("M86 150 Q90 190 98.6 222 M114 150 Q110 190 101.4 222", C, 2.6) +
        `<rect x="97" y="218" width="6" height="6" rx="1.4" fill="#B8BEC6"/>` +
        `<rect x="88" y="224" width="24" height="31" rx="2.6" fill="${CHALK}"/>` +
        `<rect x="88" y="224" width="24" height="7" rx="2.2" fill="${C}"/>` +
        `<rect x="91.4" y="234" width="8" height="9.4" rx="1.2" fill="#9AA3AF"/>` +
        line("M102 236 h7 M102 240 h5 M91.4 248 h17", "#9AA3AF", 1.2)
      );
    default:
      return `<g transform="matrix(1.1 0 0 1 -10 -6)">${collarNeckwear(style, C)}</g>`;
  }
}

function collarNeckwear(style: string, C: string): string {
  const E = seam(C);
  const Lc = shade(C, 0.24);
  switch (style) {
    case "chain":
      return line("M85 150 Q100 178 115 150", GOLD_D, 2.8) + line("M85 150 Q100 178 115 150", GOLD, 1.8, ` stroke-dasharray="2.2 1.2"`);
    case "pearls":
      return drape(12, 26).map(([x, y]) => dot(x, y, 2.1, "#FBF7EE") + dot(x - 0.6, y - 0.6, 0.7, "#ffffff")).join("");
    case "bowtie":
      return (
        path("M100 161 L87 153 Q85 161 87 169 Z", C) +
        path("M100 161 L113 153 Q115 161 113 169 Z", C) +
        line("M90 157 L95 160 M110 157 L105 160", E, 1.2, ` opacity=".6"`) +
        `<rect x="96.5" y="157" width="7" height="8" rx="2" fill="${E}"/>`
      );
    case "tie":
      return (
        path("M95.5 157 L104.5 157 L103 165 L97 165 Z", E) +
        path("M97 165 L103 165 L107 192 L100 200 L93 192 Z", C) +
        line("M98.5 172 L104 180 M97 182 L104.5 190", Lc, 1.6, ` opacity=".55"`)
      );
    case "scarf":
      return (
        path("M80 147 Q100 160 120 147 L123 162 Q100 177 77 162 Z", C) +
        path("M106 166 L116 199 L102 200 L98 170 Z", E) +
        line("M85 152 L84 165 M93 155 L93 169 M107 155 L107 169 M115 152 L116 165", E, 1.6, ` opacity=".6"`) +
        line("M104 196 l-1 4 M108 196 l0 4 M112 196 l1 4", E, 1.2)
      );
    case "lanyard":
      return (
        line("M88 152 L95 168 M112 152 L105 168", C, 2.6) +
        `<rect x="91" y="167" width="18" height="14" rx="2" fill="${CHALK}"/>` +
        `<rect x="91" y="167" width="18" height="4" rx="1.5" fill="${C}"/>` +
        `<rect x="93.5" y="173" width="5" height="5.5" rx="1" fill="#9AA3AF"/>` +
        line("M101 174 h6 M101 177 h4", "#9AA3AF", 1.2)
      );
    case "pendant":
      return line("M86 150 Q100 172 114 150", GOLD, 1.2) + path(starPath(100, 166, 5, 2.2), GOLD, ` stroke="${GOLD_D}" stroke-width=".6"`);
    case "choker":
      return (
        path("M86 145 Q100 151 114 145 L114 150 Q100 156 86 150 Z", C) +
        dot(100, 155.5, 2.4, GOLD) +
        line("M88 146.5 Q100 152 112 146.5", Lc, 1, ` opacity=".6"`)
      );
    case "phones":
      return (
        line("M76 160 Q100 178 124 160", "#2B2D35", 4) +
        `<rect x="62" y="152" width="18" height="15" rx="6" fill="${C}" transform="rotate(-14 71 159.5)"/>` +
        `<rect x="120" y="152" width="18" height="15" rx="6" fill="${C}" transform="rotate(14 129 159.5)"/>` +
        `<rect x="66" y="156" width="10" height="8" rx="3.5" fill="${E}" transform="rotate(-14 71 160)"/>` +
        `<rect x="124" y="156" width="10" height="8" rx="3.5" fill="${E}" transform="rotate(14 129 160)"/>`
      );
    default:
      return "";
  }
}
