/**
 * Hairstyles.
 *
 * Every style is drawn once against the reference head (round face, skull top
 * at y=46, cheeks at x=55 and x=145 in a 200-unit box) and the renderer
 * stretches it to the chosen face shape. A style returns up to three layers:
 *
 *   back   painted behind the head and body (long hair, buns, an afro's mass)
 *   front  painted over the forehead and sides
 *   shadow the outline the front casts on the forehead, which the renderer
 *          paints a few units lower in a darker skin tone. That one offset
 *          shape is most of what makes the hair sit on the head instead of
 *          floating in front of it.
 */

import { mix } from "./color";
import { lerpP, quad, taper, type P } from "./svg";

export interface HairInk {
  /** Base colour. */
  H: string;
  /** Shadow. */
  D: string;
  /** Highlight. */
  L: string;
  skin: string;
  /**
   * Paints for the hair itself and for the mass behind the head, usually
   * gradients that light the crown. Default to the flat H and D.
   */
  F?: string;
  B?: string;
}

export interface HairLayers {
  back?: string;
  front?: string;
  shadow?: string;
  /** Front layer for animated parts, wrapped in its own group by the renderer. */
  swing?: string;
  /** The outline of the hair behind the head, when it is one shape, for its strands. */
  backShape?: string;
  /** Shading over the front, kept inside the hair's outline (`shadow`). */
  overlay?: string;
}

/**
 * Which way the hair is combed, for the strands drawn over it. Strands start
 * at `o` (the crown, a parting, or below the hairline for hair pulled back),
 * fan out between the angles `from` and `to` (degrees, 0 to the right, 90
 * straight down), and with `bend` turn toward hanging straight down as they
 * get longer, the way long hair falls once it leaves the head.
 */
export interface HairFlow {
  o: [number, number];
  from: number;
  to: number;
  bend?: number;
  /** Ripple across the strands, for waves. */
  wave?: number;
  n?: number;
}

/** Strand directions per style, front and back. Curls, coils and locs carry their own texture. */
export const HAIR_FLOW: Record<string, { front?: HairFlow; back?: HairFlow }> = {
  crop: { front: { o: [100, 24], from: 22, to: 158, bend: 0.25 } },
  sidepart: { front: { o: [76, 31], from: -12, to: 172, bend: 0.35 } },
  quiff: { front: { o: [100, 76], from: -160, to: -20, n: 30 } },
  curtains: { front: { o: [100, 33], from: 8, to: 172, bend: 0.55 } },
  long: { front: { o: [100, 31], from: 4, to: 176, bend: 0.9 }, back: { o: [100, 28], from: 15, to: 165, bend: 1 } },
  wavy: { front: { o: [100, 31], from: 4, to: 176, bend: 0.9, wave: 1.6 }, back: { o: [100, 28], from: 15, to: 165, bend: 1, wave: 2 } },
  bob: { front: { o: [100, 29], from: 8, to: 172, bend: 0.8 }, back: { o: [100, 28], from: 15, to: 165, bend: 1 } },
  pixie: { front: { o: [72, 33], from: -8, to: 160, bend: 0.3 } },
  ponytail: { front: { o: [100, 80], from: -165, to: -15, n: 30 } },
  topbun: { front: { o: [100, 80], from: -165, to: -15, n: 30 } },
  spacebuns: { front: { o: [100, 32], from: 10, to: 170, bend: 0.4 } },
  pigtails: { front: { o: [100, 30], from: 10, to: 170, bend: 0.6 } },
  braids: { front: { o: [100, 30], from: 10, to: 170, bend: 0.6 }, back: { o: [100, 28], from: 15, to: 165, bend: 1 } },
  manbun: { front: { o: [100, 80], from: -165, to: -15, n: 30 } },
  slick: { front: { o: [100, 82], from: -160, to: -20, n: 30 } },
  shag: { front: { o: [100, 29], from: 4, to: 176, bend: 0.75 }, back: { o: [100, 28], from: 15, to: 165, bend: 1 } },
  bowl: { front: { o: [100, 25], from: 12, to: 168, bend: 0.5 } },
  highpony: { front: { o: [100, 80], from: -165, to: -15, n: 30 } },
  sidebraid: { front: { o: [86, 32], from: -12, to: 172, bend: 0.6 }, back: { o: [100, 28], from: 15, to: 165, bend: 1 } },
};

