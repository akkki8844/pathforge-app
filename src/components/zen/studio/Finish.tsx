import { memo, useMemo } from "react";
import * as THREE from "three";
import { DOORWAY, ROOM, UP, UPPER, WELL, WING } from "./stage";
import { EAST, NORTH, WEST } from "./Upper";
import { box, cylinderBetween, merge, v3, type Hole } from "./geo";
import { tagCut, type CutSide } from "./reveal";
import { useTones, type Tone } from "./tone";
import type { Anim } from "./anim";

/*
 * The finish that makes the house read as lived in rather than a set.
 *
 * Upstairs: painted skirting along every wall, timber boards under the
 * windows, panel radiators under the two north windows, curtains drawn back
 * beside the bedroom and college room windows, and a light switch by every
 * door. Downstairs: the same skirting round the study and the commons (not
 * the slatted wall, which runs to the floor), and switches by the doorway.
 *
 * Everything on an outer wall is tagged with that wall's side and everything
 * on a partition is "inner", so the cutaway takes it away with its wall.
 */

const Y = UPPER.y;
const N = ROOM.back;
const S = ROOM.front;
const W = -ROOM.halfW;
const E = ROOM.halfW;
/** The partition's two faces: the rooms' side and the hall's. */
const ROW_ROOM = UP.row - 0.05;
const ROW_HALL = UP.row + 0.05;
/** The two splits between the north rooms, by face. */
const SPLIT_BED = UP.splits[0] - 0.05;
const SPLIT_COLLEGE = UP.splits[1] + 0.05;

const SK_H = 0.1;
const SK_D = 0.016;
/** Each door's trim stands 0.05 proud of its jambs; skirting stops at the trim. */
const TRIM = 0.05;

/* --------------------------------------------------------------- materials -- */

const std = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.6, envMapIntensity: 0.5, ...o });

/** Satin paint, a shade warmer than the walls, so the board reads as a band. */
const skirtMat = std("#3a3d47", { roughness: 0.38 });
const sillMat = std("#5a4633", { roughness: 0.45 });
const radMat = std("#55585f", { roughness: 0.35, metalness: 0.15 });
const plateMat = std("#5d5f66", { roughness: 0.4 });
const chromeMat = std("#dfe3ea", { metalness: 1, roughness: 0.2, envMapIntensity: 1.1 });
const railMat = std("#2a2c33", { metalness: 0.6, roughness: 0.4 });
const curtainMat = std("#6d6a64", { roughness: 1, envMapIntensity: 0.2, side: THREE.DoubleSide });

const TONES: Tone[] = [
  [skirtMat, "#3a3d47", "#e9e4da"],
  [sillMat, "#5a4633", "#cdb48f"],
  [radMat, "#55585f", "#f3f2ef"],
  [plateMat, "#5d5f66", "#f6f5f2"],
  [railMat, "#2a2c33", "#3b3e46"],
  [curtainMat, "#6d6a64", "#ebe6dc"],
];

/* -------------------------------------------------------------------- parts -- */

type Part = THREE.BufferGeometry;

/** A run of skirting along a wall face. `axis` is the direction the run goes. */
/** How far the bevel on the skirting's top drops from the wall to its face. */
const SK_BEVEL = 0.014;

/**
 * A run of skirting along a wall face, `axis` the direction it runs. Its
 * profile is a board with a bevelled top that falls from the wall to the
 * face, so there is no flat top: a flat sliver lit from above shimmered into
 * a dashed line at any distance.
 */
