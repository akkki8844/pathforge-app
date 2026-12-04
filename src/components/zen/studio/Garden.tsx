import { memo, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PLOT, POND, TERRACE, type Vec3 } from "./stage";
import { worldBox } from "./Room";
import { box, cylinderBetween, merge, v3 } from "./geo";
import { makeCanvasTexture, rand } from "./canvases";
import { patchWind } from "./wind";
import { FURN } from "./UpperRooms";
import { Glow } from "./Glow";
import { Bag, bike, type MatKey } from "./furn";
import { quad } from "./geo";
import type { Anim } from "./anim";

/*
 * The grounds.
 *
 * A walled front garden with a gate and a flagged path between two beds, a
 * lawn each side, a hedged boundary, and behind the house a pond with reeds,
 * stones, lily pads and a bench, seen from the study's window and the
 * commons' windows. Almost everything is instanced: hedges, shrubs, flowers,
 * grasses, reeds, rocks are each one draw.
 *
 * Plants sway in the same wind as the trees (wind.ts). Nothing here casts a
 * shadow; the sun's map is spent on the house.
 */

const PATH_X = (PLOT.gate.x0 + PLOT.gate.x1) / 2;
/** The greenhouse on the east lawn. */
const GREENHOUSE = { x: 21.0, z: 3.0, w: 4.0, d: 2.6 };
/** Greenhouse glass: a little more there than the house's, and a little green. */
const greenGlass = new THREE.MeshStandardMaterial({ color: "#bfe3d4", roughness: 0.05, transparent: true, opacity: 0.2, envMapIntensity: 1.2, depthWrite: false, side: THREE.DoubleSide });

/* ------------------------------------------------------------------ textures */

/** Dressed stone in courses: warm greys with mortar lines. One metre to the repeat. */
function useStone() {
  return useMemo(() => {
    const t = makeCanvasTexture(512, 512);
    const ctx = t.ctx;
    const r = rand(17);
    ctx.fillStyle = "#6f6a60";
    ctx.fillRect(0, 0, 512, 512);
    const courses = 5;
    const ch = 512 / courses;
    for (let c = 0; c < courses; c++) {
      let x = -r() * 120;
      while (x < 512) {
        const w = 90 + r() * 110;
        const tone = 0.82 + r() * 0.3;
        ctx.fillStyle = `rgb(${Math.round(176 * tone)},${Math.round(168 * tone)},${Math.round(154 * tone)})`;
        ctx.fillRect(x + 3, c * ch + 3, w - 6, ch - 6);
        for (let k = 0; k < 24; k++) {
          ctx.fillStyle = `rgba(${r() < 0.5 ? "60,56,48" : "230,224,210"},${0.04 + r() * 0.08})`;
          ctx.fillRect(x + 4 + r() * (w - 10), c * ch + 4 + r() * (ch - 10), 2 + r() * 14, 1 + r() * 3);
        }
        x += w;
      }
    }
    t.tex.wrapS = t.tex.wrapT = THREE.RepeatWrapping;
    t.tex.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: t.tex, color: "#d2cabb", roughness: 0.95, envMapIntensity: 0.3 });
  }, []);
}

/* ------------------------------------------------------------------ instances */

/** A lumpy sphere: foliage, shrubs, boulders. Unit radius, displaced by hashed noise. */
function lump(detail: number, amp: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.attributes.position;
  const r = rand(seed);
  const table = Array.from({ length: 64 }, () => r() * 2 - 1);
  const h = (x: number, y: number, z: number) => {
    const i = Math.abs(Math.floor(x * 5.1 + y * 11.3 + z * 7.7)) % 64;
    const j = Math.abs(Math.floor(x * 9.7 - y * 3.1 + z * 13.9)) % 64;
    return (table[i] + table[j]) * 0.5;
  };
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = v.clone().normalize();
    v.copy(n).multiplyScalar(1 + amp * h(n.x, n.y, n.z));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  // Welded and smooth: the lumps come from the displacement, the leaves from the texture.
  g.deleteAttribute("normal");
  const smooth = mergeVertices(g, 1e-3);
  smooth.computeVertexNormals();
  return smooth;
}