const path = (d: string, fill: string, extra = "") => `<path d="${d}" fill="${fill}"${extra}/>`;
const line = (d: string, stroke: string, w: number, extra = "") =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const dot = (cx: number, cy: number, r: number, fill: string, extra = "") =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"${extra}/>`;

/**
 * Spikes as locks of hair: along each one, from `reach` of the way toward
 * `center` out to near its tip, a streak of light on the side facing the
 * light (above, left) and shadow on the other side, so each spike reads
 * round, not cut flat.
 */
function locks(tips: P[], center: P, ink: HairInk, reach = 0.5): string {
  const light: P = [-0.5, -0.87];
  let lit = "";
  let dark = "";
  for (const T of tips) {
    const B = lerpP(T, center, reach);
    const len = Math.hypot(T[0] - B[0], T[1] - B[1]) || 1;
    const a: P = [(T[0] - B[0]) / len, (T[1] - B[1]) / len];
    let n: P = [-a[1], a[0]];
    if (n[0] * light[0] + n[1] * light[1] < 0) n = [-n[0], -n[1]];
    const at = (q: P, k: number): P => [q[0] + n[0] * k, q[1] + n[1] * k];
    const M = lerpP(B, T, 0.5);
    const E = lerpP(T, B, 0.12);
    const swell = (w: number) => (t: number) => w * Math.sin(Math.PI * (0.1 + 0.8 * t)) * (1 - 0.55 * t);
    lit += taper(quad(at(B, 1.3), at(M, 1.2), at(E, 0.4)), swell(3.6), 12) + " ";
    dark += taper(quad(at(B, -2.6), at(M, -2.4), at(E, -1)), swell(3), 12) + " ";
  }
  return path(dark.trim(), ink.D, ` opacity=".34"`) + path(lit.trim(), ink.L, ` opacity=".36"`);
}

/** A dome that hugs the skull, sideburn to sideburn. `v` is extra height. */
const dome = (v: number) =>
  `M53 94 C50 70 54 ${48 - v * 0.6} ${70 - v * 0.2} ${38 - v * 0.8} C80 ${31 - v} 90 ${30 - v} 100 ${30 - v} C110 ${30 - v} 120 ${31 - v} ${130 + v * 0.2} ${38 - v * 0.8} C146 ${48 - v * 0.6} 150 70 147 94`;

/** From the right sideburn back across the forehead to the left one. */
const hairline = (hy: number) =>
  `L141 94 C141 84 139 ${hy + 13} 133 ${hy + 6} C123 ${hy - 1} 112 ${hy - 2} 100 ${hy - 2} C88 ${hy - 2} 77 ${hy - 1} 67 ${hy + 6} C61 ${hy + 13} 59 84 59 94 Z`;

/**
 * Hair cropped close to the scalp. It lies flat, so it throws no shadow on
 * the brow, its edge does not turn away into shadow, and at the hairline it
 * thins into the skin. `CLOSE_HAIRLINE` is that hairline, as a line.
 */
export const CLOSE_CROPS = new Set(["buzz", "waves"]);
export const CLOSE_HAIRLINE = `M141 94 ${hairline(64).slice(8, -2)}`;

/** Soft highlight arcs that read as shine on the crown. */
const shine = (L: string, y = 38, spread = 1) =>
  line(`M${84 - 4 * spread} ${y + 4} Q${96} ${y - 3} ${110 + 4 * spread} ${y}`, L, 3, ` opacity=".55"`) +
  line(`M${118 + 2 * spread} ${y + 3} Q${124 + 2 * spread} ${y + 5} ${128 + 2 * spread} ${y + 10}`, L, 2.4, ` opacity=".4"`);

/** Points around an ellipse, for curl clusters. */
function around(cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number) {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = ((from + ((to - from) * i) / (n - 1)) * Math.PI) / 180;
    out.push([+(cx + rx * Math.cos(a)).toFixed(1), +(cy + ry * Math.sin(a)).toFixed(1)]);
  }
  return out;
}

const curls = (pts: [number, number][], r: number, H: string, D: string) =>
  pts.map(([x, y]) => dot(x, y, r, H)).join("") +
  pts
    .map(([x, y]) => line(`M${x - r * 0.45} ${y + r * 0.1} a${r * 0.45} ${r * 0.45} 0 0 1 ${r * 0.9} 0`, D, 1.6, ` opacity=".55"`))
    .join("");

