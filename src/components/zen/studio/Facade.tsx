import { memo, useMemo } from "react";
import * as THREE from "three";
import { ROOM, UPPER, UPPER_CEIL, UPPER_TOP, WING } from "./stage";
import { worldBox } from "./Room";
import { useMaterials as useDeckMaterials } from "./Loft";
import { tagCut, type CutSide } from "./reveal";
import { box, cylinderBetween, merge, v3, wallRun, type Hole } from "./geo";
import { EAST, GLAZE, NORTH, WEST } from "./Upper";
import { makeCanvasTexture, rand } from "./canvases";
import { SteamAt } from "./Ambient";
import { Glow } from "./Glow";
import type { Vec3 } from "./stage";
import { useTones } from "./tone";
import type { Anim } from "./anim";

/*
 * The outside of the house.
 *
 * Seen from the lawn the building has to read as a house, not as a stage set:
 * timber on the upper volume, render and a concrete plinth below it, ledges
 * under the windows, downpipes at the corners, a chimney on the commons' roof
 * and solar panels on the upper one. Each skin is tagged with the wall it is
 * fixed to, so the cutaway takes it away with that wall.
 */

const T = 0.2;
const X0 = -ROOM.halfW;
const X1 = ROOM.halfW;
const Z0 = ROOM.back;
const Z1 = ROOM.front;
const Y = UPPER.y;
const CEIL = UPPER_CEIL;
const EX1 = WING.x1 + T; // the commons' east face
const UP_DOOR_Z0 = 0.2;
const UP_DOOR_Z1 = 1.6;

/** Vertical timber boards with a hairline gap and a little grain; 0.5 m to the repeat. */
function useCladding() {
  return useMemo(() => {
    const t = makeCanvasTexture(256, 512);
    const ctx = t.ctx;
    const r = rand(5);
    const boards = 6;
    const bw = 256 / boards;
    ctx.fillStyle = "#2a2118";
    ctx.fillRect(0, 0, 256, 512);
    for (let i = 0; i < boards; i++) {
      const tone = 0.9 + r() * 0.2;
      ctx.fillStyle = `rgb(${Math.round(176 * tone)},${Math.round(138 * tone)},${Math.round(98 * tone)})`;
      ctx.fillRect(i * bw + 2, 0, bw - 4, 512);
      for (let k = 0; k < 40; k++) {
        ctx.fillStyle = `rgba(${r() < 0.5 ? "70,48,28" : "226,196,152"},${0.05 + r() * 0.1})`;
        ctx.fillRect(i * bw + 3 + r() * (bw - 7), r() * 512, 1, 20 + r() * 220);
      }
    }
    t.tex.wrapS = t.tex.wrapT = THREE.RepeatWrapping;
    t.tex.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: t.tex, color: "#5a4c40", roughness: 0.72, envMapIntensity: 0.35 });
  }, []);
}

const stone = new THREE.MeshStandardMaterial({ color: "#2d2f36", roughness: 0.92, envMapIntensity: 0.3 });
const panelMat = new THREE.MeshStandardMaterial({ color: "#16224a", roughness: 0.22, metalness: 0.5, envMapIntensity: 1.1 });
const pipeMat = new THREE.MeshStandardMaterial({ color: "#2a2d36", roughness: 0.5, metalness: 0.4 });

const tag = <G extends THREE.BufferGeometry>(parts: G[], side: CutSide) => parts.map((g) => tagCut(g, side));

