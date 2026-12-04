import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { BALCONY, ROOM, STAIR2, UP, UPPER, UPPER_CEIL, UPPER_TOP, WELL } from "./stage";
import { beamMat, ceilingMat, frameMat, glassMat, steel, trimMat, useSurfaces, worldBox } from "./Room";
import { useMaterials as useDeckMaterials } from "./Loft";
import { tagCut, type CutSide } from "./reveal";
import { box, cylinderBetween, merge, openingParts, quad, v3, wallRun, type Hole } from "./geo";
import { useTones } from "./tone";
import type { Anim } from "./anim";

/*
 * The upper storey.
 *
 * A second volume stacked on the study: the same footprint, a floor that is
 * the study's ceiling slab, a flat roof with a deep overhang to the south, and
 * a balcony that carries the floor out over the terrace. Three bedrooms-worth
 * of rooms run along the north wall behind one partition; the rest is one long
 * open hall with a stairwell down its east side, where a second flight of
 * floating treads climbs from the loft deck.
 *
 * Its outer walls share the study's cutaway: each is tagged with the side it
 * faces, so orbiting the house peels whichever one is in the way. The
 * partitions only ghost, the roof dissolves from above.
 */

const T = 0.2;
const P = 0.1;
const X0 = -ROOM.halfW;
const X1 = ROOM.halfW;
const Z0 = ROOM.back;
const Z1 = ROOM.front;
const Y = UPPER.y;
const CEIL = UPPER_CEIL;
const SLAB_BOT = ROOM.height + 0.005;
const SLAB_TOP = Y - 0.01;

/** Openings in the outer walls. Heights are above the floor. */
export const NORTH: Hole[] = [
  { c: -2.55, w: 1.9, sill: 0.85, head: 2.15 },
  { c: 0.5, w: 0.7, sill: 1.3, head: 2.0 },
  { c: 3.05, w: 1.7, sill: 0.85, head: 2.15 },
];
export const WEST: Hole[] = [
  { c: -1.95, w: 1.7, sill: 0.85, head: 2.15 },
  { c: 4.2, w: 3.0, sill: 0.9, head: 2.2 },
];
export const EAST: Hole[] = [
  { c: -1.95, w: 1.7, sill: 0.85, head: 2.15 },
  { c: (UP.roofDoor.z0 + UP.roofDoor.z1) / 2, w: UP.roofDoor.z1 - UP.roofDoor.z0, sill: 0, head: 2.2 },
  { c: 4.0, w: 3.2, sill: 1.0, head: 2.2 },
];
export const GLAZE = { x0: -3.7, w: 7.4, cols: 6, door: 4, sill: 0.1, head: 2.25 };

/** x range of the balcony door, the same bay as the ground floor's. */
export const BALCONY_DOOR = { x0: GLAZE.x0 + (GLAZE.w / GLAZE.cols) * GLAZE.door, x1: GLAZE.x0 + (GLAZE.w / GLAZE.cols) * (GLAZE.door + 1) };

const tag = <G extends THREE.BufferGeometry>(parts: G[], side: CutSide) => parts.map((g) => tagCut(g, side));

/** Rise and going of the second flight. */
const RISE = (STAIR2.y1 - STAIR2.y0) / STAIR2.steps;
const GOING = (STAIR2.z1 - STAIR2.z0) / (STAIR2.steps - 1);
/** Height of the line through the nosings at z. */
export const stair2At = (z: number) => STAIR2.y0 + ((STAIR2.z1 - z) / GOING) * RISE;

/* --------------------------------------------------------------- materials -- */

const roofMat = new THREE.MeshStandardMaterial({ color: "#1b1e26", roughness: 0.9, envMapIntensity: 0.3 });
const fasciaMat = new THREE.MeshStandardMaterial({ color: "#2a2d38", roughness: 0.6, envMapIntensity: 0.4 });
const leafMat = new THREE.MeshStandardMaterial({ color: "#252936", roughness: 0.5, envMapIntensity: 0.4 });
export const slabMat = new THREE.MeshStandardMaterial({ color: "#4b4f5c", roughness: 0.92 });

