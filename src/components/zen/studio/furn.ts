import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { box, cylinderBetween, merge, v3 } from "./geo";

/*
 * Handmade furniture: the pieces the photoscanned set does not have (a bed, a
 * wardrobe, a bath, a map table). Each builder drops geometry into a `Bag`,
 * grouped by material and already in world space, so a whole floor of
 * furniture merges into a dozen draws.
 *
 * Every piece is built facing +z with its origin at the middle of its foot
 * print on the floor; `ry` turns it about the vertical.
 */

export type MatKey =
  | "oak"
  | "walnut"
  | "linen"
  | "blue"
  | "ceramic"
  | "chrome"
  | "brass"
  | "mirror"
  | "steel"
  | "white"
  | "leather"
  | "glow"
  | "soil"
  | "water";

export class Bag {
  parts: Partial<Record<MatKey, THREE.BufferGeometry[]>> = {};
  add(key: MatKey, g: THREE.BufferGeometry) {
    (this.parts[key] ??= []).push(g);
  }
  merged() {
    const out: Partial<Record<MatKey, THREE.BufferGeometry>> = {};
    // Rounded boxes come without an index and the rest with one; merging needs them alike.
    for (const k of Object.keys(this.parts) as MatKey[])
      out[k] = merge((this.parts[k] as THREE.BufferGeometry[]).map((g) => (g.index ? g.toNonIndexed() : g)));
    return out;
  }
}

