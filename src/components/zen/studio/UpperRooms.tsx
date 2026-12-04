import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { COLLEGE, ROOM, UP, UPPER, UPPER_CEIL } from "./stage";
import { brassMat, steel } from "./Room";
import { useMaterials as useDeckMaterials } from "./Loft";
import { Fan, heightOf, PipeLamp, Prop, Rug, useCopy } from "./Upstairs";
import { Bookcase, type CaseSpec } from "./Library";
import { Globe, MapTop } from "./Atlas3D";
import { Mirror } from "./Mirror";
import { Bag, basin, bed, globeStand, mapTable, nightstand, planter, telescope, toilet, towelLadder, tub, wardrobe, type MatKey } from "./furn";
import { box, merge } from "./geo";
import { tagCut } from "./reveal";
import { makeCanvasTexture } from "./canvases";
import { useTones, type Tone } from "./tone";
import type { Anim } from "./anim";

/*
 * What is in the upstairs rooms: a bedroom, a bathroom, the college room (a
 * globe, a table map of the student's own colleges, a telescope at the window
 * and a long mirror: every upstairs station in one room), an open hall with a
 * reading corner and a desk by the window, and a balcony with a bistro table.
 *
 * The scanned props (sofa, chairs, lamps, frames) come from the same set as
 * downstairs; everything the set does not have is built in furn.ts and merged
 * into one draw per material.
 */

const Y = UPPER.y;
const CEIL = UPPER_CEIL;

/* ------------------------------------------------------------------ materials */

const std = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, envMapIntensity: 0.5, ...o });

export const FURN = {
  oak: std("#4c3a29", { roughness: 0.55 }),
  walnut: std("#3a2a1e", { roughness: 0.5 }),
  linen: std("#7c7872", { roughness: 1, envMapIntensity: 0.25 }),
  blue: std("#2b3f8f", { roughness: 0.9, envMapIntensity: 0.25 }),
  ceramic: std("#9a978f", { roughness: 0.2, envMapIntensity: 0.9 }),
  chrome: std("#dfe3ea", { metalness: 1, roughness: 0.18, envMapIntensity: 1.1 }),
  brass: brassMat,
  // Silvered glass, as it reads at a glance: pale and glossy. A fully metallic
  // mirror shows only the environment map, which here is dark, so it read as a
  // black slab whenever the live reflection was not being drawn.
  mirror: std("#c3ccd8", { metalness: 0.3, roughness: 0.06, envMapIntensity: 1.5 }),
  steel,
  white: std("#6c6a68", { roughness: 0.45 }),
  leather: std("#6b4a34", { roughness: 0.6 }),
  glow: std("#ffffff"),
  soil: std("#3a2a20", { roughness: 1 }),
  water: std("#6d9fd0", { roughness: 0.03, metalness: 0, transparent: true, opacity: 0.78, envMapIntensity: 1.2 }),
} as Record<MatKey, THREE.MeshStandardMaterial>;

const TONES: Tone[] = [
  [FURN.oak, "#4c3a29", "#b8966c"],
  [FURN.walnut, "#3a2a1e", "#7a5a3c"],
  [FURN.linen, "#7c7872", "#ece8df"],
  [FURN.blue, "#2b3f8f", "#4465d8"],
  [FURN.ceramic, "#9a978f", "#f1eee6"],
  [FURN.white, "#6c6a68", "#f1eee8"],
  [FURN.leather, "#3d2b1e", "#8a6244"],
  [FURN.soil, "#241912", "#4a3426"],
  [FURN.mirror, "#4d5462", "#c3ccd8"],
];

const shade = new THREE.MeshStandardMaterial({ color: "#f6ead2", emissive: new THREE.Color("#ffcf8a"), emissiveIntensity: 0, roughness: 0.9, side: THREE.DoubleSide });

/* ------------------------------------------------------------------ the bag */

const COFFEE = { x: -0.6, z: 5.05 };
/** The top of the metal office desk in the hall, at the 0.95 scale it stands at. */
const DESK_UP = 0.787 * 0.95;