/** A fan of narrow blades from one root, for grasses and tufts. Unit height. */
function tuft(blades: number, width: number) {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + i * 0.7;
    const lean = 0.18 + (i % 3) * 0.08;
    const h = 0.7 + ((i * 37) % 10) / 33;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const px = -dz * width;
    const pz = dx * width;
    pos.push(-px, 0, -pz, px, 0, pz, dx * lean * h, h, dz * lean * h);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uv.push(0, 0, 1, 0, 0.5, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** Painted leaves in five greens, for hedges and shrubs. */
function useLeaves() {
  return useMemo(() => {
    const t = makeCanvasTexture(512, 512);
    const ctx = t.ctx;
    const r = rand(23);
    ctx.fillStyle = "#355c2a";
    ctx.fillRect(0, 0, 512, 512);
    const greens = ["#2a4d24", "#3c6a30", "#4f7f3a", "#689a48", "#82b45a"];
    for (let i = 0; i < 4200; i++) {
      const x = r() * 512;
      const y = r() * 512;
      const s = 4 + r() * 8;
      ctx.fillStyle = greens[Math.floor(r() * 5) % 5];
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(x, y, s, s * (0.5 + r() * 0.3), r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      // wrap, so the sheet tiles
      if (x < 12 || x > 500) {
        ctx.beginPath();
        ctx.ellipse(x < 12 ? x + 512 : x - 512, y, s, s * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    t.tex.wrapS = t.tex.wrapT = THREE.RepeatWrapping;
    t.tex.repeat.set(2, 2);
    t.tex.needsUpdate = true;
    return t.tex;
  }, []);
}

type Inst = { p: Vec3; s: [number, number, number]; c: THREE.ColorRepresentation; ry?: number };

function Instanced({
  geometry,
  material,
  items,
  castShadow = false,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: Inst[];
  castShadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    items.forEach((it, i) => {
      o.position.set(...it.p);
      o.rotation.set(0, it.ry ?? 0, 0);
      o.scale.set(...it.s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, c.set(it.c));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={castShadow} frustumCulled={false} userData={{ pfNoCast: !castShadow }} />
  );
}

// Tints for the painted leaf texture, which carries the greens: near white, a little off.
const GREENS = ["#d6ecc0", "#e8f6cf", "#c4e0ab", "#dcefb9", "#f1fcd9", "#cfe8b4"];
const pick = <T,>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length) % a.length];
const FLOWERS = ["#f7f3ea", "#c9b6f2", "#4465d8", "#f5d05a", "#ef8fa6", "#ffffff"] as const;

/** An ellipse as points, for placing things round the pond. */
function ring(cx: number, cz: number, rx: number, rz: number, rot: number, n: number, jitter: (i: number) => number) {
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + jitter(i);
    const x = Math.cos(a) * rx * k;
    const z = Math.sin(a) * rz * k;
    out.push([cx + x * Math.cos(rot) - z * Math.sin(rot), cz + x * Math.sin(rot) + z * Math.cos(rot), a]);
  }
  return out;
}

function buildScatter() {
  const r = rand(91);
  const hedge: Inst[] = [];
  const shrubs: Inst[] = [];
  const flowers: Inst[] = [];
  const grasses: Inst[] = [];
  const reeds: Inst[] = [];
  const rocks: Inst[] = [];
  const pads: Inst[] = [];

  // The hedge on the west, east and north boundaries: overlapping clumps.
  const clump = (x: number, z: number) => {
    const s = 0.62 + r() * 0.3;
    hedge.push({ p: [x + (r() - 0.5) * 0.2, 0.62 + r() * 0.12, z + (r() - 0.5) * 0.2], s: [s, 0.7 + r() * 0.15, s], c: pick(r, GREENS), ry: r() * 6 });
  };
  for (let z = PLOT.z0; z <= PLOT.z1; z += 0.8) {
    clump(PLOT.x0, z);
    clump(PLOT.x1, z);
  }
  for (let x = PLOT.x0; x <= PLOT.x1; x += 0.8) clump(x, PLOT.z0);

  // A bed: shrubs at the back, flowers through, grasses at the edge.
  const bed = (x0: number, x1: number, z0: number, z1: number, shrubN: number, flowerN: number, grassN: number) => {
    for (let i = 0; i < shrubN; i++) {
      const s = 0.3 + r() * 0.28;
      shrubs.push({ p: [x0 + 0.3 + r() * (x1 - x0 - 0.6), s * 0.75, z0 + 0.3 + r() * (z1 - z0 - 0.6)], s: [s, s * 0.8, s], c: pick(r, GREENS), ry: r() * 6 });
    }
    for (let i = 0; i < flowerN; i++) {
      const s = 0.035 + r() * 0.035;
      flowers.push({ p: [x0 + 0.15 + r() * (x1 - x0 - 0.3), 0.28 + r() * 0.34, z0 + 0.15 + r() * (z1 - z0 - 0.3)], s: [s, s, s], c: pick(r, FLOWERS) });
    }
    for (let i = 0; i < grassN; i++) {
      const h = 0.4 + r() * 0.6;
      grasses.push({ p: [x0 + 0.1 + r() * (x1 - x0 - 0.2), 0, z0 + 0.1 + r() * (z1 - z0 - 0.2)], s: [1, h, 1], c: pick(r, ["#c9c08a", "#aab36c", "#92a45a", "#d4c994"]), ry: r() * 6 });
    }
  };
  bed(-4.4, -0.1, 12.0, 22.2, 14, 150, 110);
  bed(3.6, 7.9, 12.0, 22.2, 14, 150, 110);
  bed(-4.6, 14.6, -5.9, -4.35, 14, 200, 220);

  // The pond: stones on the bank, reeds in the shallows, lily pads on the water.
  for (const [x, z] of ring(POND.x, POND.z, POND.rx + 0.15, POND.rz + 0.12, POND.rot, 30, () => (r() - 0.5) * 0.12)) {
    const s = 0.2 + r() * 0.32;
    rocks.push({ p: [x, s * 0.35, z], s: [s * 1.2, s * 0.7, s], c: pick(r, ["#8c8a84", "#77756f", "#9a978f", "#6f6d68"]), ry: r() * 6 });
  }
  for (const [x, z] of ring(POND.x, POND.z, POND.rx + 0.05, POND.rz + 0.04, POND.rot, 70, () => (r() - 0.5) * 0.25)) {
    if (r() < 0.32) continue;
    reeds.push({ p: [x, 0, z], s: [1, 0.7 + r() * 0.9, 1], c: pick(r, ["#6b7a3a", "#7c8b44", "#8a8c4a"]), ry: r() * 6 });
  }
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 0.72;
    const x = Math.cos(a) * POND.rx * d;
    const z = Math.sin(a) * POND.rz * d;
    pads.push({ p: [POND.x + x * Math.cos(POND.rot) - z * Math.sin(POND.rot), 0.03, POND.z + x * Math.sin(POND.rot) + z * Math.cos(POND.rot)], s: [0.7 + r() * 0.8, 1, 0.7 + r() * 0.8], c: "#c9eaa6", ry: r() * 6 });
  }
  return { hedge, shrubs, flowers, grasses, reeds, rocks, pads };
}

/** Lawn blades near the house: a few thousand single triangles that sway. */
function buildBlades() {
  const r = rand(7);
  const out: Inst[] = [];
  const spots: Array<[number, number, number, number, number]> = [
    // x0, x1, z0, z1, count
    [-13, -5.4, -13, 24, 1500],
    [15.4, 25.5, -13, 24, 1400],
    [-5.4, 15.4, 10.2, 24.5, 2400],
    [-5.4, 15.4, -13, -6.3, 1500],
  ];
  for (const [x0, x1, z0, z1, n] of spots) {
    for (let i = 0; i < n; i++) {
      const x = x0 + r() * (x1 - x0);
      const z = z0 + r() * (z1 - z0);
      // Keep the path, the beds and the pond clear.
      if (Math.abs(x - PATH_X) < 1.1 && z > TERRACE.z1) continue;
      if (x > 18.6 && x < 23.4 && z > 1.3 && z < 4.7) continue;
      if (z > 11.5 && z < 22.8 && ((x > -4.9 && x < 0.3) || (x > 3.3 && x < 8.3))) continue;
      const dx = x - POND.x;
      const dz = z - POND.z;
      if ((dx * dx) / ((POND.rx + 0.6) ** 2) + (dz * dz) / ((POND.rz + 0.6) ** 2) < 1) continue;
      out.push({ p: [x, 0, z], s: [1, 0.7 + r() * 0.9, 1], c: pick(r, ["#5c8636", "#6a9640", "#4e7a30", "#76a048"]), ry: r() * 6.28 });
    }
  }
  return out;
}

/* ----------------------------------------------------------------- structures */

function buildStructures() {
  const wall: THREE.BufferGeometry[] = [];
  const caps: THREE.BufferGeometry[] = [];
  const bag = new Bag();
  const { gate } = PLOT;
  const wz = PLOT.z1;
  const wt = 0.36;
  const wh = 1.0;
  const run = (x0: number, x1: number) => {
    wall.push(worldBox(x1 - x0, wh, wt, (x0 + x1) / 2, wh / 2, wz, 1));
    caps.push(box(x1 - x0, 0.06, wt + 0.1, (x0 + x1) / 2, wh + 0.03, wz));
  };
  run(PLOT.x0 - 0.3, gate.x0 - 0.3);
  run(gate.x1 + 0.3, PLOT.x1 + 0.3);
  // The pillars at the gate, with their caps.
  for (const px of [gate.x0 - 0.1, gate.x1 + 0.1]) {
    wall.push(worldBox(0.55, 1.5, 0.55, px, 0.75, wz, 1));
    caps.push(box(0.66, 0.08, 0.66, px, 1.54, wz), box(0.4, 0.06, 0.4, px, 1.61, wz));
  }
  // The gate: two slatted leaves, swung a little open into the garden.
  const leaf = (hx: number, dir: number) => {
    const g: THREE.BufferGeometry[] = [];
    const w = (gate.x1 - gate.x0) / 2 - 0.1;
    g.push(box(w, 0.07, 0.05, dir * w / 2, 0.3, 0), box(w, 0.07, 0.05, dir * w / 2, 0.95, 0), box(0.06, 0.78, 0.05, dir * 0.03, 0.62, 0), box(0.06, 0.78, 0.05, dir * (w - 0.03), 0.62, 0));
    for (let i = 1; i < 7; i++) g.push(box(0.05, 0.72, 0.04, dir * ((w * i) / 7), 0.62, 0.0));
    const m = merge(g);
    m.rotateY(dir * -0.55);
    m.translate(hx, 0, wz - 0.1);
    return m;
  };
  bag.add("walnut", leaf(gate.x0 + 0.2, 1));
  bag.add("walnut", leaf(gate.x1 - 0.2, -1));

  // A bench by the pond, facing the water; a post-box by the gate.
  const bx = POND.x - POND.rx - 0.9;
  const bz = POND.z;
  bag.add("walnut", merge([box(0.5, 0.05, 1.6, 0, 0.46, 0), box(0.05, 0.5, 1.6, -0.27, 0.72, 0).rotateZ(0.12), box(0.06, 0.46, 0.06, 0.18, 0.23, 0.7), box(0.06, 0.46, 0.06, 0.18, 0.23, -0.7), box(0.06, 0.46, 0.06, -0.18, 0.23, 0.7), box(0.06, 0.46, 0.06, -0.18, 0.23, -0.7)]).translate(bx, 0, bz));

  // The post box: a post, a body, a flag.
  const mx = gate.x1 + 0.95;
  bag.add("steel", box(0.07, 1.15, 0.07, mx, 0.575, wz - 0.7));
  bag.add("blue", box(0.4, 0.26, 0.24, mx, 1.28, wz - 0.7));
  bag.add("blue", cylinderBetween(v3(mx - 0.2, 1.4, wz - 0.7), v3(mx + 0.2, 1.4, wz - 0.7), 0.12, 14));
  bag.add("white", box(0.02, 0.18, 0.1, mx + 0.22, 1.36, wz - 0.7));

  // Path lights: low stone bollards either side of the path.
  const boll: THREE.BufferGeometry[] = [];
  const cap: THREE.BufferGeometry[] = [];
  const bollards: Vec3[] = [];
  for (const z of [13, 17, 21]) {
    for (const x of [PATH_X - 1.15, PATH_X + 1.15]) {
      boll.push(new THREE.CylinderGeometry(0.1, 0.12, 0.5, 12).translate(x, 0.25, z));
      cap.push(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 12).translate(x, 0.525, z));
      bollards.push([x, 0.6, z]);
    }
  }
  // Borders round the beds: a low stone kerb.
  const kerb: THREE.BufferGeometry[] = [];
  const edge = (x0: number, x1: number, z0: number, z1: number) => {
    kerb.push(worldBox(x1 - x0, 0.18, 0.14, (x0 + x1) / 2, 0.09, z0, 1), worldBox(x1 - x0, 0.18, 0.14, (x0 + x1) / 2, 0.09, z1, 1), worldBox(0.14, 0.18, z1 - z0, x0, 0.09, (z0 + z1) / 2, 1), worldBox(0.14, 0.18, z1 - z0, x1, 0.09, (z0 + z1) / 2, 1));
  };
  edge(-4.5, 0.0, 11.9, 22.3);
  edge(3.5, 8.0, 11.9, 22.3);
  edge(-4.7, 14.7, -6.0, -4.3);
  // Soil in the beds, and mud at the pond's lip.
  const soil: THREE.BufferGeometry[] = [];
  const bedSoil = (x0: number, x1: number, z0: number, z1: number) => soil.push(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0.012, (z0 + z1) / 2));
  bedSoil(-4.45, -0.05, 11.95, 22.25);
  bedSoil(3.55, 7.95, 11.95, 22.25);
  bedSoil(-4.65, 14.65, -5.95, -4.35);

  // Two bicycles propped by the terrace's west rail.
  bike(bag, -3.3, 0, 10.6, 0.3, "blue");
  bike(bag, -2.5, 0, 10.9, -0.2, "white", 0.2);

  // The greenhouse on the east lawn: a stone plinth, a timber frame, glass.
  const gx = GREENHOUSE.x;
  const gz = GREENHOUSE.z;
  const gw = GREENHOUSE.w;
  const gd = GREENHOUSE.d;
  const x0 = gx - gw / 2;
  const x1 = gx + gw / 2;
  const z0 = gz - gd / 2;
  const z1 = gz + gd / 2;
  const eave = 1.75;
  const ridge = 2.55;
  const frame: THREE.BufferGeometry[] = [];
  for (const px of [x0, gx - gw / 4, gx, gx + gw / 4, x1]) for (const pz of [z0, z1]) frame.push(box(0.06, eave - 0.4, 0.06, px, 0.4 + (eave - 0.4) / 2, pz));
  for (const pz of [z0, z1]) frame.push(box(gw, 0.06, 0.06, gx, eave, pz), box(gw, 0.05, 0.05, gx, 1.1, pz));
  for (const px of [x0, x1]) frame.push(box(0.06, 0.06, gd, px, eave, gz), box(0.05, 0.05, gd, px, 1.1, gz));
  frame.push(box(gw, 0.07, 0.07, gx, ridge, gz));
  for (const px of [x0, gx - gw / 4, gx, gx + gw / 4, x1]) {
    frame.push(cylinderBetween(v3(px, eave, z0), v3(px, ridge, gz), 0.025, 6), cylinderBetween(v3(px, eave, z1), v3(px, ridge, gz), 0.025, 6));
  }
  bag.add("walnut", merge(frame));
  const plinth = worldBox(gw + 0.2, 0.4, gd + 0.2, gx, 0.2, gz, 1);
  const glass: THREE.BufferGeometry[] = [
    // Walls, with the door left open on the south side.
    quad(v3(x0, 0.4, z0), v3(x1, 0.4, z0), v3(x1, eave, z0), v3(x0, eave, z0)),
    quad(v3(x1, 0.4, z1), v3(x0, 0.4, z1), v3(x0, eave, z1), v3(x1, eave, z1)),
    quad(v3(x0, 0.4, z1), v3(x0, 0.4, z0), v3(x0, eave, z0), v3(x0, eave, z1)),
    quad(v3(x1, 0.4, z0), v3(x1, 0.4, z1), v3(x1, eave, z1), v3(x1, eave, z0)),
    // The roof, two slopes, and the gables.
    quad(v3(x0, eave, z0), v3(x1, eave, z0), v3(x1, ridge, gz), v3(x0, ridge, gz)),
    quad(v3(x1, eave, z1), v3(x0, eave, z1), v3(x0, ridge, gz), v3(x1, ridge, gz)),
    quad(v3(x0, eave, z1), v3(x0, eave, z0), v3(x0, ridge, gz), v3(x0, ridge, gz)),
    quad(v3(x1, eave, z0), v3(x1, eave, z1), v3(x1, ridge, gz), v3(x1, ridge, gz)),
  ];
  // The potting bench inside, and a bed of soil along the back.
  bag.add("walnut", merge([box(gw - 0.8, 0.05, 0.6, gx, 0.85, gz + 0.1), box(0.06, 0.85, 0.5, gx - gw / 2 + 0.55, 0.43, gz + 0.1), box(0.06, 0.85, 0.5, gx + gw / 2 - 0.55, 0.43, gz + 0.1)]));
  bag.add("soil", box(gw - 0.5, 0.12, 0.5, gx, 0.46, z0 + 0.35));
  const pots: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) pots.push(new THREE.CylinderGeometry(0.07, 0.055, 0.11, 10).translate(gx - gw / 2 + 0.7 + i * ((gw - 1.4) / 6), 0.935, gz + 0.1));
  bag.add("ceramic", merge(pots));
  const lanternsGh: Vec3[] = [[gx, ridge - 0.2, gz]];

  const lanterns: Vec3[] = [
    [gate.x0 - 0.1, 1.78, wz],
    [gate.x1 + 0.1, 1.78, wz],
  ];
  return {
    wall: merge(wall),
    caps: merge(caps),
    kerb: merge(kerb),
    soil: merge(soil),
    boll: merge(boll),
    cap: merge(cap),
    bag: bag.merged(),
    plinth,
    glass: merge(glass),
    bollards,
    lanterns: [...lanterns, ...lanternsGh],
  };
}

/* ------------------------------------------------------------------------ pond */

const WATER_VERT = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSun;
  uniform float uDay;
  varying vec3 vW;
  void main() {
    vec3 V = normalize(cameraPosition - vW);
    vec2 p = vW.xz * 1.6;
    float t = uTime;
    vec2 d = vec2(
      sin(p.x * 2.3 + t * 0.9) + sin(p.y * 3.1 - t * 0.7) * 0.7 + sin((p.x + p.y) * 4.7 + t * 1.3) * 0.35,
      cos(p.y * 2.1 - t * 0.8) + cos(p.x * 3.7 + t * 0.6) * 0.7 + sin((p.x - p.y) * 5.1 - t * 1.1) * 0.35
    ) * 0.035;
    vec3 n = normalize(vec3(d.x, 1.0, d.y));
    vec3 r = reflect(-V, n);
    vec3 sky = mix(uHorizon, uZenith, pow(clamp(r.y, 0.0, 1.0), 0.5));
    float fres = 0.06 + 0.94 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
    vec3 col = mix(uDeep, sky, clamp(fres * 1.15, 0.0, 1.0));
    col += vec3(1.0, 0.96, 0.85) * pow(max(dot(r, uSun), 0.0), 220.0) * 2.5 * uDay;
    col += vec3(0.7, 0.8, 1.0) * pow(max(dot(r, uSun), 0.0), 120.0) * 0.9 * (1.0 - uDay);
    gl_FragColor = vec4(col, 0.93);
  }
`;

const PALETTE = {
  deep: ["#07131c", "#1d4a55"],
  zenith: ["#050a1f", "#6f9be6"],
  horizon: ["#182452", "#e8f0fd"],
};

function Pond({ anim }: { anim: Anim }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uDay: { value: 1 },
          uDeep: { value: new THREE.Color() },
          uZenith: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uSun: { value: new THREE.Vector3(-0.07, 0.6, -0.8).normalize() },
        },
      }),
    [],
  );
  const lips = useMemo(() => {
    const g = new THREE.CircleGeometry(1, 48);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const mud = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3c3026", roughness: 1 }), []);
  const A = useMemo(() => [new THREE.Color(), new THREE.Color()], []);
  useFrame((state) => {
    const u = mat.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uDay.value = anim.day;
    u.uDeep.value.set(PALETTE.deep[0]).lerp(A[0].set(PALETTE.deep[1]), anim.day);
    u.uZenith.value.set(PALETTE.zenith[0]).lerp(A[1].set(PALETTE.zenith[1]), anim.day);
    u.uHorizon.value.set(PALETTE.horizon[0]).lerp(A[0].set(PALETTE.horizon[1]), anim.day);
    mud.color.set("#1c1712").lerp(A[1].set("#4a3b2e"), anim.day);
  });
  return (
    <group position={[POND.x, 0, POND.z]} rotation-y={-POND.rot}>
      <mesh geometry={lips} material={mud} position-y={0.008} scale={[POND.rx + 0.45, 1, POND.rz + 0.4]} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={lips} material={mat} position-y={0.05} scale={[POND.rx, 1, POND.rz]} renderOrder={2} userData={{ pfSkip: true }} />
    </group>
  );
}

/* ---------------------------------------------------------------------- garden */

export const Garden = memo(function Garden({ anim }: { anim: Anim }) {
  const stone = useStone();
  const scatter = useMemo(buildScatter, []);
  const blades = useMemo(buildBlades, []);
  const greenhouse = useMemo<Inst[]>(() => {
    const r = rand(55);
    const out: Inst[] = [];
    for (let i = 0; i < 7; i++) out.push({ p: [GREENHOUSE.x - GREENHOUSE.w / 2 + 0.7 + i * ((GREENHOUSE.w - 1.4) / 6), 1.07, GREENHOUSE.z + 0.1], s: [0.11 + r() * 0.05, 0.1 + r() * 0.06, 0.11 + r() * 0.05], c: pick(r, GREENS), ry: r() * 6 });
    for (let i = 0; i < 9; i++) out.push({ p: [GREENHOUSE.x - GREENHOUSE.w / 2 + 0.5 + i * ((GREENHOUSE.w - 1) / 8), 0.65, GREENHOUSE.z - GREENHOUSE.d / 2 + 0.35], s: [0.18, 0.2 + r() * 0.1, 0.18], c: pick(r, GREENS), ry: r() * 6 });
    return out;
  }, []);
  const st = useMemo(buildStructures, []);
  const leaves = useLeaves();
  const leaf = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ map: leaves, color: "#ffffff", roughness: 0.95, envMapIntensity: 0.25 });
    patchWind(m, -1, 2, 0.035);
    return m;
  }, [leaves]);
  const petal = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.7, envMapIntensity: 0.4 }), []);
  const blade = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.2 });
    patchWind(m, 0, 0.35, 0.05);
    return m;
  }, []);
  const reed = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, side: THREE.DoubleSide });
    patchWind(m, 0, 1, 0.09);
    return m;
  }, []);
  const rockMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, envMapIntensity: 0.3 }), []);
  const soilMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3b2d22", roughness: 1 }), []);
  const kerbMat = stone;
  const geo = useMemo(
    () => ({
      hedge: lump(2, 0.22, 3),
      shrub: lump(2, 0.18, 8),
      flower: new THREE.IcosahedronGeometry(1, 1),
      blade: (() => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute([-0.03, 0, 0, 0.03, 0, 0, 0.006, 0.2, 0.05], 3));
        g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
        return g;
      })(),
      grass: tuft(7, 0.014),
      reed: (() => {
        const g = new THREE.CylinderGeometry(0.006, 0.02, 1, 5, 5, true);
        g.translate(0, 0.5, 0);
        return g;
      })(),
      rock: lump(1, 0.3, 21),
      pad: new THREE.CircleGeometry(0.2, 14).rotateX(-Math.PI / 2),
    }),
    [],
  );
  const bagKeys = Object.keys(st.bag) as MatKey[];
  return (
    <group>
      <mesh geometry={st.wall} material={stone} />
      <mesh geometry={st.caps} material={stone} userData={{ pfNoCast: true }} />
      <mesh geometry={st.kerb} material={kerbMat} userData={{ pfNoCast: true }} />
      <mesh geometry={st.soil} material={soilMat} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={st.boll} material={stone} userData={{ pfNoCast: true }} />
      <mesh geometry={st.cap} material={stone} userData={{ pfNoCast: true }} />
      {bagKeys.map((k) => (
        <mesh key={k} geometry={st.bag[k]} material={FURN[k]} userData={{ pfNoCast: true }} />
      ))}
      <Instanced geometry={geo.hedge} material={leaf} items={scatter.hedge} />
      <Instanced geometry={geo.shrub} material={leaf} items={scatter.shrubs} />
      <Instanced geometry={geo.flower} material={petal} items={scatter.flowers} />
      <Instanced geometry={geo.grass} material={reed} items={scatter.grasses} />
      <Instanced geometry={geo.reed} material={reed} items={scatter.reeds} />
      <Instanced geometry={geo.rock} material={rockMat} items={scatter.rocks} />
      <Instanced geometry={geo.pad} material={leaf} items={scatter.pads} />
      <Instanced geometry={geo.blade} material={blade} items={blades} />
      <Instanced geometry={geo.shrub} material={leaf} items={greenhouse} />
      <mesh geometry={st.plinth} material={stone} userData={{ pfNoCast: true }} />
      <mesh geometry={st.glass} material={greenGlass} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <Pond anim={anim} />
      <Glow anim={anim} spots={st.bollards} size={70} color="#ffc98a" />
      <Glow anim={anim} spots={st.lanterns} size={110} color="#ffb56b" />
    </group>
  );
});