/* ------------------------------------------------------------------- shell -- */

function buildShell() {
  const walls: THREE.BufferGeometry[] = [];
  const frames: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];

  const zRun = (zc: number, holes: Hole[], side: CutSide) => {
    const parts = wallRun(X0 - T, X1 + T, holes, Y, CEIL, (u0, u1, ya, yb) => worldBox(u1 - u0, yb - ya, T, (u0 + u1) / 2, (ya + yb) / 2, zc));
    walls.push(...tag(parts, side));
    for (const h of holes) {
      const o = openingParts("x", zc, Y, h);
      frames.push(...tag(o.frame, side));
      glass.push(tagCut(o.glass, side));
    }
  };
  const xRun = (xc: number, holes: Hole[], side: CutSide) => {
    const parts = wallRun(Z0 - T, Z1 + T, holes, Y, CEIL, (u0, u1, ya, yb) => worldBox(T, yb - ya, u1 - u0, xc, (ya + yb) / 2, (u0 + u1) / 2));
    walls.push(...tag(parts, side));
    for (const h of holes) {
      const o = openingParts("z", xc, Y, h);
      frames.push(...tag(o.frame, side));
      glass.push(tagCut(o.glass, side));
    }
  };
  zRun(Z0 - T / 2, NORTH, "back");
  xRun(X0 - T / 2, WEST, "left");
  xRun(X1 + T / 2, EAST, "uright");

  // The south wall: two piers, a head and a low plinth round a long glazed
  // run, framed like the ground floor's and with a door at the same bay.
  const zc = Z1 + T / 2;
  const south: Hole = { c: GLAZE.x0 + GLAZE.w / 2, w: GLAZE.w, sill: GLAZE.sill, head: GLAZE.head };
  walls.push(...tag(wallRun(X0 - T, X1 + T, [south], Y, CEIL, (u0, u1, ya, yb) => worldBox(u1 - u0, yb - ya, T, (u0 + u1) / 2, (ya + yb) / 2, zc)), "front"));
  const dx = GLAZE.w / GLAZE.cols;
  const top = Y + GLAZE.head;
  const bottom = Y + GLAZE.sill;
  for (let k = 0; k <= GLAZE.cols; k++) {
    const jamb = k === GLAZE.door || k === GLAZE.door + 1;
    const y0 = jamb ? Y : bottom;
    frames.push(tagCut(box(0.05, top - y0, 0.09, GLAZE.x0 + k * dx, (top + y0) / 2, zc), "front"));
  }
  const bar = (y: number, xa: number, xb: number) => frames.push(tagCut(box(xb - xa, 0.05, 0.09, (xa + xb) / 2, y, zc), "front"));
  const dl = GLAZE.x0 + dx * GLAZE.door;
  const dr = dl + dx;
  for (const y of [Y + 1.15, bottom + 0.03]) {
    bar(y, GLAZE.x0, dl);
    bar(y, dr, GLAZE.x0 + GLAZE.w);
  }
  bar(Y + 2.2, GLAZE.x0, GLAZE.x0 + GLAZE.w);
  bar(top - 0.03, GLAZE.x0, GLAZE.x0 + GLAZE.w);
  glass.push(
    tagCut(new THREE.PlaneGeometry(GLAZE.w, top - bottom).translate(0, (top + bottom) / 2, zc), "front"),
    tagCut(new THREE.PlaneGeometry(dx, top - Y - 0.05).translate((dl + dr) / 2, (top + Y) / 2, zc), "front"),
  );

  return { walls: merge(walls), frames: merge(frames), glass: merge(glass) };
}