function buildFurniture() {
  const b = new Bag();
  // The bedroom.
  // Its headboard against the bathroom wall.
  bed(b, -1.75, Y, -2.1, 0);
  nightstand(b, -0.96, Y, -3.22, 0);
  wardrobe(b, -3.78, Y, -0.74, Math.PI);
  // The bathroom.
  tub(b, 0.5, Y, -3.125, 0);
  toilet(b, 1.26, Y, -1.75, -Math.PI / 2);
  basin(b, -0.3, Y, -1.5, Math.PI / 2);
  towelLadder(b, 1.51, Y, -2.55, -Math.PI / 2);
  // The college room.
  mapTable(b, COLLEGE.table.x, Y, COLLEGE.table.z, 0, COLLEGE.table.w, COLLEGE.table.d);
  globeStand(b, COLLEGE.globe.x, Y, COLLEGE.globe.z, 0);
  // The telescope stands at the east window, aimed out and up at the sky.
  telescope(b, COLLEGE.telescope.x, Y, COLLEGE.telescope.z, Math.PI / 2, 0.42);
  // The long mirror on the partition: a slim walnut frame round the glass. The
  // glass here is the dark polished panel; the live reflection is drawn over it.
  const m = COLLEGE.mirror;
  const mz = m.z - 0.012;
  b.add("walnut", box(m.w + 0.08, m.h + 0.08, 0.024, m.x, Y + m.foot + m.h / 2, mz));
  b.add("mirror", box(m.w, m.h, 0.006, m.x, Y + m.foot + m.h / 2, mz - 0.013));
  // The hall: a low table of oak and steel.
  b.add("oak", box(1.1, 0.04, 0.6, COFFEE.x, Y + 0.4, COFFEE.z));
  for (const [dx, dz] of [[-0.5, -0.25], [0.5, -0.25], [-0.5, 0.25], [0.5, 0.25]]) b.add("steel", box(0.04, 0.38, 0.04, COFFEE.x + dx, Y + 0.19, COFFEE.z + dz));
  b.add("brass", new THREE.CylinderGeometry(0.035, 0.035, 0.09, 14).translate(COFFEE.x - 0.25, Y + 0.465, COFFEE.z + 0.05));
  // The balcony.
  planter(b, -4.1, Y, 7.65, 0.9, 0.5, 0);
  planter(b, 4.1, Y, 7.65, 0.9, 0.5, 0);
  return b.merged();
}

/* ----------------------------------------------------------------- textures */

/** Glazed square tiles: pale with a faint blue checker on the floor, white on the walls. */
function useTiles() {
  return useMemo(() => {
    const paint = (checker: boolean) => {
      const t = makeCanvasTexture(512, 512);
      const ctx = t.ctx;
      ctx.fillStyle = "#cdd2da";
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
          const alt = checker && (i + j) % 2 === 1;
          ctx.fillStyle = alt ? "#dfe6fb" : "#f4f2ee";
          ctx.fillRect(i * 256 + 4, j * 256 + 4, 248, 248);
          // A soft sheen across each tile.
          const g = ctx.createLinearGradient(i * 256, j * 256, i * 256 + 256, j * 256 + 256);
          g.addColorStop(0, "rgba(255,255,255,0.35)");
          g.addColorStop(0.6, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.fillRect(i * 256 + 4, j * 256 + 4, 248, 248);
        }
      t.tex.wrapS = t.tex.wrapT = THREE.RepeatWrapping;
      t.tex.needsUpdate = true;
      return t.tex;
    };
    const floor = paint(true);
    floor.repeat.set(2.1 / 0.6, 3.05 / 0.6);
    const wall = paint(false);
    wall.repeat.set(2.1 / 0.6, 1.4 / 0.6);
    const wallSide = wall.clone();
    wallSide.repeat.set(3.05 / 0.6, 1.4 / 0.6);
    wallSide.needsUpdate = true;
    return {
      floor: new THREE.MeshStandardMaterial({ map: floor, roughness: 0.22, envMapIntensity: 0.7 }),
      wall: new THREE.MeshStandardMaterial({ map: wall, roughness: 0.25, envMapIntensity: 0.6 }),
      wallSide: new THREE.MeshStandardMaterial({ map: wallSide, roughness: 0.25, envMapIntensity: 0.6 }),
    };
  }, []);
}

