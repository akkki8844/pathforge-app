import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/*
 * Small builders for the handmade parts of the building: boxes, rods, sheets
 * of glass, walls with holes cut in them. Everything returns plain geometry so
 * a room can merge a hundred of them into one draw.
 */

export const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** A rod between two points. */
export function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 10) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  return g.translate(m.x, m.y, m.z);
}

/** A sheet as a quad from four corners (counter-clockwise from the front). */
export function quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([...a.toArray(), ...b.toArray(), ...c.toArray(), ...d.toArray()], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

/** Vector shorthand. */
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Merge, loudly: mismatched attributes would otherwise hand back null and a blank room. */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts);
  if (!g) throw new Error("zen: geometry parts cannot be merged (attributes differ)");
  return g;
}

/** A turned vessel: a lathe profile as [radius, height] pairs. */
export const lathe = (profile: Array<[number, number]>, seg = 24) =>
  new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** An opening in a wall: its centre along the wall, its width, and its sill and head above the wall's base. */
export type Hole = { c: number; w: number; sill: number; head: number };

/**
 * The solid pieces of a wall run from `a0` to `a1` along its length, with
 * holes cut out. `make(u0, u1, yBottom, yTop)` builds one piece, so the same
 * routine serves a wall that runs along x and one that runs along z.
 */
export function wallRun(
  a0: number,
  a1: number,
  holes: Hole[],
  y0: number,
  y1: number,
  make: (u0: number, u1: number, ya: number, yb: number) => THREE.BufferGeometry,
) {
  const out: THREE.BufferGeometry[] = [];
  const hs = holes.slice().sort((p, q) => p.c - q.c);
  let u = a0;
  for (const h of hs) {
    const lo = h.c - h.w / 2;
    const hi = h.c + h.w / 2;
    if (lo > u + 1e-4) out.push(make(u, lo, y0, y1));
    if (h.sill > 1e-4) out.push(make(lo, hi, y0, y0 + h.sill));
    if (y0 + h.head < y1 - 1e-4) out.push(make(lo, hi, y0 + h.head, y1));
    u = hi;
  }
  if (a1 > u + 1e-4) out.push(make(u, a1, y0, y1));
  return out;
}

/**
 * The steel frame and glass of one opening. `axis` is the way the wall runs
 * ("x": along x at z = `fixed`; "z": along z at x = `fixed`). Windows get a
 * mullion and a transom; a door (`sill` 0) gets a centre post and no sill bar.
 */
export function openingParts(axis: "x" | "z", fixed: number, base: number, h: Hole, opts: { bars?: number; depth?: number } = {}) {
  const f = 0.06;
  const d = opts.depth ?? 0.12;
  const y0 = base + h.sill;
  const y1 = base + h.head;
  const yc = (y0 + y1) / 2;
  const frame: THREE.BufferGeometry[] = [];
  const put = (w: number, ht: number, c: number, y: number, depth = d) =>
    frame.push(axis === "x" ? box(w, ht, depth, c, y, fixed) : box(depth, ht, w, fixed, y, c));
  const lo = h.c - h.w / 2;
  const hi = h.c + h.w / 2;
  put(h.w, f, h.c, y1 - f / 2);
  if (h.sill > 1e-4) put(h.w, f, h.c, y0 + f / 2);
  put(f, y1 - y0, lo + f / 2, yc);
  put(f, y1 - y0, hi - f / 2, yc);
  const bars = opts.bars ?? (h.w > 1.5 ? 1 : 0);
  for (let i = 1; i <= bars; i++) put(0.04, y1 - y0, lo + (h.w * i) / (bars + 1), yc, d * 0.8);
  if (h.sill > 1e-4 && y1 - y0 > 1.0) put(h.w, 0.04, h.c, y0 + (y1 - y0) * 0.68, d * 0.8);
  const glass = axis === "x" ? new THREE.PlaneGeometry(h.w, y1 - y0).translate(h.c, yc, fixed) : new THREE.PlaneGeometry(h.w, y1 - y0).rotateY(Math.PI / 2).translate(fixed, yc, h.c);
  return { frame, glass };
}

/**
 * A glass guard along a polyline at floor height `y`: a steel post at every
 * joint and every ~1.5 m between, a pane of glass between posts, a round
 * handrail on top. Returns the three kinds of part, ready to merge.
 */
export function railing(points: THREE.Vector3[], y: number, height = 1.0) {
  const posts: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  const tops: THREE.BufferGeometry[] = [];
  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s];
    const b = points[s + 1];
    const len = a.distanceTo(b);
    const n = Math.max(1, Math.round(len / 1.5));
    const gap = (0.035 * n) / len;
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      posts.push(box(0.05, height, 0.05, p.x, y + height / 2, p.z));
      if (i < n) {
        const q = a.clone().lerp(b, (i + 1) / n);
        const pa = p.clone().lerp(q, gap);
        const pb = q.clone().lerp(p, gap);
        panes.push(quad(v3(pa.x, y + 0.07, pa.z), v3(pb.x, y + 0.07, pb.z), v3(pb.x, y + height - 0.06, pb.z), v3(pa.x, y + height - 0.06, pa.z)));
      }
    }
    tops.push(cylinderBetween(v3(a.x, y + height, a.z), v3(b.x, y + height, b.z), 0.024));
  }
  return { posts, panes, tops };
}
