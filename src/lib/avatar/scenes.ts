/**
 * Scene backdrops: a library's shelves, a classroom chalkboard and a college
 * quad, drawn in tones of the backdrop colour so they recolour with it.
 *
 * Like the patterns in render.ts, a scene is laid on a fixed lattice whatever
 * the box it has to fill, so the head-and-shoulders crop of the full-figure
 * scene matches the profile picture. Everything of one colour is one path,
 * so a wide stage costs a dozen elements, not hundreds.
 */

import { FLOOR } from "./body";
import { luminance, mix, shade } from "./color";
import { line, path } from "./svg";

type Box = [number, number, number, number];

/** A small repeatable random stream, so a bay of books is the same in every crop. */
function stream(seed: number): () => number {
  let s = (Math.imul(seed + 0x9e37, 2654435761) >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** The first lattice line at or before `v`. */
const from = (v: number, step: number, origin: number) => origin + Math.floor((v - origin) / step) * step;

/** A tenth of a unit is finer than a pixel for a backdrop, and keeps a wide stage's markup small. */
const f1 = (v: number) => Math.round(v * 10) / 10;
const rectD = (x: number, y: number, w: number, h: number) => `M${f1(x)} ${f1(y)}h${f1(w)}v${f1(h)}h${f1(-w)}Z`;
const circleD = (cx: number, cy: number, r: number) =>
  `M${f1(cx - r)} ${f1(cy)}a${f1(r)} ${f1(r)} 0 1 0 ${f1(2 * r)} 0a${f1(r)} ${f1(r)} 0 1 0 ${f1(-2 * r)} 0Z`;

/** The horizon: where the floor render.ts draws meets the wall. */
const HORIZON = FLOOR - 34;

/** A scene: the wall behind the figure, and what the floor in front of it is. */
export interface Scene {
  wall: string;
  /** The floor's colour, in place of a shade of the backdrop. */
  floor?: string;
  /** Drawn over the floor: boards, mown stripes. */
  floorFx?: string;
}

/** Rows across the floor, closer together toward the horizon, as [top, bottom] pairs. */
function floorRows(y1: number): [number, number][] {
  const rows: [number, number][] = [];
  for (let y = HORIZON, gap = 4.5; y < y1; gap *= 1.36) {
    rows.push([y, y + gap]);
    y += gap;
  }
  return rows;
}

/** A wooden floor: boards running across, their seams and staggered joints. */
function boards(wood: string, box: Box): string {
  const [x0, , x1, y1] = box;
  let seams = "";
  let joints = "";
  floorRows(y1).forEach(([top, bottom], i) => {
    seams += `M${x0} ${f1(bottom)}H${x1}`;
    for (let x = from(x0, 70, (i * 37) % 70); x < x1; x += 70) joints += `M${x} ${f1(top)}V${f1(bottom)}`;
  });
  const ink = shade(wood, -0.3);
  return line(seams, ink, 0.8, ` opacity=".45"`) + line(joints, ink, 0.8, ` opacity=".3"`);
}

/** Warm wood, tinted a little by the backdrop. */
const woodFor = (bg: string) => mix(luminance(bg) > 0.45 ? "#C08A5A" : "#8C5D3B", bg, 0.22);

/* ---------------------------------------------------------------- library */

/** Width of a bay between the uprights, and the height from shelf to shelf. */
const BAY = 150;
const ROW = 58;
/** Where a shelf's top falls on the lattice. */
const SHELF0 = 30;
const UPRIGHT = 7;

export function libraryScene(bg: string, box: Box): Scene {
  const [x0, y0, x1, y1] = box;
  const light = luminance(bg) > 0.6;
  // Darker or lighter than the backdrop, whichever stands out from it.
  const t = (k: number) => (light ? shade(bg, -k) : shade(bg, k * 0.85));
  const back = shade(bg, light ? -0.07 : -0.16);
  const wood = t(0.34);
  const books = [
    t(0.16),
    t(0.3),
    mix(bg, "#ffffff", light ? 0.36 : 0.22),
    mix(t(0.22), "#C2413A", 0.28),
    mix(t(0.22), "#2F6F8F", 0.3),
    mix(t(0.08), "#E0A93B", 0.3),
  ];
  const ds = books.map(() => "");
  let bands = "";
  let edges = "";
  let shelves = "";
  let lips = "";
  let under = "";
  let uprights = "";

  for (let bx = from(x0, BAY, 0); bx < x1; bx += BAY) {
    uprights += rectD(bx - UPRIGHT / 2, y0, UPRIGHT, y1 - y0);
    const bay = Math.round(bx / BAY);
    for (let sy = from(y0, ROW, SHELF0); sy < y1 + ROW; sy += ROW) {
      const row = Math.round((sy - SHELF0) / ROW);
      const rnd = stream(bay * 7919 + row * 104729);
      // Books stand on this shelf, from just inside one upright to the next.
      let x = bx + UPRIGHT / 2 + 1;
      const end = bx + BAY - UPRIGHT / 2 - 1;
      while (x < end - 4) {
        const r = rnd();
        if (r < 0.07) {
          // A gap, with a short stack of books lying flat in it.
          const w = 20 + rnd() * 8;
          if (x + w > end) break;
          let y = sy;
          for (let k = 0, n = 2 + Math.floor(rnd() * 2); k < n; k++) {
            const h = 4.6 + rnd() * 1.6;
            const inset = rnd() * 3;
            const c = Math.floor(rnd() * books.length);
            ds[c] += rectD(x + inset, y - h, w - inset - rnd() * 3, h);
            bands += rectD(x + inset + 2.4, y - h + 1.2, 1, h - 2.4);
            y -= h;
          }
          x += w + 2;
          continue;
        }
        const w = 5 + rnd() * 6;
        const h = 33 + rnd() * 15;
        if (x + w > end) break;
        const c = Math.floor(rnd() * books.length);
        if (r > 0.95 && x + w + 12 < end) {
          // A book leaning on its neighbour.
          const a = (12 * Math.PI) / 180;
          const [ca, sa] = [Math.cos(a), Math.sin(a)];
          const pts: [number, number][] = [[0, 0], [w, 0], [w, -h], [0, -h]].map(([px, py]) => [x + 2 + px * ca - py * sa, sy + px * sa + py * ca]);
          ds[c] += `M${pts.map(([px, py]) => `${f1(px)} ${f1(py)}`).join("L")}Z`;
          x += w + h * sa + 2;
          continue;
        }
        ds[c] += rectD(x, sy - h, w, h);
        // The spine: bands near the top and the foot on some, and the far
        // edge of every book turning into shadow.
        if (rnd() < 0.55) bands += rectD(x + 0.8, sy - h + 4, w - 1.6, 1.2) + rectD(x + 0.8, sy - 6, w - 1.6, 1.2);
        edges += rectD(x + w - 1.2, sy - h, 1.2, h);
        x += w + (rnd() < 0.3 ? 0.6 : 0);
      }
      shelves += rectD(bx, sy, BAY, 6);
      lips += `M${bx} ${sy + 0.6}h${BAY}`;
      under += rectD(bx, sy + 6, BAY, 5);
    }
  }

  const floor = woodFor(bg);
  return {
    wall:
      `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${back}"/>` +
      books.map((c, i) => (ds[i] ? path(ds[i], c) : "")).join("") +
      (bands ? path(bands, "#ffffff", ` opacity=".24"`) : "") +
      (edges ? path(edges, "#140b1f", ` opacity=".16"`) : "") +
      path(under, "#140b1f", ` opacity=".14"`) +
      path(shelves, wood) +
      line(lips, mix(wood, "#ffffff", 0.3), 1.2) +
      path(uprights, shade(wood, -0.08)),
    floor,
    floorFx: boards(floor, box),
  };
}

/* ------------------------------------------------------------- chalkboard */

/**
 * Chalk on one 200-unit tile, kept to the edges where the head and body
 * leave the board showing: an equation, pi, a right triangle, a graph, an
 * atom, an integral.
 */
const CHALK =
  // E = mc^2
  "M12 20 L12 38 M12 20 L22 20 M12 29 L20 29 M12 38 L22 38 M27 27 L35 27 M27 32 L35 32 " +
  "M40 38 L40 29 Q40 27 43 27 Q46 27 46 30 L46 38 M46 30 Q46 27 49 27 Q52 27 52 30 L52 38 " +
  "M64 29 Q60 27 58 30 Q56 34 58 37 Q60 39 64 37 M67 19 Q69 17 71 18 Q72 20 70 22 L67 25 L72 25 " +
  // pi, with a flourish under it
  "M150 22 L170 22 M155 22 L153 40 M165 22 Q164 33 169 40 M146 47 Q160 51 176 45 " +
  // a right triangle, with its right angle marked
  "M168 132 L196 132 L168 100 Z M168 126 L174 126 L174 132 " +
  // a graph: axes and a wave
  "M8 134 L50 134 M12 104 L12 138 M12 121 Q17 106 22 121 T32 121 T42 121 " +
  // an integral sign
  "M34 64 Q38 58 37 66 L34 86 Q33 92 29 88";

/**
 * A second board's worth, for the tiles in between, so a wide stage does not
 * repeat one set: water, a sum, a parabola, y = x^2, a circle and its radius.
 */
const CHALK_B =
  // H2O
  "M12 20 L12 38 M24 20 L24 38 M12 29 L24 29 M27 33 Q29 31 31 32 Q32 34 30 36 L27 39 L32 39 " +
  "M42 20 Q49 20 49 29 Q49 38 42 38 Q35 38 35 29 Q35 20 42 20 " +
  // a sigma
  "M168 20 L152 20 L162 31 L152 42 L168 42 " +
  // a parabola on its axes
  "M8 136 L50 136 M29 100 L29 140 M13 104 Q29 168 45 104 " +
  // y = x^2
  "M156 98 L161 106 M166 98 L158 116 M170 104 L177 104 M170 109 L177 109 M181 100 L189 110 M189 100 L181 110 " +
  "M191 94 Q193 92 195 93 Q196 95 194 97 L191 100 L196 100 " +
  // a circle with its radius
  "M18 70 A12 12 0 1 0 42 70 A12 12 0 1 0 18 70 M30 70 L41 64";

/** An atom's three orbits, as turns of one ellipse. */
const ORBITS = [0, 60, 120];

export function chalkboardScene(bg: string, box: Box): Scene {
  const [x0, y0, x1, y1] = box;
  const board = mix(shade(bg, -0.62), "#16302a", 0.35);
  const chalk = mix(bg, "#ffffff", 0.86);
  // The tray along the foot of the board, just above the floor.
  const ledgeY = HORIZON - 9;
  // The canvas replay in raster-core.ts takes no stroke from a group, so
  // every stroke carries its own.
  const chalkAttrs = (w: number, a: number) =>
    ` fill="none" stroke="${chalk}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${a}"`;
  let halo = "";
  let lines = "";
  let smudges = "";
  for (let ty = from(y0, 200, 0); ty < Math.min(y1, ledgeY); ty += 200) {
    for (let tx = from(x0, 200, 0); tx < x1; tx += 200) {
      const at = `translate(${tx} ${ty})`;
      // Alternate tiles carry the second set; the profile picture's tile is the first.
      const second = (Math.round(tx / 200) + Math.round(ty / 200)) & 1;
      const tile = (w: number, a: number) =>
        `<path d="${second ? CHALK_B : CHALK}" transform="${at}"${chalkAttrs(w, a)}/>` +
        (second ? "" : ORBITS.map((r) => `<ellipse cx="178" cy="72" rx="14" ry="5" transform="${at} rotate(${r} 178 72)"${chalkAttrs(w, a)}/>`).join(""));
      // A soft halo of chalk dust under the lines, then the lines.
      halo += tile(3.6, 0.08);
      lines += tile(1.7, 0.62);
      // Half-wiped chalk: broad, faint strokes.
      smudges += `M${tx + 20} ${ty + 160} Q${tx + 70} ${ty + 150} ${tx + 120} ${ty + 166} M${tx + 120} ${ty + 6} Q${tx + 150} ${ty + 2} ${tx + 190} ${ty + 10} `;
    }
  }
  const tray = ledgeY < y1
    ? path(rectD(x0, ledgeY, x1 - x0, 7), shade(board, 0.22)) +
      line(`M${x0} ${ledgeY + 0.6}h${x1 - x0}`, shade(board, 0.4), 1.2) +
      path(rectD(x0, ledgeY + 7, x1 - x0, 4), "#140b1f", ` opacity=".25"`) +
      // A few sticks of chalk on the tray, on the same lattice.
      (() => {
        let d = "";
        for (let x = from(x0, 200, 0); x < x1; x += 200) d += rectD(x + 128, ledgeY - 2.6, 12, 2.6) + rectD(x + 146, ledgeY - 2.4, 7, 2.4);
        return path(d, chalk, ` opacity=".9"`);
      })()
    : "";
  const floor = woodFor(bg);
  return {
    wall:
      `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${board}"/>` +
      (smudges ? line(smudges, chalk, 16, ` opacity=".05"`) : "") +
      halo +
      lines +
      tray,
    floor,
    floorFx: boards(floor, box),
  };
}

/* ----------------------------------------------------------------- campus */

/** Width of one bay of the hall, and the spacing of its towers and trees. */
const HALL_BAY = 48;
const TOWER_EVERY = 420;
const TOWER_AT = 168;
const TREE_EVERY = 260;

/**
 * A college quad: open sky with clouds, a long brick hall across the back
 * with arched windows, a clock tower beside the head, trees and a hedge,
 * a lawn underfoot. The sky is the backdrop colour; the brick, stone and
 * leaves are tinted by it.
 */
export function campusScene(bg: string, box: Box): Scene {
  const [x0, y0, x1, y1] = box;
  const top = Math.min(y1, HORIZON);
  const brick = mix(mix(shade(bg, -0.25), "#A65640", 0.78), bg, 0.08);
  const stone = mix(mix(brick, "#F1E3C8", 0.62), bg, 0.08);
  const slate = mix(shade(bg, -0.55), "#2B2F3A", 0.55);
  const glass = mix(bg, "#ffffff", 0.42);
  const leaf = mix("#3E7D48", bg, 0.22);
  const bark = mix("#6B4A33", bg, 0.2);
  const roofTop = HORIZON - 166;
  const face = HORIZON - 146;

  // Sky, hazier toward the horizon, and clouds on the 200-unit lattice.
  let haze = "";
  for (const [dy, a] of [[120, 0.05], [80, 0.06], [40, 0.07]] as const) haze += `<rect x="${x0}" y="${HORIZON - dy}" width="${x1 - x0}" height="${dy}" fill="#ffffff" opacity="${a}"/>`;
  let clouds = "";
  for (let ty = from(y0, 200, 0); ty < roofTop; ty += 200) {
    for (let tx = from(x0, 200, 0); tx < x1; tx += 200) {
      for (const [ax, ay, k] of [[30, 40, 1], [160, 92, 0.8]] as const) {
        for (const [cx, cy, r] of [[-14, 2, 10], [0, -5, 13], [15, -1, 10], [27, 3, 7]] as const) {
          clouds += circleD(tx + ax + cx * k, ty + ay + cy * k, r * k);
        }
      }
    }
  }

  // The hall: roof, cornice, brick, and two floors of arched windows per bay.
  let windows = "";
  let frames = "";
  let pilasters = "";
  let sills = "";
  for (let bx = from(x0, HALL_BAY, 0); bx < x1; bx += HALL_BAY) {
    pilasters += rectD(bx - 3, face + 5, 6, HORIZON - face - 5);
    for (const [wy, wh] of [[face + 24, 34], [face + 80, 44]] as const) {
      const wx = bx + 14;
      const ww = 20;
      const arch = `M${wx} ${wy + wh}V${wy + ww / 2}a${ww / 2} ${ww / 2} 0 0 1 ${ww} 0V${wy + wh}Z`;
      windows += arch;
      frames += `M${wx + ww / 2} ${wy + 2}V${wy + wh}M${wx} ${wy + wh * 0.55}H${wx + ww}`;
      sills += rectD(wx - 2, wy + wh, ww + 4, 3);
    }
  }
  const hall =
    path(rectD(x0, roofTop, x1 - x0, face - roofTop + 2), slate) +
    path(rectD(x0, roofTop, x1 - x0, 3), mix(slate, "#ffffff", 0.2)) +
    path(rectD(x0, face - 2, x1 - x0, 8), stone) +
    path(rectD(x0, face + 6, x1 - x0, HORIZON - face - 6), brick) +
    path(pilasters, mix(brick, stone, 0.45)) +
    path(windows, glass) +
    path(windows, "#140b1f", ` opacity=".12" transform="translate(0 3)"`) +
    line(frames, stone, 1.6) +
    path(sills, stone);

  // Clock towers, beside the head and then every TOWER_EVERY.
  let towers = "";
  for (let k = Math.floor((x0 - TOWER_AT - 30) / TOWER_EVERY); TOWER_AT + k * TOWER_EVERY - 30 < x1; k++) {
    const tx = TOWER_AT + k * TOWER_EVERY;
    if (tx + 30 < x0) continue;
    const shaftTop = HORIZON - 262;
    const belfry = HORIZON - 292;
    const spire = HORIZON - 345;
    const clockY = HORIZON - 232;
    towers +=
      path(rectD(tx - 22, shaftTop, 44, HORIZON - shaftTop), brick) +
      path(rectD(tx - 22, shaftTop, 5, HORIZON - shaftTop), mix(brick, stone, 0.45)) +
      // Its far side in shadow, and faint courses of brick.
      path(rectD(tx + 12, shaftTop, 10, HORIZON - shaftTop), "#140b1f", ` opacity=".12"`) +
      line(Array.from({ length: Math.floor((HORIZON - shaftTop) / 6) }, (_, i) => `M${tx - 17} ${shaftTop + 6 + i * 6}H${tx + 22}`).join(""), "#140b1f", 0.6, ` opacity=".07"`) +
      path(rectD(tx - 25, shaftTop - 4, 50, 6), stone) +
      path(rectD(tx - 17, belfry, 34, shaftTop - belfry), stone) +
      path(`M${tx - 8} ${shaftTop}V${belfry + 14}a8 8 0 0 1 16 0V${shaftTop}Z`, shade(slate, -0.1)) +
      path(rectD(tx - 20, belfry - 4, 40, 5), stone) +
      path(`M${tx - 20} ${belfry - 4}L${tx} ${spire}L${tx + 20} ${belfry - 4}Z`, slate) +
      path(`M${tx} ${spire}L${tx + 20} ${belfry - 4}H${tx + 6}Z`, "#140b1f", ` opacity=".18"`) +
      path(circleD(tx, spire - 2, 2.4), stone) +
      // The clock: a stone ring, a pale face, two hands at ten to two.
      path(circleD(tx, clockY, 12), stone) +
      path(circleD(tx, clockY, 9.5), mix("#FFF8E8", bg, 0.1)) +
      line(`M${tx} ${clockY}L${tx - 4.6} ${clockY - 3.4}M${tx} ${clockY}L${tx + 5.2} ${clockY - 6}`, slate, 1.6) +
      path(circleD(tx, clockY, 1.2), slate);
  }

  // Trees standing in front of the hall, and a hedge along the horizon.
  let canopy = "";
  let lit = "";
  let trunks = "";
  for (let k = Math.floor((x0 - 60) / TREE_EVERY); k * TREE_EVERY < x1 + 60; k++) {
    for (const cx of [4 + k * TREE_EVERY, 196 + k * TREE_EVERY]) {
      if (cx + 50 < x0 || cx - 50 > x1) continue;
      trunks += rectD(cx - 4, HORIZON - 52, 8, 52);
      canopy += circleD(cx, HORIZON - 74, 32) + circleD(cx - 22, HORIZON - 56, 22) + circleD(cx + 22, HORIZON - 58, 22) + circleD(cx + 2, HORIZON - 104, 24);
      lit += circleD(cx - 10, HORIZON - 104, 13) + circleD(cx - 20, HORIZON - 78, 12);
    }
  }
  let hedge = `M${from(x0, 14, 0) - 14} ${HORIZON}`;
  for (let x = from(x0, 14, 0) - 14; x < x1 + 14; x += 14) hedge += `a7 7 0 0 1 14 0`;
  hedge += `V${HORIZON + 1}H${from(x0, 14, 0) - 14}Z`;

  const lawn = mix("#7CB85B", bg, 0.18);
  let stripes = "";
  floorRows(y1).forEach(([a, b], i) => {
    if (i % 2) stripes += rectD(x0, a, x1 - x0, b - a);
  });
  // A head-and-shoulders crop ends above the hall's roof: sky, clouds and
  // the tower only.
  const low = y1 > roofTop;
  return {
    wall:
      (top > y0 ? `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${top - y0}" fill="${bg}"/>` : "") +
      haze +
      (clouds ? path(clouds, "#ffffff", ` opacity=".62"`) : "") +
      (low ? hall : "") +
      towers +
      (low && trunks ? path(trunks, bark) + path(canopy, leaf) + path(lit, mix(leaf, "#ffffff", 0.16), ` opacity=".7"`) : "") +
      (low ? path(hedge, shade(leaf, -0.12)) : ""),
    floor: lawn,
    floorFx: stripes ? path(stripes, "#ffffff", ` opacity=".07"`) : "",
  };
}