function skirt(out: Part[], side: CutSide, axis: "x" | "z", fixed: number, a: number, b: number, inward: 1 | -1, base = Y, h = SK_H) {
  if (b - a < 0.02) return;
  // (along, out from the wall, up) to world.
  const at = (u: number, w: number, y: number) =>
    axis === "x" ? new THREE.Vector3(u, base + y, fixed + inward * w) : new THREE.Vector3(fixed + inward * w, base + y, u);
  const pos: number[] = [];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();
  /** A quad as two triangles, wound so its normal points along `want`. */
  const quad4 = (p: THREE.Vector3[], want: THREE.Vector3) => {
    n.crossVectors(e1.subVectors(p[1], p[0]), e2.subVectors(p[2], p[0]));
    const q = n.dot(want) < 0 ? [p[0], p[3], p[2], p[1]] : p;
    for (const i of [0, 1, 2, 0, 2, 3]) pos.push(q[i].x, q[i].y, q[i].z);
  };
  const D = SK_D;
  const top = h - SK_BEVEL;
  const outward = axis === "x" ? new THREE.Vector3(0, 0, inward) : new THREE.Vector3(inward, 0, 0);
  const along = axis === "x" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  // The face, the bevel, and the two ends.
  quad4([at(a, D, 0), at(b, D, 0), at(b, D, top), at(a, D, top)], outward);
  quad4([at(a, D, top), at(b, D, top), at(b, 0, h), at(a, 0, h)], outward.clone().add(new THREE.Vector3(0, 1, 0)));
  for (const [u, dir] of [[a, -1], [b, 1]] as Array<[number, number]>) quad4([at(u, 0, 0), at(u, D, 0), at(u, D, top), at(u, 0, h)], along.clone().multiplyScalar(dir));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  out.push(tagCut(g, side));
}

/** Spans of a run with the doors (and their trim) taken out. */
function around(a: number, b: number, doors: Array<[number, number]>) {
  const spans: Array<[number, number]> = [];
  let u = a;
  for (const [d0, d1] of doors.slice().sort((p, q) => p[0] - q[0])) {
    if (d0 - TRIM > u) spans.push([u, d0 - TRIM]);
    u = Math.max(u, d1 + TRIM);
  }
  if (b > u) spans.push([u, b]);
  return spans;
}

function buildSkirting() {
  const out: Part[] = [];
  const [bedDoor, bathDoor, collegeDoor] = UP.doors;
  // North wall, inside the bedroom and the college room (the bath is tiled).
  skirt(out, "back", "x", N, W, SPLIT_BED, 1);
  skirt(out, "back", "x", N, SPLIT_COLLEGE, E, 1);
  // West wall: the bedroom, then the hall.
  skirt(out, "left", "z", W, N, ROW_ROOM, 1);
  skirt(out, "left", "z", W, ROW_HALL, S, 1);
  // East wall: the college room, then the hall either side of the roof door,
  // and the short piece south of the stairwell.
  skirt(out, "uright", "z", E, N, ROW_ROOM, -1);
  skirt(out, "uright", "z", E, ROW_HALL, UP.roofDoor.z0, -1);
  skirt(out, "uright", "z", E, UP.roofDoor.z1, WELL.z0, -1);
  skirt(out, "uright", "z", E, WELL.z1, S, -1);
  // South wall: the two piers either side of the glazing.
  skirt(out, "front", "x", S, W, -3.7, -1);
  skirt(out, "front", "x", S, 3.7, E, -1);
  // The partition, on its rooms' side (not the bath) and along the hall.
  for (const [a, b] of around(W, SPLIT_BED, [bedDoor])) skirt(out, "inner", "x", ROW_ROOM, a, b, -1);
  for (const [a, b] of around(SPLIT_COLLEGE, E, [collegeDoor])) skirt(out, "inner", "x", ROW_ROOM, a, b, -1);
  for (const [a, b] of around(W, E, [bedDoor, bathDoor, collegeDoor])) skirt(out, "inner", "x", ROW_HALL, a, b, 1);
  // The splits, on the bedroom's side and the college room's.
  skirt(out, "inner", "z", SPLIT_BED, N, ROW_ROOM, -1);
  skirt(out, "inner", "z", SPLIT_COLLEGE, N, ROW_ROOM, 1);
  return merge(out);
}