/** The partitions, their door frames and the doors themselves, all of the "inner" kind. */
function buildPartitions() {
  const walls: THREE.BufferGeometry[] = [];
  const trims: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const holes: Hole[] = UP.doors.map(([a, b]) => ({ c: (a + b) / 2, w: b - a, sill: 0, head: UP.doorHeight }));
  walls.push(...wallRun(X0, X1, holes, Y, CEIL, (u0, u1, ya, yb) => worldBox(u1 - u0, yb - ya, P, (u0 + u1) / 2, (ya + yb) / 2, UP.row)));
  for (const x of UP.splits) walls.push(worldBox(P, CEIL - Y, UP.row - Z0, x, (Y + CEIL) / 2, (Z0 + UP.row) / 2));
  for (const h of holes) {
    const a = h.c - h.w / 2;
    const b = h.c + h.w / 2;
    const th = UP.doorHeight;
    trims.push(
      box(0.05, th, P + 0.08, a - 0.025, Y + th / 2, UP.row),
      box(0.05, th, P + 0.08, b + 0.025, Y + th / 2, UP.row),
      box(h.w + 0.1, 0.05, P + 0.08, h.c, Y + th + 0.025, UP.row),
    );
    // The leaf stands open, hinged at the east jamb, turned back into the room.
    const leaf = box(h.w - 0.04, th - 0.04, 0.04, -(h.w - 0.04) / 2, th / 2, 0);
    leaf.rotateY(-1.25);
    leaf.translate(b - 0.02, Y, UP.row - 0.02);
    leaves.push(leaf);
  }
  return {
    walls: merge(tag(walls, "inner")),
    trims: merge(tag(trims, "inner")),
    leaves: merge(tag(leaves, "inner")),
  };
}