/** Puts local geometry in the world: turn about y, then move. */
function frame(bag: Bag, x: number, y: number, z: number, ry: number) {
  return (key: MatKey, g: THREE.BufferGeometry, lx = 0, ly = 0, lz = 0) => {
    g.translate(lx, ly, lz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    bag.add(key, g);
  };
}

const rbox = (w: number, h: number, d: number, r = 0.03, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
const cyl = (rt: number, rb: number, h: number, seg = 20) => new THREE.CylinderGeometry(rt, rb, h, seg);

/* ------------------------------------------------------------------- bedroom -- */

/** A platform bed with its head toward +x: frame, mattress, duvet, pillows, a throw. */
export function bed(bag: Bag, x: number, y: number, z: number, ry = 0) {
  const p = frame(bag, x, y, z, ry);
  p("oak", box(2.12, 0.16, 1.72, 0, 0.18, 0));
  p("oak", box(1.96, 0.1, 1.56, 0, 0.07, 0));
  p("linen", rbox(2.0, 0.26, 1.6, 0.06), -0.01, 0.39, 0);
  p("blue", box(0.1, 1.0, 1.84, 1.05, 0.52, 0));
  p("oak", box(0.04, 0.22, 1.84, 1.0, 1.05, 0));
  // The duvet lies over the lower two thirds and hangs a little over each side.
  p("linen", rbox(1.38, 0.1, 1.64, 0.045), -0.3, 0.57, 0);
  p("linen", rbox(1.38, 0.3, 0.05, 0.02), -0.3, 0.42, 0.8);
  p("linen", rbox(1.38, 0.3, 0.05, 0.02), -0.3, 0.42, -0.8);
  p("linen", rbox(0.05, 0.3, 1.64, 0.02), -1.0, 0.42, 0);
  // Pillows: two sleeping pillows, an accent cushion leaning on the headboard.
  const pillow = (lz: number, a: number) => {
    const g = rbox(0.42, 0.14, 0.7, 0.07);
    g.rotateY(a);
    p("linen", g, 0.74, 0.66, lz);
  };
  pillow(-0.4, 0.06);
  pillow(0.4, -0.05);
  const accent = rbox(0.12, 0.34, 0.5, 0.05);
  accent.rotateZ(-0.35);
  p("blue", accent, 0.84, 0.8, 0);
  // A throw folded across the foot.
  p("blue", rbox(0.42, 0.04, 1.68, 0.015), -0.62, 0.635, 0);
  p("blue", rbox(0.04, 0.22, 1.68, 0.015), -0.84, 0.54, 0);
}

/** A small bedside table with two drawers. */
export function nightstand(bag: Bag, x: number, y: number, z: number, ry = 0) {
  const p = frame(bag, x, y, z, ry);
  p("oak", box(0.42, 0.44, 0.4, 0, 0.26, 0));
  p("walnut", box(0.46, 0.03, 0.44, 0, 0.495, 0));
  p("walnut", box(0.04, 0.12, 0.04, 0.18, 0.06, 0.16));
  p("walnut", box(0.04, 0.12, 0.04, -0.18, 0.06, 0.16));
  p("walnut", box(0.04, 0.12, 0.04, 0.18, 0.06, -0.16));
  p("walnut", box(0.04, 0.12, 0.04, -0.18, 0.06, -0.16));
  p("walnut", box(0.38, 0.17, 0.012, 0, 0.16, 0.205));
  p("walnut", box(0.38, 0.17, 0.012, 0, 0.37, 0.205));
  p("brass", new THREE.SphereGeometry(0.014, 10, 8), 0, 0.16, 0.222);
  p("brass", new THREE.SphereGeometry(0.014, 10, 8), 0, 0.37, 0.222);
}

/** A wardrobe whose right-hand door is a full-length mirror. */
export function wardrobe(bag: Bag, x: number, y: number, z: number, ry = 0) {
  const p = frame(bag, x, y, z, ry);
  p("oak", box(1.3, 2.1, 0.58, 0, 1.11, 0));
  p("walnut", box(1.26, 0.06, 0.5, 0, 0.03, 0.02));
  p("oak", box(1.36, 0.04, 0.62, 0, 2.18, 0.01));
  p("walnut", box(0.62, 2.0, 0.025, -0.32, 1.1, 0.3));
  p("walnut", box(0.62, 0.02, 0.03, -0.32, 1.1, 0.31));
  // The mirror, in a slim frame.
  p("brass", box(0.64, 2.02, 0.02, 0.32, 1.1, 0.295));
  p("mirror", box(0.58, 1.96, 0.012, 0.32, 1.1, 0.308));
  p("brass", cyl(0.008, 0.008, 0.28, 8), -0.04, 1.1, 0.33);
  p("brass", cyl(0.008, 0.008, 0.28, 8), 0.04, 1.1, 0.33);
}

/* ------------------------------------------------------------------ bathroom -- */

/** A built-in bath, 1.7 m long, hollow. Its long side runs along x, its back at -z. */
export function tub(bag: Bag, x: number, y: number, z: number, ry = 0) {
  const p = frame(bag, x, y, z, ry);
  p("ceramic", box(1.7, 0.1, 0.74, 0, 0.05, 0));
  p("ceramic", box(0.09, 0.58, 0.74, 0.805, 0.29, 0));
  p("ceramic", box(0.09, 0.58, 0.74, -0.805, 0.29, 0));
  p("ceramic", box(1.52, 0.58, 0.09, 0, 0.29, 0.325));
  p("ceramic", box(1.52, 0.58, 0.09, 0, 0.29, -0.325));
  p("ceramic", box(1.52, 0.1, 0.6, 0, 0.14, 0));
  // The water, a little below the rim.
  p("water", new THREE.PlaneGeometry(1.5, 0.56).rotateX(-Math.PI / 2), 0, 0.4, 0);
  // Taps at the east end.
  p("chrome", cyl(0.012, 0.012, 0.14, 10), 0.74, 0.65, -0.3);
  p("chrome", cylinderBetween(v3(0.74, 0.72, -0.3), v3(0.74, 0.72, -0.12), 0.011, 8));
  p("chrome", new THREE.SphereGeometry(0.02, 10, 8), 0.82, 0.68, -0.3);
  // A tray across it, with a candle's worth of things on it.
  p("walnut", box(0.12, 0.02, 0.9, 0.2, 0.6, 0));
}

/** A close-coupled toilet; the tank is at -z. */
export function toilet(bag: Bag, x: number, y: number, z: number, ry = 0) {
  const p = frame(bag, x, y, z, ry);
  p("ceramic", cyl(0.12, 0.15, 0.3, 18), 0, 0.15, 0.08);
  const bowl = new THREE.SphereGeometry(0.2, 20, 14);
  bowl.scale(0.95, 0.72, 1.3);
  p("ceramic", bowl, 0, 0.4, 0.17);
  const seat = cyl(0.2, 0.2, 0.03, 24);
  seat.scale(0.95, 1, 1.32);
  p("white", seat, 0, 0.5, 0.17);
  const lid = cyl(0.185, 0.185, 0.02, 24);
  lid.scale(0.95, 1, 1.3);
  p("white", lid, 0, 0.525, 0.17);
  p("ceramic", box(0.38, 0.42, 0.18, 0, 0.55, -0.2));
  p("chrome", cyl(0.025, 0.025, 0.02, 12), 0, 0.77, -0.2);
}

/** A pedestal basin with a mirror cabinet above it; the wall is at -z. */
export function basin(bag: Bag, x: number, y: number, z: number, ry = 0) {
  const p = frame(bag, x, y, z, ry);
  p("ceramic", cyl(0.07, 0.1, 0.72, 16), 0, 0.36, 0.0);
  const bowl = cyl(0.28, 0.2, 0.14, 24);
  bowl.scale(1, 1, 0.78);
  p("ceramic", bowl, 0, 0.8, 0.05);
  p("chrome", cyl(0.012, 0.012, 0.12, 10), 0, 0.93, -0.12);
  p("chrome", cylinderBetween(v3(0, 0.99, -0.12), v3(0, 0.99, -0.03), 0.01, 8));
  p("white", box(0.7, 0.74, 0.12, 0, 1.62, -0.19));
  p("mirror", box(0.64, 0.68, 0.01, 0, 1.62, -0.125));
}

/** A heated towel ladder with two towels over its rungs. */
export function towelLadder(bag: Bag, x: number, y: number, z: number, ry = 0) {
  const p = frame(bag, x, y, z, ry);
  for (const dx of [-0.2, 0.2]) p("chrome", cyl(0.012, 0.012, 1.15, 8), dx, 0.9, -0.03);
  for (let i = 0; i < 6; i++) p("chrome", cyl(0.008, 0.008, 0.4, 8).rotateZ(Math.PI / 2), 0, 0.42 + i * 0.2, -0.03);
  p("blue", rbox(0.34, 0.5, 0.05, 0.02), 0, 0.7, 0.0);
  p("linen", rbox(0.34, 0.42, 0.05, 0.02), 0, 1.08, 0.0);
}

/* ------------------------------------------------------------------ map room -- */

/** A broad table with a top for a map, `w` by `d` under its top, 0.78 high. */
export function mapTable(bag: Bag, x: number, y: number, z: number, ry = 0, w = 1.7, d = 0.95) {
  const p = frame(bag, x, y, z, ry);
  p("walnut", rbox(w + 0.04, 0.06, d + 0.03, 0.02), 0, 0.75, 0);
  p("oak", box(w - 0.18, 0.08, d - 0.17, 0, 0.68, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p("steel", box(0.05, 0.72, 0.05, sx * (w / 2 - 0.09), 0.36, sz * (d / 2 - 0.075)));
}

/** A globe's stand: base, column and the brass meridian. The globe itself is a textured sphere. */
export function globeStand(bag: Bag, x: number, y: number, z: number, ry = 0, r = 0.22) {
  const p = frame(bag, x, y, z, ry);
  p("walnut", cyl(0.17, 0.2, 0.04, 28), 0, 0.02, 0);
  p("walnut", cyl(0.05, 0.08, 0.5, 16), 0, 0.29, 0);
  p("brass", cyl(0.02, 0.02, 0.18, 10), 0, 0.62, 0);
  const ring = new THREE.TorusGeometry(r + 0.03, 0.009, 8, 40, Math.PI * 1.15);
  ring.rotateZ(-Math.PI * 0.3);
  p("brass", ring, 0, 0.62 + r + 0.1, 0);
}

/** A telescope on a tripod, aimed up and out (toward +z and up); `spread` is the feet's radius. */
export function telescope(bag: Bag, x: number, y: number, z: number, ry = 0, spread = 0.62) {
  const p = frame(bag, x, y, z, ry);
  const top = v3(0, 1.28, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    p("steel", cylinderBetween(top, v3(Math.cos(a) * spread, 0.02, Math.sin(a) * spread), 0.012, 8));
    // A rubber foot under each leg.
    p("leather", cyl(0.02, 0.024, 0.03, 10), Math.cos(a) * spread, 0.015, Math.sin(a) * spread);
  }
  // The spreader that braces the legs, a third of the way up.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const k = 0.62;
    p("steel", cylinderBetween(v3(0, 0.52, 0), v3(Math.cos(a) * spread * k, 0.02 + 1.26 * (1 - k), Math.sin(a) * spread * k), 0.007, 6));
  }
  p("steel", cyl(0.035, 0.035, 0.02, 14), 0, 0.52, 0);
  p("steel", cyl(0.05, 0.05, 0.08, 14), 0, 1.3, 0);
  // The tube, tilted up toward the sky and out over the rail.
  const a = v3(0, 1.38, -0.5);
  const b = v3(0, 1.74, 0.55);
  p("white", cylinderBetween(a, b, 0.055, 20));
  p("brass", cylinderBetween(b.clone().lerp(a, 0.04), b.clone().lerp(a, 0.0), 0.062, 20));
  p("brass", cylinderBetween(a.clone().lerp(b, 0.0), a.clone().lerp(b, 0.05), 0.04, 14));
  p("steel", cylinderBetween(a.clone().lerp(b, 0.25).add(v3(0, 0.1, 0)), a.clone().lerp(b, 0.55).add(v3(0, 0.1, 0)), 0.018, 10));
}

/* --------------------------------------------------------------- roof terrace -- */

/** An outdoor sofa: a timber frame with deep cushions. Length along x, back at -z. */
export function outdoorSofa(bag: Bag, x: number, y: number, z: number, ry = 0, len = 2.1) {
  const p = frame(bag, x, y, z, ry);
  p("walnut", box(len, 0.1, 0.86, 0, 0.12, 0));
  for (const sx of [-1, 1]) {
    p("walnut", box(0.08, 0.5, 0.86, sx * (len / 2 - 0.04), 0.35, 0));
    p("walnut", box(0.06, 0.12, 0.06, sx * (len / 2 - 0.1), 0.06, 0.36));
    p("walnut", box(0.06, 0.12, 0.06, sx * (len / 2 - 0.1), 0.06, -0.36));
  }
  p("walnut", box(len - 0.16, 0.4, 0.06, 0, 0.45, -0.4));
  const n = len > 1.6 ? 2 : 1;
  const w = (len - 0.2) / n;
  for (let i = 0; i < n; i++) {
    const cx = -((len - 0.2) / 2) + w * (i + 0.5);
    p("linen", rbox(w - 0.02, 0.16, 0.66, 0.06), cx, 0.25, 0.08);
    const back = rbox(w - 0.02, 0.4, 0.16, 0.06);
    back.rotateX(-0.2);
    p("linen", back, cx, 0.5, -0.27);
  }
  p("blue", rbox(0.4, 0.4, 0.12, 0.05), -len / 2 + 0.32, 0.5, -0.1);
}

/** A round fire bowl on a short plinth. */
export function fireBowl(bag: Bag, x: number, y: number, z: number, r = 0.42) {
  const p = frame(bag, x, y, z, 0);
  p("steel", cyl(r * 0.55, r * 0.6, 0.34, 24), 0, 0.17, 0);
  p("steel", cyl(r, r * 0.8, 0.16, 28), 0, 0.42, 0);
  p("soil", cyl(r * 0.92, r * 0.92, 0.01, 28), 0, 0.5, 0);
}

/** A timber pergola: posts, two beams and slatted rafters. Spans x by z, `h` high. */
export function pergola(bag: Bag, x0: number, x1: number, z0: number, z1: number, y: number, h = 2.6) {
  const p = frame(bag, 0, y, 0, 0);
  for (const px of [x0, x1]) for (const pz of [z0, z1]) p("walnut", box(0.14, h, 0.14, px, h / 2, pz));
  for (const pz of [z0, z1]) p("walnut", box(x1 - x0 + 0.5, 0.2, 0.1, (x0 + x1) / 2, h + 0.1, pz));
  const n = Math.round((x1 - x0) / 0.35);
  for (let i = 0; i <= n; i++) p("walnut", box(0.05, 0.08, z1 - z0 + 0.5, x0 + ((x1 - x0) * i) / n, h + 0.24, (z0 + z1) / 2));
}

/** A raised planter box: timber sides with soil. */
export function planter(bag: Bag, x: number, y: number, z: number, w: number, d: number, ry = 0) {
  const p = frame(bag, x, y, z, ry);
  p("walnut", box(w, 0.5, d, 0, 0.25, 0));
  p("soil", new THREE.PlaneGeometry(w - 0.1, d - 0.1).rotateX(-Math.PI / 2), 0, 0.5, 0);
}

/** A bicycle, forward along +x, leaning on its side by `lean` radians toward +z. `frame` picks the colour. */
export function bike(bag: Bag, x: number, y: number, z: number, ry = 0, frameKey: MatKey = "blue", lean = 0.16) {
  const parts: Array<[MatKey, THREE.BufferGeometry]> = [];
  const r = 0.33;
  const tube = (a: [number, number], b: [number, number], rad = 0.014) =>
    cylinderBetween(v3(a[0], a[1], 0), v3(b[0], b[1], 0), rad, 8);
  for (const wx of [-0.52, 0.52]) {
    parts.push(["steel", new THREE.TorusGeometry(r, 0.02, 8, 30).translate(wx, r + 0.02, 0)]);
    parts.push(["chrome", cyl(0.015, 0.015, 0.12, 8).rotateX(Math.PI / 2).translate(wx, r + 0.02, 0)]);
  }
  const seat: [number, number] = [-0.26, 0.9];
  const head: [number, number] = [0.4, 0.84];
  const bb: [number, number] = [-0.04, 0.32];
  const rear: [number, number] = [-0.52, r + 0.02];
  const front: [number, number] = [0.52, r + 0.02];
  for (const [a, b] of [[bb, seat], [seat, head], [head, bb], [seat, rear], [bb, rear]] as Array<[[number, number], [number, number]]>) parts.push([frameKey, tube(a, b, 0.016)]);
  parts.push(["chrome", tube(head, front, 0.012)]);
  parts.push(["steel", tube([0.4, 0.84], [0.36, 0.98], 0.012)]);
  parts.push(["steel", box(0.04, 0.03, 0.5, 0.36, 1.0, 0)]);
  parts.push(["leather", box(0.24, 0.05, 0.12, -0.3, 0.95, 0)]);
  parts.push(["steel", box(0.12, 0.02, 0.12, -0.04, 0.3, 0.12)]);
  const lx = y;
  for (const [k, g] of parts) {
    g.rotateX(lean);
    if (ry) g.rotateY(ry);
    g.translate(x, lx, z);
    bag.add(k, g);
  }
}