/* -------------------------------------------------------------- room parts */

const LIBRARY: CaseSpec = {
  length: 2.5,
  bays: 3,
  rows: 4,
  rowH: 0.46,
  base: 0.32,
  depth: 0.38,
  seed: 61,
  gaps: [[1, 1], [2, 2]],
};
const MAP_SHELF: CaseSpec = {
  length: 2.3,
  bays: 2,
  rows: 4,
  rowH: 0.46,
  base: 0.3,
  depth: 0.36,
  seed: 77,
  gaps: [[2, 0]],
};

export const UpperRooms = memo(function UpperRooms({ anim }: { anim: Anim }) {
  const deck = useDeckMaterials();
  const tiles = useTiles();
  const furniture = useMemo(buildFurniture, []);
  useTones(anim, TONES);

  // Scanned props.
  const sofa = useCopy("sofa_02");
  const pillows = useCopy("throw_pillows_01");
  const armA = useCopy("modern_arm_chair_01");
  const armB = useCopy("modern_arm_chair_01");
  const armBed = useCopy("modern_arm_chair_01");
  const deskUp = useCopy("metal_office_desk");
  const chairUp = useCopy("mid_century_lounge_chair");
  const laptop = useCopy("classic_laptop");
  const paper = useCopy("stationery_supplies");
  const compass = useCopy("seadogs_compass");
  const clock = useCopy("vintage_grandfather_clock_01");
  const frameBed = useCopy("fancy_picture_frame_01");
  const frameHall = useCopy("fancy_picture_frame_01");
  const photoA = useCopy("standing_picture_frame_01");
  const photoB = useCopy("standing_picture_frame_02");
  const sideTable = useCopy("side_table_01");
  const sideTableBed = useCopy("side_table_01");
  const vase = useCopy("ceramic_vase_02");
  const plantHall = useCopy("potted_plant_02");
  const plantHall2 = useCopy("potted_plant_02");
  const plantBed = useCopy("potted_plant_04");
  const plantBalA = useCopy("potted_plant_02");
  const plantBalB = useCopy("potted_plant_02");
  const bistro = useCopy("outdoor_table_chair_set_01");
  const can = useCopy("watering_can_metal_01");
  const pendBed = useCopy("modern_ceiling_lamp_01");
  const pendMap = useCopy("modern_ceiling_lamp_01");
  const shelfVase = useCopy("ceramic_vase_02");
  const shelfBust = useCopy("marble_bust_01");
  const shelfPlant = useCopy("potted_plant_04");
  const mapBook = useCopy("binder_notebook");
  const table = useMemo(() => heightOf(sideTable), [sideTable]);
  const planterTop = 0.5;

  // Recessed lights in the ceilings of every room.
  const discs = useMemo(() => {
    const at: Array<[number, number]> = [[-2.3, -1.9], [0.5, -1.2], [0.5, -2.7], [3.05, -1.4], [-3.2, 2.0], [-0.6, 2.0], [2.2, 2.0], [-3.2, 5.2], [2.2, 5.2]];
    const parts = at.map(([x, z]) => tagCut(new THREE.CircleGeometry(0.085, 20).rotateX(Math.PI / 2).translate(x, CEIL - 0.006, z), "roof"));
    return merge(parts);
  }, []);

  // The bathroom's tiling: the floor and the wall behind the bath and basin.
  const tileGeo = useMemo(() => {
    const x0 = UP.splits[0] + 0.05;
    const x1 = UP.splits[1] - 0.05;
    const z0 = ROOM.back;
    const z1 = UP.row - 0.05;
    const floor = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, Y + 0.004, (z0 + z1) / 2);
    const north = new THREE.PlaneGeometry(x1 - x0, 1.4).translate((x0 + x1) / 2, Y + 0.7, z0 + 0.003);
    const west = new THREE.PlaneGeometry(z1 - z0, 1.4).rotateY(Math.PI / 2).translate(x0 + 0.003, Y + 0.7, (z0 + z1) / 2);
    const east = new THREE.PlaneGeometry(z1 - z0, 1.4).rotateY(-Math.PI / 2).translate(x1 - 0.003, Y + 0.7, (z0 + z1) / 2);
    return { floor, north, side: merge([west, east]) };
  }, []);

  const lamp = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const night = 1 - anim.day;
    shade.emissiveIntensity = anim.bed * anim.hang * (0.25 + night * 1.5);
  });

  const keys = Object.keys(furniture) as MatKey[];

  return (
    <group userData={{ pfEdges: true }}>
      {keys.map((k) => (
        <mesh
          key={k}
          geometry={furniture[k]}
          material={FURN[k]}
          userData={k === "water" || k === "soil" || k === "mirror" ? { pfNoCast: true, pfNoTwin: true } : undefined}
        />
      ))}
      <mesh geometry={discs} material={deck.led} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={tileGeo.floor} material={tiles.floor} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={tileGeo.north} material={tiles.wall} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={tileGeo.side} material={tiles.wallSide} userData={{ pfNoCast: true, pfNoTwin: true }} />

      {/* The bedside lamp: the shade is its own light. */}
      <group position={[-0.96, Y + 0.51, -3.22]}>
        <mesh material={brassMat}>
          <cylinderGeometry args={[0.05, 0.06, 0.02, 16]} />
        </mesh>
        <mesh position-y={0.12} material={brassMat}>
          <cylinderGeometry args={[0.008, 0.008, 0.22, 8]} />
        </mesh>
        <mesh ref={lamp} position-y={0.27} material={shade} userData={{ pfNoCast: true, pfNoTwin: true }}>
          <cylinderGeometry args={[0.07, 0.11, 0.17, 20, 1, true]} />
        </mesh>
      </group>

      {/* The bedroom. The wardrobe's mirror door is polished glass, not a station. */}
      <Rug pos={[-2.2, Y + 0.003, -1.9]} size={[2.8, 2.1]} seedRot={0} />
      <Prop object={armBed} pos={[-3.7, Y, -2.75]} rot={0.8} scale={0.95} />
      <Prop object={sideTableBed} pos={[-4.15, Y, -2.05]} />
      <Prop object={photoA} pos={[-4.12, Y + table, -1.93]} rot={0.7} scale={0.8} />
      <Prop object={plantBed} pos={[-4.2, Y + table, -2.18]} scale={0.7} />
      {/* Hung flat on the partition, above the headboard. */}
      <Prop object={frameBed} pos={[-0.672, Y + 1.65, -2.1]} rot={-Math.PI / 2} scale={1.1} />
      <Prop object={pendBed} pos={[-2.3, CEIL, -1.9]} hang />

      {/* The bathroom: a small vase on the bath's broad end, clear of the taps. */}
      <Prop object={vase} pos={[1.305, Y + 0.58, -2.9]} scale={0.42} />

      {/* The college room. */}
      <MapTop pos={[COLLEGE.table.x, Y + 0.784, COLLEGE.table.z]} size={[COLLEGE.table.w - 0.08, COLLEGE.table.d - 0.08]} />
      <Globe pos={[COLLEGE.globe.x, Y + 0.93, COLLEGE.globe.z]} radius={0.22} />
      <Mirror
        anim={anim}
        pos={[COLLEGE.mirror.x, Y + COLLEGE.mirror.foot + COLLEGE.mirror.h / 2, COLLEGE.mirror.z - 0.0335]}
        size={[COLLEGE.mirror.w, COLLEGE.mirror.h]}
        rotY={Math.PI}
      />
      <Prop object={compass} pos={[2.62, Y + 0.784, -2.2]} rot={0.4} scale={0.9} />
      <Prop object={paper} pos={[3.6, Y + 0.784, -2.74]} rot={0.2} scale={0.9} />
      <Prop object={mapBook} pos={[3.42, Y + 0.784, -2.22]} rot={-0.4} scale={0.8} />
      <PipeLamp anim={anim} pos={[2.6, Y + 0.784, -2.7]} rot={0.6} />
      <Rug pos={[3.18, Y + 0.003, -2.3]} size={[2.0, 1.6]} seedRot={0} />
      <group position={[2.04, Y, -2.1]} rotation-y={Math.PI / 2}>
        <Bookcase spec={MAP_SHELF} anim={anim}>
          <primitive object={shelfBust} position={[0.55, 0.3 + 0.46 * 2 + 0.015, -0.16]} rotation-y={0.5} scale={0.8} />
          <primitive object={shelfVase} position={[-0.55, 0.3 + 0.46 + 0.015, -0.17]} scale={0.55} />
        </Bookcase>
      </group>
      <Prop object={pendMap} pos={[COLLEGE.table.x, CEIL, COLLEGE.table.z]} hang />

      {/* The hall: a reading corner under the roof, a desk with the window. */}
      <Rug pos={[-0.6, Y + 0.003, 4.7]} size={[4.2, 2.6]} seedRot={0} />
      <Prop object={sofa} pos={[-0.6, Y, 3.85]} rot={0} />
      <Prop object={pillows} pos={[-1.15, Y + 0.4, 3.85]} rot={0.3} />
      <Prop object={armA} pos={[-2.5, Y, 5.1]} rot={0.9} scale={0.95} />
      <Prop object={armB} pos={[1.0, Y, 5.25]} rot={-0.9} scale={0.95} />
      <PipeLamp anim={anim} pos={[1.35, Y + table, 3.9]} rot={0.5} />
      <Prop object={sideTable} pos={[1.35, Y, 3.9]} />
      {/* The desk stands clear of the window wall; the laptop faces the chair. */}
      <Prop object={deskUp} pos={[-4.0, Y, 4.2]} rot={Math.PI / 2} scale={0.95} />
      <Prop object={chairUp} pos={[-3.2, Y, 4.2]} rot={-Math.PI / 2} scale={0.92} />
      <Prop object={laptop} pos={[-3.95, Y + DESK_UP, 4.2]} rot={Math.PI / 2 + 0.1} />
      <Prop object={photoB} pos={[-4.2, Y + DESK_UP, 3.5]} rot={Math.PI / 2 + 0.3} scale={0.8} />
      {/* Its back to the partition, between the bathroom and college room doors. */}
      <Prop object={clock} pos={[1.55, Y, -0.098]} rot={0} />
      <Prop object={frameHall} pos={[3.85, Y + 1.5, -0.348]} rot={0} scale={1.0} />
      <Prop object={plantHall} pos={[-4.0, Y, 6.1]} scale={1.15} rot={0.4} />
      <Prop object={plantHall2} pos={[2.95, Y, 6.15]} scale={1.1} rot={2.0} />
      <group position={[-4.11, Y, 1.05]} rotation-y={Math.PI / 2}>
        <Bookcase spec={LIBRARY} anim={anim}>
          <primitive object={shelfPlant} position={[0.9, 0.32 + 0.015, -0.17]} scale={0.8} />
        </Bookcase>
      </group>
      {/* Between two beams, over the low table, with head room under its blades. */}
      <Fan anim={anim} pos={[-0.6, CEIL, 5.05]} />

      {/* The balcony: the table set turned along the rail, clear of the door. */}
      <Prop object={bistro} pos={[-2.3, Y, 7.42]} rot={Math.PI / 2} scale={0.95} />
      <Prop object={can} pos={[3.35, Y, 7.75]} rot={0.5} />
      <Prop object={plantBalA} pos={[-4.1, Y + planterTop - 0.05, 7.65]} scale={1.3} />
      <Prop object={plantBalB} pos={[4.1, Y + planterTop - 0.05, 7.65]} scale={1.3} rot={1.1} />
    </group>
  );
});