/** Slab, floor finish, ceiling, beams, roof and balcony: the horizontal parts. */
function buildLevels() {
  const t = SLAB_TOP - SLAB_BOT;
  const yc = (SLAB_TOP + SLAB_BOT) / 2;
  const xa = X0 - T;
  const xb = X1 + T;
  const za = Z0 - T;
  const zb = Z1 + T;
  // The slab: the whole footprint, less the stairwell, plus the balcony.
  const slab = merge([
    worldBox(WELL.x0 - xa, t, zb - za, (xa + WELL.x0) / 2, yc, (za + zb) / 2),
    worldBox(xb - WELL.x0, t, WELL.z0 - za, (WELL.x0 + xb) / 2, yc, (za + WELL.z0) / 2),
    worldBox(xb - WELL.x0, t, zb - WELL.z1, (WELL.x0 + xb) / 2, yc, (WELL.z1 + zb) / 2),
    worldBox(xb - xa, t, BALCONY.z1 - zb, 0, yc, (zb + BALCONY.z1) / 2),
  ]);

  // Floor boards over the interior, matched to the study's pattern.
  const floorPiece = (x0: number, x1: number, z0: number, z1: number) => {
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, Y, (z0 + z1) / 2);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) - X0) / (X1 - X0), (Z1 - pos.getZ(i)) / (Z1 - Z0));
    return g;
  };
  const floor = merge([
    floorPiece(X0, WELL.x0, Z0, Z1),
    floorPiece(WELL.x0, X1, Z0, WELL.z0),
    floorPiece(WELL.x0, X1, WELL.z1, Z1),
  ]);

  const ceiling = tagCut(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0).rotateX(Math.PI / 2).translate(0, CEIL, (Z0 + Z1) / 2), "roof");
  const beams: THREE.BufferGeometry[] = [];
  for (const z of [-2.6, -0.9, 0.8, 2.5, 4.2, 5.9]) {
    beams.push(tagCut(box(X1 - X0, 0.22, 0.14, 0, CEIL - 0.11, z), "roof"), tagCut(box(X1 - X0, 0.03, 0.3, 0, CEIL - 0.235, z), "roof"));
  }

  // The roof: a slab that overhangs on every side and well past the balcony,
  // with a membrane on top.
  const rx0 = X0 - 0.75;
  const rx1 = X1 + 0.75;
  const rz0 = Z0 - 0.75;
  const rz1 = BALCONY.z1 + 0.5;
  const fascia = tagCut(box(rx1 - rx0, UPPER.roof, rz1 - rz0, (rx0 + rx1) / 2, CEIL + UPPER.roof / 2, (rz0 + rz1) / 2), "roof");
  const membrane = tagCut(
    new THREE.PlaneGeometry(rx1 - rx0 - 0.2, rz1 - rz0 - 0.2).rotateX(-Math.PI / 2).translate((rx0 + rx1) / 2, UPPER_TOP + 0.004, (rz0 + rz1) / 2),
    "roof",
  );

  // The balcony deck, and its glass rail on three sides.
  const bz1 = BALCONY.z1;
  const deck = worldBox(xb - xa, 0.02, bz1 - zb, 0, Y - 0.005, (zb + bz1) / 2, 0.5);
  const posts: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  const tops: THREE.BufferGeometry[] = [];
  const runs: Array<[THREE.Vector3, THREE.Vector3]> = [
    [v3(xa + 0.05, 0, bz1 - 0.06), v3(xb - 0.05, 0, bz1 - 0.06)],
    [v3(xa + 0.05, 0, zb + 0.02), v3(xa + 0.05, 0, bz1 - 0.06)],
    [v3(xb - 0.05, 0, zb + 0.02), v3(xb - 0.05, 0, bz1 - 0.06)],
  ];
  for (const [a, b] of runs) {
    const n = Math.max(1, Math.round(a.distanceTo(b) / 1.5));
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      posts.push(box(0.05, 1.0, 0.05, p.x, Y + 0.5, p.z));
      if (i < n) {
        const q = a.clone().lerp(b, (i + 1) / n);
        const gap = 0.035 / a.distanceTo(b) * n;
        const pa = p.clone().lerp(q, gap);
        const pb = q.clone().lerp(p, gap);
        panes.push(quad(v3(pa.x, Y + 0.07, pa.z), v3(pb.x, Y + 0.07, pb.z), v3(pb.x, Y + 0.94, pb.z), v3(pa.x, Y + 0.94, pa.z)));
      }
    }
    tops.push(cylinderBetween(a.clone().setY(Y + 1.0), b.clone().setY(Y + 1.0), 0.024));
  }

  return {
    slab,
    floor,
    ceiling,
    beams: merge(beams),
    fascia,
    membrane,
    deck,
    posts: merge(posts),
    panes: merge(panes),
    tops: merge(tops),
  };
}