function buildSkin() {
  const th = 0.05;
  const clad: THREE.BufferGeometry[] = [];
  const zRun = (zc: number, holes: Hole[], side: CutSide) =>
    clad.push(...tag(wallRun(X0 - T, X1 + T, holes, Y, CEIL, (u0, u1, ya, yb) => worldBox(u1 - u0, yb - ya, th, (u0 + u1) / 2, (ya + yb) / 2, zc, 2)), side));
  const xRun = (xc: number, holes: Hole[], side: CutSide) =>
    clad.push(...tag(wallRun(Z0 - T, Z1 + T, holes, Y, CEIL, (u0, u1, ya, yb) => worldBox(th, yb - ya, u1 - u0, xc, (ya + yb) / 2, (u0 + u1) / 2, 2)), side));
  zRun(Z0 - T - th / 2, NORTH, "back");
  zRun(Z1 + T + th / 2, [{ c: GLAZE.x0 + GLAZE.w / 2, w: GLAZE.w, sill: GLAZE.sill, head: GLAZE.head }], "front");
  xRun(X0 - T - th / 2, WEST, "left");
  xRun(X1 + T + th / 2, EAST, "uright");

  // The concrete plinth round the ground floor, and a ledge under each window.
  const plinth: THREE.BufferGeometry[] = [];
  const ph = 0.38;
  plinth.push(
    tagCut(box(EX1 - (X0 - T) + 0.08, ph, 0.06, (X0 - T + EX1) / 2, ph / 2, Z0 - T - 0.03), "back"),
    tagCut(box(0.06, ph, Z1 - Z0 + T * 2, X0 - T - 0.03, ph / 2, (Z0 + Z1) / 2), "left"),
    tagCut(box(0.06, ph, Z1 - Z0 + T * 2, EX1 + 0.03, ph / 2, (Z0 + Z1) / 2), "right"),
  );
  const ledges: THREE.BufferGeometry[] = [];
  const ledge = (cx: number, w: number, sill: number) => ledges.push(tagCut(box(w + 0.24, 0.05, 0.28, cx, sill - 0.025, Z0 - T - 0.06), "back"));
  ledge(0.8, 2.7, 1.0);
  ledge(8.6, 2.4, 0.9);
  ledge(12.4, 2.4, 0.9);
  const upLedge = (h: Hole) => ledges.push(tagCut(box(h.w + 0.24, 0.05, 0.3, h.c, Y + h.sill - 0.025, Z0 - T - 0.07), "back"));
  NORTH.forEach(upLedge);
  for (const h of WEST) if (h.sill > 0) ledges.push(tagCut(box(0.3, 0.05, h.w + 0.24, X0 - T - 0.07, Y + h.sill - 0.025, h.c), "left"));
  for (const h of EAST) if (h.sill > 0) ledges.push(tagCut(box(0.3, 0.05, h.w + 0.24, X1 + T + 0.07, Y + h.sill - 0.025, h.c), "uright"));

  // Downpipes: from the upper roof's edge at the back corner, and the commons' corner.
  const pipes: THREE.BufferGeometry[] = [
    tagCut(cylinderBetween(v3(X0 - T - 0.07, 0.1, Z0 - T - 0.07), v3(X0 - T - 0.07, CEIL, Z0 - T - 0.07), 0.035, 8), "left"),
    tagCut(cylinderBetween(v3(EX1 + 0.07, 0.1, Z0 - T - 0.07), v3(EX1 + 0.07, 4.85, Z0 - T - 0.07), 0.035, 8), "right"),
  ];

  // The eave: a drip edge under the upper roof's slab on all four sides is the fascia itself;
  // a thin steel flashing along the commons' roof line finishes the commons.
  const flash: THREE.BufferGeometry[] = [
    tagCut(box(EX1 - X1 + 0.16, 0.14, 0.1, (X1 + EX1) / 2, ROOM.height + 0.04, Z0 - T - 0.04), "back"),
    tagCut(box(0.1, 0.14, Z1 - Z0 + T * 2, EX1 + 0.04, ROOM.height + 0.04, (Z0 + Z1) / 2), "right"),
  ];

  return { clad: merge(clad), plinth: merge(plinth), ledges: merge(ledges), pipes: merge(pipes), flash: merge(flash) };
}

/** Solar panels on the upper roof, a skylight, two vents: the roof's furniture. */
function buildRoofKit() {
  const panels: THREE.BufferGeometry[] = [];
  const frames: THREE.BufferGeometry[] = [];
  const top = UPPER_TOP;
  const tilt = 0.28;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 2; j++) {
      const x = -3.4 + i * 1.7;
      const z = -2.4 + j * 1.15;
      const p = box(1.6, 0.04, 1.05, 0, 0, 0).rotateX(-tilt).translate(x, top + 0.2, z);
      panels.push(tagCut(p, "roof"));
      frames.push(tagCut(box(1.64, 0.02, 0.04, 0, 0, 0).rotateX(-tilt).translate(x, top + 0.12, z + 0.5), "roof"));
    }
  }
  const vents: THREE.BufferGeometry[] = [
    tagCut(cylinderBetween(v3(3.9, top, 3.2), v3(3.9, top + 0.55, 3.2), 0.05, 10), "roof"),
    tagCut(cylinderBetween(v3(3.5, top, 3.4), v3(3.5, top + 0.4, 3.4), 0.04, 10), "roof"),
    tagCut(box(0.7, 0.18, 0.7, -3.6, top + 0.09, 3.6), "roof"),
  ];
  return { panels: merge(panels), frames: merge(frames), vents: merge(vents) };
}

