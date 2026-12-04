import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { ROOM, UPPER, WING } from "./stage";
import { glassMat, worldBox } from "./Room";
import { useMaterials as useDeckMaterials } from "./Loft";
import { Prop, Rug, useCopy } from "./Upstairs";
import { slabMat } from "./Upper";
import { FURN } from "./UpperRooms";
import { Bag, fireBowl, outdoorSofa, pergola, planter, type MatKey } from "./furn";
import { FLAME_FRAG, FLAME_VERT } from "./Wing";
import { Festoon, Glow } from "./Glow";
import { merge, railing, v3 } from "./geo";
import { tagCut } from "./reveal";
import type { Anim } from "./anim";

/*
 * The roof terrace: the commons' roof, taken up as a garden in the air.
 *
 * Its way up is the glass door in the east wall of the upper hall. A glass
 * guard runs round three sides; under a timber pergola there are sofas
 * round a fire bowl (the bowl lights from its hotspot), planters along the
 * south edge, and a bistro table where the roof meets the sky.
 *
 * The slab and the decking are tagged "roofc": seen from steeply above, they
 * dissolve and the commons shows through, like the rest of the house.
 */

const Y = UPPER.y;
const X0 = ROOM.halfW + 0.2;
const X1 = WING.x1 + 0.2;
const Z0 = ROOM.back - 0.2;
const Z1 = ROOM.front + 0.2;

export const PIT = { x: 9.7, z: 2.1 };

/** Bulbs strung across the pergola, and a low glow along the guard's foot. */
const STRANDS: Array<[[number, number, number], [number, number, number]]> = [
  [[7.3, Y + 2.35, -0.1], [12.1, Y + 2.35, -0.1]],
  [[7.3, Y + 2.35, 1.4], [12.1, Y + 2.35, 1.4]],
  [[7.3, Y + 2.35, 2.9], [12.1, Y + 2.35, 2.9]],
  [[7.3, Y + 2.35, 4.3], [12.1, Y + 2.35, 4.3]],
  [[7.3, Y + 2.35, -0.1], [7.3, Y + 2.35, 4.3]],
  [[12.1, Y + 2.35, -0.1], [12.1, Y + 2.35, 4.3]],
];
const EDGE: Array<[number, number, number]> = (() => {
  const out: Array<[number, number, number]> = [];
  for (let x = X0 + 1; x < X1; x += 1.5) out.push([x, Y + 0.1, Z0 + 0.2], [x, Y + 0.1, Z1 - 0.2]);
  for (let z = Z0 + 1.5; z < Z1; z += 1.5) out.push([X1 - 0.2, Y + 0.1, z]);
  return out;
})();
const LANTERNS: Array<[number, number, number]> = [
  [6.4, Y + 0.95, Z1 - 0.55],
  [10.0, Y + 0.95, Z1 - 0.55],
  [13.6, Y + 0.95, Z1 - 0.55],
];

function buildLevels() {
  const t = 0.165;
  const slab = tagCut(worldBox(X1 - X0, t, Z1 - Z0, (X0 + X1) / 2, (ROOM.height + 0.005 + Y - 0.01) / 2, (Z0 + Z1) / 2), "roofc");
  const planks = tagCut(worldBox(X1 - X0 - 0.05, 0.02, Z1 - Z0 - 0.05, (X0 + X1) / 2, Y - 0.005, (Z0 + Z1) / 2, 0.5), "roofc");
  const rail = railing([v3(X0 + 0.05, 0, Z0 + 0.06), v3(X1 - 0.06, 0, Z0 + 0.06), v3(X1 - 0.06, 0, Z1 - 0.06), v3(X0 + 0.05, 0, Z1 - 0.06)], Y);
  return { slab, planks, posts: merge(rail.posts), panes: merge(rail.panes), tops: merge(rail.tops) };
}

function buildFurniture() {
  const b = new Bag();
  pergola(b, 7.3, 12.1, -0.1, 4.3, Y, 2.55);
  outdoorSofa(b, 9.7, Y, 0.3, 0, 2.4);
  outdoorSofa(b, 7.85, Y, 2.15, Math.PI / 2, 1.7);
  outdoorSofa(b, 11.55, Y, 2.15, -Math.PI / 2, 1.7);
  fireBowl(b, PIT.x, Y, PIT.z, 0.42);
  // Planters along the south and east edges.
  for (const x of [6.4, 8.2, 10.0, 11.8, 13.6]) planter(b, x, Y, Z1 - 0.55, 1.4, 0.55, 0);
  planter(b, X1 - 0.5, Y, -1.6, 0.55, 2.0, 0);
  planter(b, X1 - 0.5, Y, 1.0, 0.55, 1.6, 0);
  return b.merged();
}