/** Long hair behind the shoulders. `bottom` is where the ends fall. */
const longBack = (bottom: number) =>
  `M50 92 C44 52 68 28 100 28 C132 28 156 52 150 92 L156 ${bottom - 8} Q156 ${bottom} 146 ${bottom} L54 ${bottom} Q44 ${bottom} 44 ${bottom - 8} Z`;

/**
 * Middle-parted top with strands framing the face down to `end`. Their inner
 * edges cover only the temples and then follow the cheek, so the face keeps
 * its own round outline instead of showing through a rectangle of hair.
 */
const framed = (end: number) =>
  `M100 32 C72 32 54 48 51 80 L48 ${end - 6} Q49 ${end + 2} 57 ${end} Q61 ${end - 2} 60 ${end - 10} C58 ${(end + 112) / 2} 56 114 57 104 C58 95 60 89 64 84 C70 68 84 58 100 54 C116 58 130 68 136 84 C140 89 142 95 143 104 C144 114 142 ${(end + 112) / 2} 140 ${end - 10} Q139 ${end - 2} 143 ${end} Q151 ${end + 2} 152 ${end - 6} L149 80 C146 48 128 32 100 32 Z`;

export function hairLayers(style: string, ink: HairInk): HairLayers {
  const { L, skin } = ink;
  // Paints. Colour arithmetic below uses the flat ink.H and ink.D instead.
  const H = ink.F ?? ink.H;
  const D = ink.B ?? ink.D;
  switch (style) {
    case "bald":
      return {
        front: line("M82 54 Q92 48 104 49", "#ffffff", 3.2, ` opacity=".28"`),
      };

    case "buzz": {
      const d = `M55 94 C52 70 58 48 72 42 C82 38 90 37 100 37 C110 37 118 38 128 42 C142 48 148 70 145 94 ${hairline(64)}`;
      // The scalp shows through: the hair's colour over the skin, and the
      // renderer adds the stubble.
      return { shadow: d, front: path(d, mix(ink.H, skin, 0.42)) };
    }

    case "crop": {
      const d = `${dome(2)} ${hairline(64)}`;
      return {
        shadow: d,
        front:
          path(d, H) +
          line("M70 62 l4 -6 M82 60 l3 -7 M95 59 l2 -7 M108 59 l2 -7 M121 60 l3 -7", D, 2, ` opacity=".5"`) +
          shine(L, 38),
      };
    }

    case "sidepart": {
      const d =
        `${dome(5)} L141 94 C141 82 138 72 132 66 C118 72 98 72 82 66 C74 63 66 66 62 74 C60 80 59 86 59 94 Z`;
      const sweep = "M72 40 C92 34 122 40 136 62 C124 56 104 58 86 64 C80 58 74 50 72 40 Z";
      return {
        shadow: d,
        front:
          path(d, H) +
          path(sweep, L, ` opacity=".25"`) +
          line("M76 33 Q70 46 76 62", D, 2.4) +
          line("M88 42 C104 40 120 46 130 58", L, 2.6, ` opacity=".5"`),
      };
    }

    case "quiff": {
      // Faded sides under a rounded pompadour that rolls forward over the
      // brow. The roll is a lighter lobe so it reads as volume, not a slab.
      const sides = `M54 94 C51 72 55 54 66 46 C76 40 88 38 100 38 C112 38 124 40 134 46 C145 54 149 72 146 94 ${hairline(64)}`;
      const top =
        "M60 66 C54 48 60 30 78 21 C92 14 112 12 127 17 C141 22 150 34 149 48 C148 57 143 62 136 62 " +
        "C129 53 117 49 103 51 C89 53 77 59 69 69 C65 72 61 71 60 66 Z";
      const roll =
        "M63 60 C59 44 68 29 86 23 C97 20 107 23 109 30 C101 28 91 31 83 37 C75 43 70 51 69 60 C67 63 64 63 63 60 Z";
      return {
        shadow: `${sides} ${top}`,
        front:
          path(sides, mix(ink.H, ink.D, 0.45)) +
          path(top, H) +
          path(roll, L, ` opacity=".32"`) +
          line("M72 60 C80 45 99 35 124 34 M84 55 C96 44 114 40 136 44 M98 50 C110 44 126 44 142 50", D, 1.9, ` opacity=".42"`) +
          line("M80 29 C95 19 115 17 132 25", L, 3.2, ` opacity=".55"`),
      };
    }

    case "curlytop": {
      const base = `${dome(2)} ${hairline(64)}`;
      const ring = around(100, 64, 46, 32, 182, 358, 11);
      return {
        shadow: base,
        front:
          path(base, H) +
          curls(ring, 10, H, D) +
          curls(around(100, 52, 28, 16, 200, 340, 5), 9, H, D) +
          curls([[76, 64], [92, 62], [108, 62], [124, 64]], 7, H, D),
      };
    }

    case "afro": {
      const blob = around(100, 70, 58, 50, 150, 390, 16);
      const back = dot(100, 74, 56, H) + curls(blob, 15, H, D);
      const d =
        "M52 100 C46 62 68 38 100 38 C132 38 154 62 148 100 L142 100 C142 86 138 74 130 68 C118 62 82 62 70 68 C62 74 58 86 58 100 Z";
      return {
        back,
        shadow: d,
        front: path(d, H) + curls(around(100, 66, 34, 6, 190, 350, 6), 6, H, D),
      };
    }

    case "mohawk": {
      const sides = `M55 94 C52 70 58 48 72 42 C82 38 90 37 100 37 C110 37 118 38 128 42 C142 48 148 70 145 94 ${hairline(64)}`;
      const fin = "M86 64 C84 50 82 34 86 18 L94 30 L100 6 L106 30 L114 18 C118 34 116 50 114 64 Q100 58 86 64 Z";
      return {
        shadow: sides,
        front:
          path(sides, mix(ink.H, skin, 0.6)) +
          path(fin, H) +
          line("M100 14 L100 56", L, 2.4, ` opacity=".45"`) +
          line("M92 30 L92 58 M108 30 L108 58", D, 1.8, ` opacity=".45"`),
      };
    }

    case "spiky": {
      const d =
        "M52 94 L47 72 L56 68 L49 50 L64 50 L62 30 L78 40 L82 18 L95 34 L103 12 L112 33 L125 20 L127 41 L142 34 L139 52 L153 52 L145 68 L154 74 L148 94 L141 94 L138 76 L130 68 L127 79 L118 66 L110 77 L102 64 L94 77 L86 66 L80 78 L72 68 L63 78 L59 94 Z";
      return {
        shadow: d,
        front: path(d, H, ` stroke="${H}" stroke-width="2.4" stroke-linejoin="round"`),
        overlay:
          locks([[47, 72], [49, 50], [62, 30], [82, 18], [103, 12], [125, 20], [142, 34], [153, 52], [154, 74]], [100, 66], ink) +
          locks([[127, 79], [110, 77], [94, 77], [80, 78], [63, 78]], [100, 48], ink, 0.42),
      };
    }

    case "curtains": {
      const d =
        `${dome(4)} L141 96 C140 84 136 76 128 72 C116 66 106 60 100 54 C94 60 84 66 72 72 C64 76 60 84 59 96 Z`;
      return {
        shadow: d,
        front:
          path(d, H) +
          line("M100 34 L100 54", D, 1.8) +
          line("M98 56 C88 64 76 70 66 80 M102 56 C112 64 124 70 134 80", D, 1.8, ` opacity=".55"`) +
          shine(L, 38),
      };
    }

    case "long": {
      return {
        back: path(longBack(176), D),
        backShape: longBack(176),
        shadow: framed(150),
        front:
          path(framed(150), H) +
          line("M100 34 L100 52", D, 1.6) +
          line("M58 88 L57 140 M142 88 L143 140", D, 1.8, ` opacity=".45"`) +
          line("M80 40 C70 46 64 56 62 70", L, 3, ` opacity=".5"`),
      };
    }

    case "wavy": {
      const back =
        "M50 92 C44 52 68 28 100 28 C132 28 156 52 150 92 C158 110 150 124 158 140 C166 156 152 166 158 178 L42 178 C48 166 34 156 42 140 C50 124 42 110 50 92 Z";
      const front =
        "M100 32 C72 32 54 48 51 80 C48 96 56 106 50 120 C44 134 56 142 52 154 Q58 160 64 152 C60 140 64 130 60 120 C56 110 58 100 60 92 C63 76 80 58 100 54 C120 58 137 76 140 92 C142 100 144 110 140 120 C136 130 140 140 136 152 Q142 160 148 154 C144 142 156 134 150 120 C144 106 152 96 149 80 C146 48 128 32 100 32 Z";
      return {
        back: path(back, D),
        backShape: back,
        shadow: front,
        front:
          path(front, H) +
          line("M100 34 L100 52", D, 1.6) +
          line("M57 100 C61 112 54 124 58 136 M143 100 C139 112 146 124 142 136", D, 1.8, ` opacity=".45"`) +
          line("M80 40 C70 46 64 56 62 70", L, 3, ` opacity=".5"`),
      };
    }

    case "bob": {
      const back =
        "M48 92 C44 52 68 30 100 30 C132 30 156 52 152 92 L153 124 C153 134 146 138 138 134 L62 134 C54 138 47 134 47 124 Z";
      const d =
        "M100 30 C72 30 52 48 50 82 L48 120 C47 132 56 137 64 131 C60 120 57 108 58 96 C59 86 62 79 66 76 C82 78.6 118 78.6 134 76 C138 79 141 86 142 96 C143 108 140 120 136 131 C144 137 153 132 152 120 L150 82 C148 48 128 30 100 30 Z";
      return {
        back: path(back, D),
        backShape: back,
        shadow: d,
        front:
          path(d, H) +
          line("M74 76.6 L74 65 M88 77.8 L88 62 M100 78.2 L100 61 M112 77.8 L112 62 M126 76.6 L126 65", D, 1.6, ` opacity=".4"`) +
          shine(L, 40),
      };
    }

    case "pixie": {
      const d =
        `${dome(3)} L142 92 C142 80 138 72 132 68 C120 76 104 80 88 78 C76 76 68 70 63 78 C60 83 59 88 59 92 Z`;
      return {
        shadow: d,
        front:
          path(d, H) +
          line("M76 42 C96 44 118 56 130 68", L, 2.8, ` opacity=".45"`) +
          line("M70 54 C88 60 108 66 124 70", D, 1.8, ` opacity=".5"`),
      };
    }

    case "ponytail": {
      const d = `${dome(1)} ${hairline(62)}`;
      const tail =
        "M120 34 C150 30 168 60 164 98 C162 122 152 140 140 150 C146 128 148 104 142 84 C138 66 130 52 120 46 Z";
      return {
        swing: path(tail, H) + line("M150 60 C156 80 154 108 146 132", D, 2, ` opacity=".5"`),
        shadow: d,
        front:
          path(d, H) +
          path("M118 30 Q128 32 130 44 Q124 46 118 42 Z", D) +
          line("M70 50 C84 40 104 38 122 42", L, 2.6, ` opacity=".5"`),
      };
    }

    case "topbun": {
      const d = `${dome(1)} ${hairline(62)}`;
      return {
        back: dot(100, 24, 16, H) + line("M88 18 Q100 10 112 18 M86 28 Q100 20 114 28", D, 2, ` opacity=".5"`),
        shadow: d,
        front:
          path(d, H) +
          path("M90 34 Q100 30 110 34 L108 40 Q100 37 92 40 Z", D) +
          line("M72 50 C84 42 116 42 128 50", L, 2.4, ` opacity=".45"`),
      };
    }

    case "spacebuns": {
      const d = `${dome(1)} ${hairline(62)}`;
      return {
        back:
          dot(66, 38, 15, H) +
          dot(134, 38, 15, H) +
          line("M56 34 Q66 26 76 34 M124 34 Q134 26 144 34", D, 2, ` opacity=".5"`),
        shadow: d,
        front: path(d, H) + line("M100 30 L100 58", D, 1.8) + shine(L, 38, 0.5),
      };
    }

    case "pigtails": {
      const d = `${dome(2)} ${hairline(62)}`;
      const left = "M58 86 C38 92 30 120 36 150 C38 162 50 164 52 152 C50 130 52 110 62 100 Z";
      const right = "M142 86 C162 92 170 120 164 150 C162 162 150 164 148 152 C150 130 148 110 138 100 Z";
      return {
        back: path(left, H) + path(right, H),
        shadow: d,
        front:
          path(d, H) +
          line("M100 30 L100 58", D, 1.8) +
          dot(58, 92, 4.5, "#FF5FA8") +
          dot(142, 92, 4.5, "#FF5FA8") +
          shine(L, 38, 0.5),
      };
    }

    case "braids": {
      const braid = (x: number) => {
        let s = "";
        for (let y = 100; y <= 172; y += 9) {
          s += `<ellipse cx="${x}" cy="${y}" rx="7" ry="6" fill="${H}"/>`;
          s += line(`M${x - 5} ${y - 2} Q${x} ${y + 3} ${x + 5} ${y - 2}`, D, 1.4, ` opacity=".6"`);
        }
        return s + dot(x, 180, 3.5, "#FFB020");
      };
      const d = `${dome(1)} ${hairline(62)}`;
      return {
        back: path(longBack(170), D),
        backShape: longBack(170),
        shadow: d,
        front: path(d, H) + line("M100 30 L100 58", D, 1.8) + braid(56) + braid(144) + shine(L, 38, 0.5),
      };
    }

    case "locs": {
      const strand = (x1: number, y1: number, x2: number, y2: number, c: string) =>
        line(`M${x1} ${y1} Q${(x1 + x2) / 2 + (x1 < 100 ? -3 : 3)} ${(y1 + y2) / 2} ${x2} ${y2}`, c, 7.5);
      const back = [44, 52, 60, 140, 148, 156].map((x, i) => strand(x + (i < 3 ? 6 : -6), 70, x, 168 - (i % 2) * 8, D)).join("");
      const d = `${dome(4)} ${hairline(64)}`;
      const front =
        strand(60, 70, 54, 150, H) +
        strand(68, 66, 64, 138, H) +
        strand(140, 70, 146, 150, H) +
        strand(132, 66, 136, 138, H);
      return {
        back,
        shadow: d,
        front:
          path(d, H) +
          line("M74 44 Q78 56 76 64 M88 38 Q92 52 90 62 M112 38 Q108 52 110 62 M126 44 Q122 56 124 64", D, 2, ` opacity=".5"`) +
          front +
          line("M60 74 L56 140 M140 74 L144 140", L, 1.6, ` opacity=".4"`),
      };
    }

    case "manbun": {
      const d = `${dome(0)} ${hairline(62)}`;
      return {
        back: dot(100, 26, 11, H) + line("M92 22 Q100 16 108 22", D, 1.8, ` opacity=".5"`),
        shadow: d,
        front:
          path(d, H) +
          line("M70 50 C82 40 92 36 100 34 C108 36 118 40 130 50", D, 1.8, ` opacity=".45"`) +
          line("M78 44 C88 38 112 38 122 44", L, 2.4, ` opacity=".45"`),
      };
    }

    case "curlylong": {
      const outline = around(100, 96, 56, 76, 160, 380, 18);
      const back = path(longBack(172), H) + curls(outline.filter(([, y]) => y < 176), 12, H, D);
      const d =
        "M100 32 C72 32 54 48 51 80 L50 132 Q57 138 61 130 C58 120 56 110 57 102 C58 94 60 88 64 84 C70 68 82 60 100 56 C118 60 130 68 136 84 C140 88 142 94 143 102 C144 110 142 120 139 130 Q143 138 150 132 L149 80 C146 48 128 32 100 32 Z";
      return {
        back,
        shadow: d,
        front:
          path(d, H) +
          curls(around(100, 62, 40, 22, 190, 350, 8), 8, H, D) +
          curls([[53, 104], [55, 122], [147, 104], [145, 122]], 7, H, D),
      };
    }

    case "twists": {
      const d = `${dome(4)} ${hairline(64)}`;
      let nubs = "";
      for (const [x, y] of [
        [72, 46], [84, 38], [96, 34], [108, 34], [120, 38], [132, 46],
        [64, 58], [78, 54], [92, 50], [106, 50], [120, 52], [136, 58],
        [70, 66], [86, 62], [100, 61], [114, 62], [130, 66],
      ]) {
        nubs += `<ellipse cx="${x}" cy="${y - 6}" rx="5" ry="7" fill="${H}"/>`;
        nubs += line(`M${x - 2} ${y - 10} L${x + 2} ${y - 4}`, D, 1.4, ` opacity=".6"`);
      }
      return { shadow: d, front: path(d, H) + nubs };
    }

    case "slick": {
      const d = `${dome(3)} ${hairline(58)}`;
      return {
        shadow: d,
        front:
          path(d, H) +
          line("M72 56 C80 40 92 34 100 33 M84 56 C90 42 96 38 104 36 M100 56 C102 44 108 38 116 37 M116 58 C118 46 124 42 130 44", D, 1.8, ` opacity=".5"`) +
          line("M80 42 Q96 32 116 36", L, 3, ` opacity=".5"`),
      };
    }

    case "shag": {
      const back =
        "M48 92 C44 52 68 30 100 30 C132 30 156 52 152 92 L156 128 L146 122 L150 140 L136 130 L64 130 L50 140 L54 122 L44 128 Z";
      const d =
        "M100 30 C72 30 52 48 50 84 L46 116 L58 108 L56 124 L66 108 L66 86 L74 80 L80 72 L88 80 L94 70 L100 80 L106 70 L112 80 L120 72 L126 80 L134 86 L134 108 L144 124 L142 108 L154 116 L150 84 C148 48 128 30 100 30 Z";
      return {
        back: path(back, D),
        backShape: back,
        shadow: d,
        front: path(d, H, ` stroke="${H}" stroke-width="1.6" stroke-linejoin="round"`) + shine(L, 40),
      };
    }

    case "bowl": {
      // A rounded helmet with a blunt fringe just above the brows.
      const d =
        "M50 96 C46 56 66 30 100 30 C134 30 154 56 150 96 L142 96 C142 86 140 80 135 76 Q100 80 65 76 C60 80 58 86 58 96 Z";
      return {
        shadow: d,
        front:
          path(d, H) +
          line("M72 77 l1 -7 M84 78.5 l.5 -8 M96 79 l0 -8 M108 79 l-.5 -8 M120 78.5 l-.5 -7.5 M130 77 l-1 -6", D, 1.6, ` opacity=".45"`) +
          shine(L, 40),
      };
    }

    case "fauxhawk": {
      // Short sides under a soft ridge that sweeps forward.
      const sides = `M55 94 C52 70 58 48 72 42 C82 38 90 37 100 37 C110 37 118 38 128 42 C142 48 148 70 145 94 ${hairline(64)}`;
      const ridge =
        "M78 64 C74 50 76 36 84 26 L90 33 C92 22 97 14 104 9 L106 22 C110 15 117 11 124 11 C121 21 120 28 118 34 " +
        "C123 42 125 54 122 64 Q100 57 78 64 Z";
      return {
        shadow: sides,
        front:
          path(sides, mix(ink.H, skin, 0.45)) +
          path(ridge, H) +
          line("M88 58 C88 44 92 32 99 20 M104 58 C106 44 110 30 118 18", D, 1.8, ` opacity=".45"`) +
          line("M84 40 C88 30 94 24 100 20", L, 2.6, ` opacity=".5"`),
      };
    }

    case "highpony": {
      const d = `${dome(1)} ${hairline(62)}`;
      // Gathered at the crown and falling back over one shoulder.
      const tail =
        "M100 30 C108 8 142 2 158 20 C170 34 166 62 152 84 C150 66 146 48 136 38 C126 30 114 30 106 36 Z";
      return {
        swing: path(tail, H) + line("M118 16 C140 12 156 26 156 52", D, 2, ` opacity=".45"`) + line("M112 22 C126 14 142 14 150 22", L, 2.4, ` opacity=".45"`),
        shadow: d,
        front:
          path(d, H) +
          line("M66 56 C78 40 92 33 100 31 M134 56 C122 40 108 33 100 31", D, 1.6, ` opacity=".4"`) +
          path("M92 30 Q100 22 108 30 Q100 36 92 30 Z", "#FF5FA8") +
          line("M94 29 Q100 25 106 29", "#ffffff", 1.2, ` opacity=".5"`),
      };
    }

    case "bantu": {
      const d = `${dome(1)} ${hairline(64)}`;
      const knot = (x: number, y: number, r: number) =>
        dot(x, y, r, H) +
        line(`M${x - r * 0.5} ${y + r * 0.1} A${r * 0.5} ${r * 0.5} 0 1 1 ${x} ${y + r * 0.55} A${r * 0.28} ${r * 0.28} 0 1 1 ${x + r * 0.05} ${y - r * 0.05}`, D, 1.5, ` opacity=".6"`) +
        line(`M${x - r * 0.55} ${y - r * 0.45} Q${x} ${y - r * 0.85} ${x + r * 0.5} ${y - r * 0.5}`, L, 1.6, ` opacity=".5"`);
      return {
        shadow: d,
        front:
          path(d, H) +
          line("M78 66 L88 36 M122 66 L112 36 M60 60 Q80 50 100 52 Q120 50 140 60", D, 1.5, ` opacity=".5"`) +
          knot(66, 48, 10) + knot(100, 33, 11) + knot(134, 48, 10) + knot(82, 58, 7.5) + knot(118, 58, 7.5),
      };
    }

    case "cornrows": {
      const d = `${dome(1)} ${hairline(62)}`;
      let rows = "";
      for (const x of [64, 74, 84, 94, 106, 116, 126, 136]) {
        const top = 100 + (x - 100) * 0.5;
        const row = `M${x} 64 Q${(x + (x - 100) * 0.12).toFixed(1)} 46 ${top.toFixed(1)} 30`;
        rows += line(row, L, 3.4, ` stroke-dasharray="2.6 1.8" opacity=".55"`);
        rows += line(row.replace(/M(\d+)/, (_m, a) => `M${+a + 5}`), D, 1.1, ` opacity=".55"`);
      }
      return { shadow: d, front: path(d, H) + rows };
    }

    case "sidebraid": {
      // Swept to one side and plaited over the shoulder.
      const front =
        "M100 31 C72 31 54 48 51 80 L49 118 Q51 127 57 123 Q61 119 59 110 C58 102 60 94 64 88 C68 72 80 60 98 56 " +
        "C116 58 130 70 137 86 L147 98 C151 78 148 56 138 44 C128 35 116 31 100 31 Z";
      let braid = "";
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const x = 145 + 9 * t + Math.sin(t * 2.4) * 3;
        const y = 102 + 80 * t;
        const r = 7.4 - 2.2 * t;
        braid += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${r.toFixed(1)}" ry="${(r * 0.86).toFixed(1)}" fill="${H}"/>`;
        braid += line(`M${(x - r * 0.7).toFixed(1)} ${(y - 1.5).toFixed(1)} Q${x.toFixed(1)} ${(y + 3).toFixed(1)} ${(x + r * 0.7).toFixed(1)} ${(y - 1.5).toFixed(1)}`, D, 1.3, ` opacity=".6"`);
      }
      return {
        back: path(longBack(140), D),
        backShape: longBack(140),
        shadow: front,
        front:
          path(front, H) +
          line("M84 34 Q90 46 98 56", D, 1.6) +
          line("M58 90 L57 118", D, 1.6, ` opacity=".45"`) +
          line("M108 40 C122 46 134 60 140 80", L, 2.6, ` opacity=".45"`) +
          braid +
          dot(155, 188, 3.2, "#FFB020"),
      };
    }

    case "waves": {
      // A close crop brushed into ripples.
      const d = `M55 94 C52 70 58 48 72 42 C82 38 90 37 100 37 C110 37 118 38 128 42 C142 48 148 70 145 94 ${hairline(64)}`;
      let ripples = "";
      for (let y = 43; y <= 63; y += 5) {
        const hw = 44 * Math.sqrt(Math.max(0, 1 - ((72 - y) / 35) ** 2)) - 5;
        let x = 100 - hw;
        let dd = `M${x.toFixed(1)} ${y}`;
        let up = true;
        while (x + 6 <= 100 + hw) {
          dd += ` q3 ${up ? -2.2 : 2.2} 6 0`;
          x += 6;
          up = !up;
        }
        ripples += line(dd, D, 1.3, ` opacity=".55"`);
      }
      return {
        shadow: d,
        front: path(d, mix(ink.H, skin, 0.18)) + ripples,
      };
    }

    default:
      return {};
  }
}

/** Styles that already cover the ears, so earrings sit under the hair line. */
export const LONG_STYLES = new Set([
  "long", "wavy", "bob", "braids", "locs", "curlylong", "shag", "pigtails", "sidebraid",
]);