/** A timber board under each window: 0.05 into the reveal, 0.05 into the room. */
function buildSills() {
  const out: Part[] = [];
  const t = 0.035;
  const along = (holes: Hole[], side: CutSide, axis: "x" | "z", face: number, inward: 1 | -1, skip: (h: Hole) => boolean = () => false) => {
    for (const h of holes) {
      if (h.sill < 0.05 || skip(h)) continue;
      const y = Y + h.sill - t / 2;
      const c = face + inward * 0.005;
      out.push(tagCut(axis === "x" ? box(h.w + 0.12, t, 0.1, h.c, y, c) : box(0.1, t, h.w + 0.12, c, y, h.c), side));
    }
  };
  along(NORTH, "back", "x", N, 1);
  along(WEST, "left", "z", W, 1);
  // Not the tall east window over the stairwell: the handrail runs past it.
  along(EAST, "uright", "z", E, -1, (h) => h.c > WELL.z0);
  return merge(out);
}

/** A double panel radiator against the north wall, `w` wide, centred on x. */
function radiator(out: { body: Part[]; chrome: Part[] }, x: number, w: number) {
  const h = 0.5;
  const y0 = Y + 0.15;
  const zb = N + 0.05;
  const yc = y0 + h / 2;
  out.body.push(
    tagCut(box(w, h, 0.022, x, yc, zb + 0.011), "back"),
    tagCut(box(w, h, 0.022, x, yc, zb + 0.06), "back"),
    // The convector between the panels, seen through the top grille.
    tagCut(box(w - 0.04, 0.014, 0.05, x, y0 + h - 0.007, zb + 0.036), "back"),
  );
  // The front panel's pressed vertical channels.
  for (let u = -w / 2 + 0.04; u <= w / 2 - 0.035; u += 0.05) out.body.push(tagCut(box(0.016, h - 0.05, 0.006, x + u, yc, zb + 0.074), "back"));
  // Valves and the pipes down into the floor, at each end.
  for (const s of [-1, 1]) {
    const px = x + s * (w / 2 + 0.035);
    out.chrome.push(
      tagCut(cylinderBetween(v3(px, Y + 0.005, zb + 0.035), v3(px, y0 + 0.06, zb + 0.035), 0.009, 8), "back"),
      tagCut(cylinderBetween(v3(x + s * (w / 2), y0 + 0.06, zb + 0.035), v3(px, y0 + 0.06, zb + 0.035), 0.009, 8), "back"),
    );
  }
  out.chrome.push(tagCut(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 14).translate(x - w / 2 - 0.035, y0 + 0.1, zb + 0.035), "back"));
}

function buildRadiators() {
  const out = { body: [] as Part[], chrome: [] as Part[] };
  radiator(out, NORTH[0].c, 1.2);
  radiator(out, NORTH[2].c, 1.0);
  return { body: merge(out.body), chrome: merge(out.chrome) };
}

/** A switch by each door's latch side, on both faces, and a few sockets low on the walls. */
function buildPlates() {
  const out: Part[] = [];
  const plate = (side: CutSide, axis: "x" | "z", face: number, inward: 1 | -1, u: number, y: number, w = 0.082) => {
    const c = face + (inward * 0.012) / 2;
    const k = face + inward * 0.015;
    out.push(tagCut(axis === "x" ? box(w, 0.082, 0.012, u, y, c) : box(0.012, 0.082, w, c, y, u), side));
    // The rocker, or the socket's face, a little proud.
    out.push(tagCut(axis === "x" ? box(0.034, 0.046, 0.006, u, y, k) : box(0.006, 0.046, 0.034, k, y, u), side));
  };
  for (const [a] of UP.doors) {
    const u = a - TRIM - 0.13;
    plate("inner", "x", ROW_HALL, 1, u, Y + 1.05);
    plate("inner", "x", ROW_ROOM, -1, u, Y + 1.05);
  }
  // Sockets: by the hall desk, along the hall, beside the bed, inside the college room's door.
  plate("left", "z", W, 1, 3.05, Y + 0.3);
  plate("inner", "x", ROW_HALL, 1, -1.05, Y + 0.3);
  plate("inner", "z", SPLIT_BED, -1, -1.05, Y + 0.3);
  plate("inner", "x", ROW_ROOM, -1, 1.95, Y + 0.3);
  return merge(out);
}