export const RoofDeck = memo(function RoofDeck({ anim }: { anim: Anim }) {
  const deck = useDeckMaterials();
  const lv = useMemo(buildLevels, []);
  const furniture = useMemo(buildFurniture, []);
  const bistro = useCopy("outdoor_table_chair_set_01");
  const can = useCopy("watering_can_metal_01");
  const grasses = [useCopy("potted_plant_02"), useCopy("potted_plant_02"), useCopy("potted_plant_04"), useCopy("potted_plant_04"), useCopy("potted_plant_02")];
  const tall = [useCopy("potted_plant_02"), useCopy("potted_plant_04")];
  const flame = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: FLAME_VERT,
        fragmentShader: FLAME_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uAmount: { value: 0 } },
      }),
    [],
  );
  const glow = useRef<THREE.PointLight>(null);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    flame.uniforms.uTime.value = t;
    flame.uniforms.uAmount.value = anim.pit * THREE.MathUtils.smoothstep(anim.scan, 1, 3);
    // The roof is lit softly at night whatever the fire does; the fire adds its flicker.
    if (glow.current) glow.current.intensity = (1 - anim.day) * anim.strip * 1.1 + anim.pit * (2.4 + 0.5 * Math.sin(t * 13) + 0.3 * Math.sin(t * 7.1));
  });
  const keys = Object.keys(furniture) as MatKey[];
  const xs = [6.4, 8.2, 10.0, 11.8, 13.6];
  return (
    <group userData={{ pfEdges: true }}>
      <mesh geometry={lv.slab} material={slabMat} />
      <mesh geometry={lv.planks} material={deck.terrace} />
      <mesh geometry={lv.posts} material={FURN.steel} />
      <mesh geometry={lv.tops} material={FURN.steel} />
      <mesh geometry={lv.panes} material={glassMat} userData={{ pfNoCast: true, pfNoTwin: true }} />
      {keys.map((k) => (
        <mesh key={k} geometry={furniture[k]} material={FURN[k]} userData={k === "soil" || k === "water" ? { pfNoCast: true, pfNoTwin: true } : undefined} />
      ))}
      <Rug pos={[PIT.x, Y + 0.004, PIT.z]} size={[3.8, 3.0]} seedRot={0} />
      {xs.map((x, i) => (
        <Prop key={x} object={grasses[i]} pos={[x, Y + 0.45, Z1 - 0.55]} scale={1.2} rot={i * 1.3} />
      ))}
      <Prop object={tall[0]} pos={[X1 - 0.5, Y + 0.45, -1.6]} scale={1.3} />
      <Prop object={tall[1]} pos={[X1 - 0.5, Y + 0.45, 1.0]} scale={1.25} rot={1.2} />
      <Prop object={bistro} pos={[12.7, Y, 4.9]} rot={-0.5} scale={0.95} />
      <Prop object={can} pos={[6.2, Y, 5.4]} rot={0.8} />
      {/* The fire: two crossed planes in the bowl, drawn additively. */}
      <mesh material={flame} position={[PIT.x, Y + 0.84, PIT.z]} userData={{ pfSkip: true }} renderOrder={4}>
        <planeGeometry args={[0.7, 0.55]} />
      </mesh>
      <mesh material={flame} position={[PIT.x, Y + 0.84, PIT.z]} rotation-y={Math.PI / 2} userData={{ pfSkip: true }} renderOrder={4}>
        <planeGeometry args={[0.7, 0.55]} />
      </mesh>
      <pointLight ref={glow} position={[PIT.x, Y + 1.0, PIT.z]} color="#ff9a4a" intensity={0} distance={7} decay={2} />
      <Festoon anim={anim} strands={STRANDS} sag={0.05} bulbs={12} size={80} />
      <Glow anim={anim} spots={EDGE} size={46} color="#ffc98a" dayHint={0} />
      <Glow anim={anim} spots={LANTERNS} size={100} color="#ffb56b" />
    </group>
  );
});