/** The second flight, its rails and the guard round the stairwell. */
function buildStair() {
  const sx = (STAIR2.x0 + STAIR2.x1) / 2;
  const sw = STAIR2.x1 - STAIR2.x0;
  const treads: THREE.BufferGeometry[] = [];
  const leds: THREE.BufferGeometry[] = [];
  const risers: THREE.BufferGeometry[] = [];
  for (let k = 1; k <= STAIR2.steps - 1; k++) {
    const top = STAIR2.y0 + k * RISE;
    const zc = STAIR2.z1 - (k - 0.5) * GOING;
    treads.push(worldBox(sw, 0.05, GOING + 0.03, sx, top - 0.025, zc, 0.467));
    leds.push(box(sw - 0.12, 0.012, 0.012, sx, top - 0.065, zc - GOING / 2 + 0.03));
    risers.push(box(sw - 0.02, RISE - 0.05, 0.02, sx, top - 0.05 - (RISE - 0.05) / 2, zc + GOING / 2 - 0.035));
  }
  // The wall bar the treads hang from, and the steel at the open edge.
  const lastNose = STAIR2.y0 + (STAIR2.steps - 1) * RISE;
  const slope = Math.hypot(STAIR2.z1 - STAIR2.z0, lastNose - STAIR2.y0);
  const ang = Math.atan2(RISE, GOING);
  const spine = (x: number, w: number, h: number) =>
    box(w, h, slope + 0.1, 0, 0, 0).rotateX(ang).translate(x, (STAIR2.y0 + lastNose) / 2 - h / 2 - 0.02, (STAIR2.z0 + STAIR2.z1) / 2);
  const stringers = [spine(STAIR2.x0 + 0.02, 0.04, 0.16), spine(STAIR2.x1 - 0.03, 0.04, 0.12)];

  const px = STAIR2.x0 - 0.03;
  const steelParts: THREE.BufferGeometry[] = [...stringers];
  const glass: THREE.BufferGeometry[] = [];
  for (let k = 0; k <= STAIR2.steps - 1; k += 2) {
    const z = STAIR2.z1 - k * GOING;
    steelParts.push(box(0.045, 0.98, 0.045, px, stair2At(z) + 0.49, z));
  }
  glass.push(
    quad(v3(px, stair2At(STAIR2.z1) + 0.1, STAIR2.z1), v3(px, stair2At(STAIR2.z0) + 0.1, STAIR2.z0), v3(px, stair2At(STAIR2.z0) + 0.9, STAIR2.z0), v3(px, stair2At(STAIR2.z1) + 0.9, STAIR2.z1)),
  );
  const rails = [
    cylinderBetween(v3(px, stair2At(STAIR2.z1) + 0.95, STAIR2.z1), v3(px, stair2At(STAIR2.z0) + 0.95, STAIR2.z0), 0.026, 12),
    cylinderBetween(v3(X1 - 0.05, stair2At(STAIR2.z1) + 0.9, STAIR2.z1), v3(X1 - 0.05, stair2At(STAIR2.z0) + 0.9, STAIR2.z0), 0.02, 10),
  ];
  for (const z of [STAIR2.z1 - 0.2, (STAIR2.z0 + STAIR2.z1) / 2, STAIR2.z0 + 0.2]) {
    steelParts.push(box(0.1, 0.03, 0.03, X1 - 0.1, stair2At(z) + 0.9, z));
  }

  // The guard round the stairwell: along its west edge and across its south end.
  const wx = WELL.x0 + 0.02;
  const wz = WELL.z1 - 0.02;
  const railTop = Y + 1.0;
  const post = (x: number, z: number) => steelParts.push(box(0.05, 1.0, 0.05, x, Y + 0.5, z));
  const zs = [WELL.z0, WELL.z0 + (wz - WELL.z0) / 3, WELL.z0 + ((wz - WELL.z0) * 2) / 3, wz];
  zs.forEach((z) => post(wx, z));
  for (let i = 0; i < zs.length - 1; i++) {
    const a = zs[i] + 0.03;
    const b = zs[i + 1] - 0.03;
    glass.push(quad(v3(wx, Y + 0.07, a), v3(wx, Y + 0.07, b), v3(wx, railTop - 0.06, b), v3(wx, railTop - 0.06, a)));
  }
  rails.push(cylinderBetween(v3(wx, railTop, WELL.z0), v3(wx, railTop, wz), 0.026, 12));
  post(X1 - 0.04, wz);
  glass.push(quad(v3(wx + 0.03, Y + 0.07, wz), v3(X1 - 0.07, Y + 0.07, wz), v3(X1 - 0.07, railTop - 0.06, wz), v3(wx + 0.03, railTop - 0.06, wz)));
  rails.push(cylinderBetween(v3(wx, railTop, wz), v3(X1 - 0.04, railTop, wz), 0.026, 12));

  return {
    treads: merge(treads),
    risers: merge(risers),
    leds: merge(leds),
    steel: merge(steelParts),
    glass: merge(glass),
    rails: merge(rails),
  };
}

/* --------------------------------------------------------------- component -- */