/**
 * Curtains drawn back to either side of a window: each a pleated panel from
 * the rail to the floor. `axis` is the wall's direction; `face` its inner
 * plane; `lo`/`hi` the window's edges along it.
 */
function buildCurtains() {
  const cloth: Part[] = [];
  const rail: Part[] = [];
  const top = Y + 2.3;
  const panel = (side: CutSide, axis: "x" | "z", face: number, inward: 1 | -1, a: number, b: number) => {
    const width = b - a;
    const height = top - 0.02 - (Y + 0.015);
    const folds = Math.max(3, Math.round(width / 0.085));
    const g = new THREE.PlaneGeometry(width, height, folds * 4, 1);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      // Pleats: a soft wave, deeper at the hem where the cloth falls free.
      const t = (pos.getY(i) + height / 2) / height;
      const amp = 0.022 + (1 - t) * 0.01;
      pos.setZ(i, Math.sin(((x + width / 2) / width) * folds * Math.PI * 2) * amp);
    }
    g.computeVertexNormals();
    const yc = Y + 0.015 + height / 2;
    const off = face + inward * 0.085;
    if (axis === "x") g.translate((a + b) / 2, yc, off);
    else g.rotateY(Math.PI / 2).translate(off, yc, (a + b) / 2);
    cloth.push(tagCut(g, side));
  };
  /** `left`/`right` are the gathered widths; `past` how far the rail runs beyond the far edge. */
  const run = (side: CutSide, axis: "x" | "z", face: number, inward: 1 | -1, lo: number, hi: number, left: number, right: number, past = 0.15) => {
    panel(side, axis, face, inward, lo - 0.15, lo - 0.15 + left);
    panel(side, axis, face, inward, hi + past - right, hi + past);
    const off = face + inward * 0.085;
    const a = axis === "x" ? v3(lo - 0.22, top, off) : v3(off, top, lo - 0.22);
    const b = axis === "x" ? v3(hi + past + 0.07, top, off) : v3(off, top, hi + past + 0.07);
    rail.push(tagCut(cylinderBetween(a, b, 0.013, 10), side));
    for (const p of [a, b]) rail.push(tagCut(new THREE.SphereGeometry(0.024, 12, 8).translate(p.x, p.y, p.z), side));
    // Brackets back to the wall.
    for (const p of [a, b]) {
      const w = axis === "x" ? v3(p.x + (p === a ? 0.05 : -0.05), top, face) : v3(face, top, p.z + (p === a ? 0.05 : -0.05));
      const q = axis === "x" ? v3(w.x, top, off) : v3(off, top, w.z);
      rail.push(tagCut(cylinderBetween(w, q, 0.007, 6), side));
    }
  };
  const bedN = NORTH[0];
  run("back", "x", N, 1, bedN.c - bedN.w / 2, bedN.c + bedN.w / 2, 0.36, 0.36);
  const colN = NORTH[2];
  run("back", "x", N, 1, colN.c - colN.w / 2, colN.c + colN.w / 2, 0.33, 0.33);
  // The bedroom's west window: the panel toward the wardrobe is a narrow one,
  // and the rail stops short of the wardrobe's side.
  const bedW = WEST[0];
  run("left", "z", W, 1, bedW.c - bedW.w / 2, bedW.c + bedW.w / 2, 0.3, 0.2, 0.03);
  return { cloth: merge(cloth), rail: merge(rail) };
}

/* -------------------------------------------------------------- downstairs -- */