/** The chimney stack on the commons' roof, above the hearth. */
function buildChimney() {
  const x0 = WING.x1 - 0.65;
  const x1 = WING.x1 + 0.1;
  const z0 = 0.9;
  const z1 = 2.3;
  const base = Y;
  const h = 1.9;
  const stack = merge([
    box(x1 - x0, h, z1 - z0, (x0 + x1) / 2, base + h / 2, (z0 + z1) / 2),
    box(x1 - x0 + 0.14, 0.1, z1 - z0 + 0.14, (x0 + x1) / 2, base + h + 0.05, (z0 + z1) / 2),
  ]);
  const pots = merge([
    new THREE.CylinderGeometry(0.12, 0.14, 0.34, 14).translate((x0 + x1) / 2, base + h + 0.27, z0 + 0.35),
    new THREE.CylinderGeometry(0.12, 0.14, 0.34, 14).translate((x0 + x1) / 2, base + h + 0.27, z1 - 0.35),
  ]);
  return { stack, pots, smoke: [(x0 + x1) / 2, base + h + 0.55, (z0 + z1) / 2] as [number, number, number] };
}

/** Wall lights by the doors and the soft downlights under the balcony. */
const SCONCES: Vec3[] = [
  [-3.55, 2.4, 6.9],
  [3.55, 2.4, 6.9],
  [4.78, Y + 1.75, UP_DOOR_Z0],
  [4.78, Y + 1.75, UP_DOOR_Z1],
  [-4.8, 2.3, 8.0],
];
const DOWNLIGHTS: Vec3[] = [-3.6, -1.8, 0, 1.8, 3.6].map((x) => [x, Y - 0.2, 7.55] as Vec3);

export const Facade = memo(function Facade({ anim }: { anim: Anim }) {
  const deck = useDeckMaterials();
  const cladding = useCladding();
  const skin = useMemo(buildSkin, []);
  const kit = useMemo(buildRoofKit, []);
  const chimney = useMemo(buildChimney, []);
  const tones = useMemo(
    () =>
      [
        [stone, "#2d2f36", "#cbc5ba"],
        [panelMat, "#0a1230", "#1b2a63"],
        [pipeMat, "#1a1c22", "#8a8f99"],
        [cladding, "#5a4c40", "#ffffff"],
      ] as Array<[THREE.MeshStandardMaterial, string, string]>,
    [cladding],
  );
  useTones(anim, tones);
  return (
    <group userData={{ pfEdges: true }}>
      <mesh geometry={skin.clad} material={cladding} userData={{ pfNoTwin: true }} />
      <mesh geometry={skin.plinth} material={deck.concrete} />
      <mesh geometry={skin.ledges} material={deck.concrete} />
      <mesh geometry={skin.pipes} material={pipeMat} userData={{ pfNoTwin: true }} />
      <mesh geometry={skin.flash} material={pipeMat} userData={{ pfNoTwin: true }} />
      <mesh geometry={kit.panels} material={panelMat} userData={{ pfNoTwin: true }} />
      <mesh geometry={kit.frames} material={pipeMat} userData={{ pfNoTwin: true }} />
      <mesh geometry={kit.vents} material={pipeMat} userData={{ pfNoTwin: true }} />
      <mesh geometry={chimney.stack} material={stone} />
      <mesh geometry={chimney.pots} material={stone} userData={{ pfNoTwin: true }} />
      <group userData={{ pfDynamic: true }}>
        <SteamAt pos={chimney.smoke} amount={() => anim.fire * 0.9} width={0.7} height={2.2} />
      </group>
      <Glow anim={anim} spots={SCONCES} size={120} color="#ffb56b" />
      <Glow anim={anim} spots={DOWNLIGHTS} size={150} color="#ffcf9a" dayHint={0} />
    </group>
  );
});