export const Upper = memo(function Upper({ anim }: { anim: Anim }) {
  const { floor, plaster, paint } = useSurfaces();
  const deck = useDeckMaterials();
  const shell = useMemo(buildShell, []);
  const parts = useMemo(buildPartitions, []);
  const lv = useMemo(buildLevels, []);
  const stair = useMemo(buildStair, []);
  const nightWalls = useRef<THREE.Mesh>(null);
  const dayWalls = useRef<THREE.Mesh>(null);
  const nightInner = useRef<THREE.Mesh>(null);
  const dayInner = useRef<THREE.Mesh>(null);
  const tones = useMemo(
    () =>
      [
        [roofMat, "#1b1e26", "#8e939d"],
        [fasciaMat, "#2a2d38", "#f3f1ec"],
        [leafMat, "#252936", "#f1eee8"],
        [slabMat, "#4b4f5c", "#e4e2dd"],
      ] as Array<[THREE.MeshStandardMaterial, string, string]>,
    [],
  );
  useTones(anim, tones);
  const hall = useRef<THREE.PointLight>(null);
  const rooms = useRef<THREE.PointLight>(null);
  useFrame(() => {
    const day = anim.day;
    const walls = day < 0.5;
    if (nightWalls.current) nightWalls.current.visible = walls;
    if (dayWalls.current) dayWalls.current.visible = !walls;
    if (nightInner.current) nightInner.current.visible = walls;
    if (dayInner.current) dayInner.current.visible = !walls;
    if (hall.current) hall.current.intensity = anim.hang * (1.4 + (1 - day) * 6.5);
    if (rooms.current) rooms.current.intensity = anim.hang * (0.5 + (1 - day) * 4.5);
  });
  return (
    <group userData={{ pfEdges: true }}>
      <mesh ref={nightWalls} geometry={shell.walls} material={plaster} />
      <mesh ref={dayWalls} geometry={shell.walls} material={paint} userData={{ pfNoTwin: true }} />
      <mesh geometry={shell.frames} material={frameMat} />
      <mesh geometry={shell.glass} material={glassMat} userData={{ pfNoCast: true, pfNoTwin: true }} />

      <mesh ref={nightInner} geometry={parts.walls} material={plaster} />
      <mesh ref={dayInner} geometry={parts.walls} material={paint} userData={{ pfNoTwin: true }} />
      <mesh geometry={parts.trims} material={trimMat} />
      <mesh geometry={parts.leaves} material={leafMat} />

      <mesh geometry={lv.slab} material={slabMat} />
      <mesh geometry={lv.floor} material={floor} />
      <mesh geometry={lv.ceiling} material={ceilingMat} userData={{ pfNoCast: true }} />
      <mesh geometry={lv.beams} material={beamMat} />
      <mesh geometry={lv.fascia} material={fasciaMat} />
      <mesh geometry={lv.membrane} material={roofMat} userData={{ pfNoTwin: true }} />
      <mesh geometry={lv.deck} material={deck.terrace} />
      <mesh geometry={lv.posts} material={frameMat} />
      <mesh geometry={lv.tops} material={frameMat} />
      <mesh geometry={lv.panes} material={glassMat} userData={{ pfNoCast: true, pfNoTwin: true }} />

      <mesh geometry={stair.treads} material={deck.wood} />
      <mesh geometry={stair.risers} material={steel} />
      <mesh geometry={stair.steel} material={steel} />
      <mesh geometry={stair.rails} material={frameMat} />
      <mesh geometry={stair.glass} material={glassMat} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={stair.leds} material={deck.led} userData={{ pfNoCast: true, pfNoTwin: true }} />

      <pointLight ref={hall} position={[-0.6, CEIL - 0.5, 3.4]} color="#ffbf85" intensity={0} distance={12} decay={2} />
      <pointLight ref={rooms} position={[0.4, CEIL - 0.7, -1.9]} color="#ffc995" intensity={0} distance={7.5} decay={2} />
    </group>
  );
});