/** The ground floor's skirting is a little taller: its rooms are 4.8 m high. */
const GROUND_H = 0.14;

function buildGroundSkirting() {
  const out: Part[] = [];
  const g = (side: CutSide, axis: "x" | "z", fixed: number, a: number, b: number, inward: 1 | -1) =>
    skirt(out, side, axis, fixed, a, b, inward, 0, GROUND_H);
  const xs = ROOM.halfW;
  // The doorway between the study and the commons has a 0.06 trim each side.
  const d0 = DOORWAY.z0 - 0.06;
  const d1 = DOORWAY.z1 + 0.06;
  // The study: the back wall from the slats to the corner, the east wall either
  // side of the doorway, and the two piers of the glass front.
  g("back", "x", ROOM.back, -xs + 0.05, xs, 1);
  g("right", "z", xs, ROOM.back, d0, -1);
  g("right", "z", xs, d1, ROOM.front, -1);
  g("front", "x", ROOM.front, -xs + 0.05, -3.7, -1);
  g("front", "x", ROOM.front, 3.7, xs, -1);
  // The commons: its north wall, the east wall, the shared wall either side
  // of the doorway, and its own two piers.
  g("back", "x", WING.back, WING.x0, WING.x1, 1);
  g("right", "z", WING.x1, WING.back, WING.front, -1);
  g("right", "z", WING.x0, WING.back, d0, 1);
  g("right", "z", WING.x0, d1, WING.front, 1);
  g("front", "x", WING.front, WING.x0, 5.3, -1);
  g("front", "x", WING.front, 5.3 + 8.8, WING.x1, -1);
  return merge(out);
}

/** A switch each side of the doorway into the commons, at the latch height. */
function buildGroundPlates() {
  const out: Part[] = [];
  const y = 1.1;
  // South of the opening: the directory sign hangs north of it.
  const z = DOORWAY.z1 + 0.06 + 0.14;
  for (const [x, inward] of [[ROOM.halfW, -1], [WING.x0, 1]] as Array<[number, 1 | -1]>) {
    out.push(tagCut(box(0.012, 0.082, 0.082, x + (inward * 0.012) / 2, y, z), "right"));
    out.push(tagCut(box(0.006, 0.046, 0.034, x + inward * 0.015, y, z), "right"));
  }
  return merge(out);
}

export const GroundFinish = memo(function GroundFinish({ anim }: { anim: Anim }) {
  useTones(anim, TONES);
  const skirting = useMemo(buildGroundSkirting, []);
  const plates = useMemo(buildGroundPlates, []);
  return (
    <group userData={{ pfEdges: true }}>
      <mesh geometry={skirting} material={skirtMat} userData={{ pfNoCast: true }} />
      <mesh geometry={plates} material={plateMat} userData={{ pfNoCast: true }} />
    </group>
  );
});

/* --------------------------------------------------------------- component -- */

export const UpperFinish = memo(function UpperFinish({ anim }: { anim: Anim }) {
  useTones(anim, TONES);
  const skirting = useMemo(buildSkirting, []);
  const sills = useMemo(buildSills, []);
  const rads = useMemo(buildRadiators, []);
  const plates = useMemo(buildPlates, []);
  const curtains = useMemo(buildCurtains, []);
  return (
    <group userData={{ pfEdges: true }}>
      <mesh geometry={skirting} material={skirtMat} userData={{ pfNoCast: true }} />
      <mesh geometry={sills} material={sillMat} />
      <mesh geometry={rads.body} material={radMat} />
      <mesh geometry={rads.chrome} material={chromeMat} userData={{ pfNoCast: true }} />
      <mesh geometry={plates} material={plateMat} userData={{ pfNoCast: true }} />
      <mesh geometry={curtains.cloth} material={curtainMat} userData={{ pfNoTwin: true }} />
      <mesh geometry={curtains.rail} material={railMat} userData={{ pfNoCast: true }} />
    </group>
  );
});
