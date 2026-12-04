import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DOORWAY, TERRACE, WING, type Vec3 } from "./stage";
import { beamMat, brassMat, ceilingMat, frameMat, glassMat, trimMat, useSurfaces, worldBox } from "./Room";
import { useMaterials as useDeckMaterials } from "./Loft";
import { tagCut } from "./reveal";
import { Fan, heightOf, PipeLamp, Prop, Rug, useCopy } from "./Upstairs";
import { Bookcase, type CaseSpec } from "./Library";
import { SteamAt } from "./Ambient";
import { Gallery } from "./Gallery";
import type { Anim } from "./anim";

/*
 * The commons: the great room the building gained through the study's east
 * wall.
 *
 * Ten metres by ten, as high as the study, with its own windows on the north
 * and a glass wall on the south that opens onto a deck. Round the room, in the
 * places a person would put them:
 *
 *   north-west   the chalkboard, and a second desk under the first window
 *   west wall    the gallery: three frames painted from the student's own record
 *   south-west   a kitchen: counter, tea things, an island with stools
 *   the middle   a sofa turned to the fire, a rug, a low table
 *   east wall    the hearth (with a fire that burns), a bookcase, the record cabinet
 *   north-east   the reader's chair, with the cat on the rug
 *
 * The shell shares the study's materials, so day and night swing both
 * together; everything here is merged into a few draws.
 */

const H = WING.height;
const T = 0.2;
const bx = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cut = tagCut;

/** The commons' windows on the north wall, and the door bay in the glass. */
const WINDOWS = { xs: [8.6, 12.4], width: 2.4, sill: 0.9, top: 3.3 };
const GLASS = { x0: 5.3, width: 8.8, cols: 8, door: 5 };
const doorBay = () => {
  const dx = GLASS.width / GLASS.cols;
  return { l: GLASS.x0 + dx * GLASS.door, r: GLASS.x0 + dx * (GLASS.door + 1), c: GLASS.x0 + dx * (GLASS.door + 0.5) };
};

/* ------------------------------------------------------------- materials -- */

const stone = new THREE.MeshStandardMaterial({ color: "#2d2f36", roughness: 0.92, envMapIntensity: 0.3 });
const slab = new THREE.MeshStandardMaterial({ color: "#1d1e24", roughness: 0.85, envMapIntensity: 0.3 });
const cabinet = new THREE.MeshStandardMaterial({ color: "#3a2f26", roughness: 0.62, envMapIntensity: 0.4 });
const marble = new THREE.MeshStandardMaterial({ color: "#c9ccd4", roughness: 0.28, envMapIntensity: 0.7 });
const oak = new THREE.MeshStandardMaterial({ color: "#6f5238", roughness: 0.6, envMapIntensity: 0.45 });
const soot = new THREE.MeshStandardMaterial({ color: "#09090b", roughness: 1 });
const seam = new THREE.MeshStandardMaterial({ color: "#241a12", roughness: 1 });
const ceramic = new THREE.MeshStandardMaterial({ color: "#e8e3d8", roughness: 0.3 });
const glaze = new THREE.MeshStandardMaterial({ color: "#3d5aa8", roughness: 0.25 });
const log = new THREE.MeshStandardMaterial({ color: "#2a1d14", roughness: 1, emissive: new THREE.Color("#ff5a14"), emissiveIntensity: 0 });

/** Night and day colours, by material. */
const TONES: Array<[THREE.Material & { color: THREE.Color }, string, string]> = [
  [stone, "#2d2f36", "#cbc5ba"],
  [slab, "#1d1e24", "#a29c91"],
  [cabinet, "#3a2f26", "#b39674"],
  [marble, "#3b3e47", "#f2f0ea"],
  [oak, "#4c3a29", "#b8966c"],
];
const TONE_PAIRS = TONES.map(([m, a, b]) => [m, new THREE.Color(a), new THREE.Color(b)] as const);

/* ------------------------------------------------------------------ shell -- */

function buildShell() {
  const back = WING.back;
  const front = WING.front;
  const bz = back - T / 2;
  const fz = front + T / 2;
  const xa = WING.x0 - T; // the study's wall face
  const xb = WING.x1 + T;
  const walls: THREE.BufferGeometry[] = [];

  // North wall, with a window at each of WINDOWS.xs.
  const seg = (x0: number, x1: number) => walls.push(cut(worldBox(x1 - x0, H, T, (x0 + x1) / 2, H / 2, bz), "back"));
  let x = xa;
  for (const cx of WINDOWS.xs) {
    const w = WINDOWS.width;
    seg(x, cx - w / 2);
    walls.push(
      cut(worldBox(w, WINDOWS.sill, T, cx, WINDOWS.sill / 2, bz), "back"),
      cut(worldBox(w, H - WINDOWS.top, T, cx, (H + WINDOWS.top) / 2, bz), "back"),
    );
    x = cx + w / 2;
  }
  seg(x, xb);

  // East wall.
  walls.push(cut(worldBox(T, H, front - back + T * 2, WING.x1 + T / 2, H / 2, (front + back) / 2), "right"));

  // South wall: two piers, a head over the glass, and a kick under it.
  const door = doorBay();
  const gx1 = GLASS.x0 + GLASS.width;
  walls.push(
    cut(worldBox(GLASS.x0 - xa, H, T, (xa + GLASS.x0) / 2, H / 2, fz), "front"),
    cut(worldBox(xb - gx1, H, T, (gx1 + xb) / 2, H / 2, fz), "front"),
    cut(worldBox(GLASS.width, H - 4.0, T, GLASS.x0 + GLASS.width / 2, (H + 4.0) / 2, fz), "front"),
    cut(worldBox(door.l - GLASS.x0, 0.35, T, (GLASS.x0 + door.l) / 2, 0.175, fz), "front"),
    cut(worldBox(gx1 - door.r, 0.35, T, (door.r + gx1) / 2, 0.175, fz), "front"),
  );

  // Window frames and glass, as the study's.
  const frames: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  const f = 0.07;
  const d = 0.12;
  const wz = back - 0.1;
  const wh = WINDOWS.top - WINDOWS.sill;
  const wy = (WINDOWS.top + WINDOWS.sill) / 2;
  for (const cx of WINDOWS.xs) {
    const w = WINDOWS.width;
    frames.push(
      bx(w, f, d, cx, WINDOWS.top - f / 2, wz),
      bx(w, f, d, cx, WINDOWS.sill + f / 2, wz),
      bx(f, wh, d, cx - w / 2 + f / 2, wy, wz),
      bx(f, wh, d, cx + w / 2 - f / 2, wy, wz),
      bx(0.045, wh, d * 0.8, cx - w / 6, wy, wz),
      bx(0.045, wh, d * 0.8, cx + w / 6, wy, wz),
      bx(w, 0.045, d * 0.8, cx, WINDOWS.sill + wh * 0.68, wz),
      bx(w + 0.2, 0.05, 0.3, cx, WINDOWS.sill - 0.025, back + 0.08),
    );
    panes.push(new THREE.PlaneGeometry(w, wh).translate(cx, wy, back - 0.12));
  }

  // The steel and glass wall on the south side.
  const gframe: THREE.BufferGeometry[] = [];
  const dx = GLASS.width / GLASS.cols;
  const top = 4.0;
  const kick = 0.35;
  const gz = front - 0.03;
  for (let k = 0; k <= GLASS.cols; k++) {
    const jamb = k === GLASS.door || k === GLASS.door + 1;
    const y0 = jamb ? 0 : kick;
    gframe.push(bx(0.05, top - y0, 0.09, GLASS.x0 + k * dx, (top + y0) / 2, gz));
  }
  const rail = (y: number, xa2: number, xb2: number) => gframe.push(bx(xb2 - xa2, 0.05, 0.09, (xa2 + xb2) / 2, y, gz));
  for (const y of [1.15, 3.15, kick + 0.03]) {
    rail(y, GLASS.x0, door.l);
    rail(y, door.r, gx1);
  }
  rail(2.3, GLASS.x0, gx1);
  rail(top - 0.03, GLASS.x0, gx1);
  const gglass = [
    new THREE.PlaneGeometry(GLASS.width, top - kick).translate(GLASS.x0 + GLASS.width / 2, (top + kick) / 2, front - 0.02),
    new THREE.PlaneGeometry(dx, 2.28).translate(door.c, 1.16, front - 0.02),
  ];
  const handle = mergeGeometries([
    new THREE.CylinderGeometry(0.012, 0.012, 0.36, 10).translate(door.l + 0.14, 1.05, front - 0.09),
    new THREE.CylinderGeometry(0.012, 0.012, 0.36, 10).translate(door.l + 0.14, 1.05, front + 0.03),
    new THREE.CylinderGeometry(0.011, 0.011, 0.12, 10).rotateX(Math.PI / 2).translate(door.l + 0.14, 1.2, front - 0.03),
  ]);

  // The trim round the opening from the study, on this side.
  const trim = mergeGeometries([
    bx(0.06, DOORWAY.height + 0.08, 0.06, WING.x0 + 0.03, (DOORWAY.height + 0.08) / 2, DOORWAY.z0 - 0.03),
    bx(0.06, DOORWAY.height + 0.08, 0.06, WING.x0 + 0.03, (DOORWAY.height + 0.08) / 2, DOORWAY.z1 + 0.03),
    bx(0.06, 0.06, DOORWAY.z1 - DOORWAY.z0 + 0.12, WING.x0 + 0.03, DOORWAY.height + 0.05, (DOORWAY.z0 + DOORWAY.z1) / 2),
  ]);

  // Ceiling, and the beams across it, lined up with the study's.
  const width = WING.x1 - xa;
  const cx = (xa + WING.x1) / 2;
  const ceiling = new THREE.PlaneGeometry(width, front - back).rotateX(Math.PI / 2).translate(cx, H, (front + back) / 2);
  const beams: THREE.BufferGeometry[] = [];
  for (const z of [-2.6, -0.9, 0.8, 2.5, 4.2, 5.9]) {
    beams.push(bx(width, 0.26, 0.14, cx, H - 0.13, z), bx(width, 0.03, 0.32, cx, H - 0.275, z));
  }

  // The floor, its boards scaled to match the study's.
  const floor = new THREE.PlaneGeometry(width, front - back);
  const uv = floor.attributes.uv;
  const k = width / 9;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * k);
  floor.rotateX(-Math.PI / 2).translate(cx, 0, (front + back) / 2);

  return {
    walls: mergeGeometries(walls),
    frames: cut(mergeGeometries(frames), "back"),
    panes: cut(mergeGeometries(panes), "back"),
    gframe: cut(mergeGeometries(gframe), "front"),
    gglass: cut(mergeGeometries(gglass), "front"),
    handle: cut(handle, "front"),
    trim: cut(trim, "right"),
    ceiling: cut(ceiling, "top"),
    beams: cut(mergeGeometries(beams), "top"),
    floor,
    cx,
  };
}

/** The deck outside the glass, its rail, and the steps down to the lawn. */
function buildDeck() {
  const { z0, z1 } = TERRACE;
  const x0 = WING.x0 + 0.15;
  const x1 = WING.x1 + 0.25;
  const len = z1 - z0;
  const zc = (z0 + z1) / 2;
  const door = doorBay();
  const w = x1 - x0;
  const deck = worldBox(w, 0.12, len, (x0 + x1) / 2, -0.06, zc, 0.5);
  const plinth = bx(
    x1 - WING.x0 + 0.3,
    0.4,
    WING.front - WING.back + T + len + 0.1,
    (WING.x0 - 0.15 + x1) / 2,
    -0.32,
    (WING.back - T + z1 + 0.1) / 2,
  );
  const steps = mergeGeometries([bx(1.7, 0.1, 0.42, door.c, -0.15, z1 + 0.19), bx(1.9, 0.1, 0.42, door.c, -0.25, z1 + 0.6)]);
  const posts: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  const tops: THREE.BufferGeometry[] = [];
  const cyl = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 10);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    const m = a.clone().add(b).multiplyScalar(0.5);
    return g.translate(m.x, m.y, m.z);
  };
  const pane = (a: THREE.Vector3, b: THREE.Vector3) => {
    const g = new THREE.PlaneGeometry(a.distanceTo(b), 0.87);
    const ang = Math.atan2(b.x - a.x, b.z - a.z);
    g.rotateY(ang - Math.PI / 2);
    const m = a.clone().add(b).multiplyScalar(0.5);
    return g.translate(m.x, 0.505, m.z);
  };
  const runs: Array<[THREE.Vector3, THREE.Vector3]> = [
    [new THREE.Vector3(x0, 0, z1 - 0.06), new THREE.Vector3(door.c - 1.0, 0, z1 - 0.06)],
    [new THREE.Vector3(door.c + 1.0, 0, z1 - 0.06), new THREE.Vector3(x1, 0, z1 - 0.06)],
    [new THREE.Vector3(x1, 0, z1 - 0.06), new THREE.Vector3(x1, 0, z0 + 0.1)],
  ];
  for (const [a, b] of runs) {
    const n = Math.max(1, Math.round(a.distanceTo(b) / 1.5));
    // Each pane stops 3 cm short of its posts.
    const gap = 0.03 / (a.distanceTo(b) / n);
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      posts.push(bx(0.05, 1.0, 0.05, p.x, 0.5, p.z));
      if (i < n) {
        const q = a.clone().lerp(b, (i + 1) / n);
        panes.push(pane(p.clone().lerp(q, gap), q.clone().lerp(p, gap)));
      }
    }
    tops.push(cyl(a.clone().setY(1.0), b.clone().setY(1.0), 0.024));
  }
  return {
    deck,
    plinth,
    steps,
    posts: mergeGeometries(posts),
    tops: mergeGeometries(tops),
    panes: mergeGeometries(panes),
  };
}

/* ----------------------------------------------------------------- hearth -- */

export const FLAME_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
export const FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAmount;
  varying vec2 vUv;
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  void main() {
    vec2 p = vUv;
    float x = p.x - 0.5;
    float body = 0.0;
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      float cx = (fi - 1.5) * 0.2 + 0.05 * sin(uTime * (1.7 + fi * 0.6) + fi * 3.0);
      float h = 0.5 + 0.4 * vnoise(vec2(fi * 7.0, uTime * 2.2));
      float w = mix(0.15, 0.0, smoothstep(0.0, h, p.y));
      float d = abs(x - cx - 0.07 * sin(p.y * 9.0 - uTime * 6.0 + fi * 2.0) * p.y);
      body = max(body, smoothstep(w, w * 0.15, d) * (1.0 - smoothstep(h * 0.6, h, p.y)));
    }
    float flick = 0.78 + 0.22 * vnoise(vec2(p.y * 9.0 - uTime * 7.5, x * 6.0));
    float core = smoothstep(0.5, 1.0, body);
    vec3 col = mix(vec3(1.0, 0.32, 0.05), vec3(1.0, 0.82, 0.4), core);
    col = mix(col, vec3(1.0, 0.96, 0.78), core * core);
    float a = body * flick * uAmount;
    if (a < 0.01) discard;
    gl_FragColor = vec4(col * 1.25, a);
  }
`;

/** The hearth: breast, firebox, mantel; a fire that burns, and the light it throws. */
function Hearth({ anim }: { anim: Anim }) {
  const { z, w } = { z: 1.6, w: 2.9 };
  const geo = useMemo(() => {
    const x1 = WING.x1;
    const depth = 0.55;
    const open = { z0: 0.95, z1: 2.25, y1: 0.98 };
    const breast = mergeGeometries([
      bx(depth, H, open.z0 - (z - w / 2), x1 - depth / 2, H / 2, (z - w / 2 + open.z0) / 2),
      bx(depth, H, z + w / 2 - open.z1, x1 - depth / 2, H / 2, (open.z1 + z + w / 2) / 2),
      bx(depth, H - open.y1, open.z1 - open.z0, x1 - depth / 2, (H + open.y1) / 2, (open.z0 + open.z1) / 2),
      bx(depth, 0.12, open.z1 - open.z0, x1 - depth / 2, 0.06, (open.z0 + open.z1) / 2),
    ]);
    const sootBack = bx(0.02, open.y1 - 0.12, open.z1 - open.z0, x1 - 0.01, (open.y1 + 0.12) / 2, (open.z0 + open.z1) / 2);
    const hearth = bx(0.62, 0.05, w + 0.4, x1 - depth - 0.31, 0.025, z);
    const mantel = bx(0.72, 0.08, w + 0.3, x1 - 0.36, 1.26, z);
    const logs = mergeGeometries([
      new THREE.CylinderGeometry(0.07, 0.075, 1.0, 10).rotateX(Math.PI / 2).translate(x1 - 0.22, 0.2, z - 0.06),
      new THREE.CylinderGeometry(0.06, 0.065, 0.95, 10).rotateX(Math.PI / 2).rotateY(0.08).translate(x1 - 0.3, 0.3, z + 0.1),
      new THREE.CylinderGeometry(0.05, 0.055, 0.9, 10).rotateX(Math.PI / 2).rotateY(-0.05).translate(x1 - 0.24, 0.38, z - 0.02),
    ]);
    return { breast: cut(breast, "right"), sootBack, hearth, mantel, logs };
  }, [z, w]);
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
  const light = useRef<THREE.PointLight>(null);
  const fx = WING.x1 - 0.32;
  const mirror = useCopy("ornate_mirror_01");
  const vase = useCopy("ceramic_vase_02");
  const frameA = useCopy("standing_picture_frame_01");
  const frameB = useCopy("standing_picture_frame_02");
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const on = anim.fire * THREE.MathUtils.smoothstep(anim.scan, 1, 3);
    flame.uniforms.uTime.value = t;
    flame.uniforms.uAmount.value = on;
    log.emissiveIntensity = anim.fire * (0.9 + 0.25 * Math.sin(t * 5.3) + 0.12 * Math.sin(t * 11.7));
    if (light.current) {
      light.current.intensity = anim.fire * (8 + 2 * Math.sin(t * 13) + 0.9 * Math.sin(t * 7.3 + 1) + 0.6 * Math.sin(t * 23));
    }
  });
  return (
    <group>
      <mesh geometry={geo.breast} material={stone} />
      <mesh geometry={geo.sootBack} material={soot} userData={{ pfNoCast: true }} />
      <mesh geometry={geo.hearth} material={slab} />
      <mesh geometry={geo.mantel} material={cabinet} />
      <mesh geometry={geo.logs} material={log} />
      {/* The fire: two planes crossed in the firebox, drawn additively. */}
      <mesh material={flame} position={[fx, 0.6, z]} rotation-y={-Math.PI / 2} userData={{ pfSkip: true }} renderOrder={4}>
        <planeGeometry args={[1.0, 0.74]} />
      </mesh>
      <mesh material={flame} position={[fx, 0.56, z]} rotation-y={-Math.PI / 2 + 0.75} userData={{ pfSkip: true }} renderOrder={4}>
        <planeGeometry args={[0.7, 0.66]} />
      </mesh>
      <pointLight ref={light} position={[WING.x1 - 0.9, 0.55, z]} color="#ff8a3a" intensity={0} distance={9} decay={2} />
      <Prop object={mirror} pos={[WING.x1 - 0.57, 2.0, z]} rot={-Math.PI / 2} scale={1.05} />
      <Prop object={vase} pos={[WING.x1 - 0.36, 1.3, z - 0.95]} scale={0.9} />
      <Prop object={frameA} pos={[WING.x1 - 0.36, 1.3, z + 0.55]} rot={-Math.PI / 2 - 0.2} scale={1.1} />
      <Prop object={frameB} pos={[WING.x1 - 0.36, 1.3, z + 0.95]} rot={-Math.PI / 2 + 0.25} scale={1.0} />
    </group>
  );
}

/* ---------------------------------------------------------------- kitchen -- */

/** A turned vessel: a lathe profile as [radius, height] pairs. */
const lathe = (profile: Array<[number, number]>, seg = 24) =>
  new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), seg);

const CUP: Array<[number, number]> = [[0, 0], [0.03, 0], [0.036, 0.004], [0.04, 0.085], [0.036, 0.085], [0.033, 0.01], [0, 0.01]];
const POT: Array<[number, number]> = [[0, 0], [0.055, 0], [0.085, 0.03], [0.09, 0.085], [0.06, 0.13], [0.032, 0.14], [0.03, 0.155], [0.0, 0.16]];
const KETTLE: Array<[number, number]> = [[0, 0], [0.09, 0], [0.11, 0.05], [0.1, 0.16], [0.06, 0.21], [0.035, 0.235], [0, 0.24]];

function Kitchen({ anim }: { anim: Anim }) {
  const deck = useDeckMaterials();
  const geo = useMemo(() => {
    const wx = WING.x0;
    // Base cabinets along the west wall, south of the opening.
    const carcass = [bx(0.7, 0.86, 3.1, wx + 0.35, 0.43, 4.75)];
    const island = [bx(1.9, 0.86, 0.9, 7.4, 0.43, 4.6)];
    const tops = [bx(0.76, 0.04, 3.14, wx + 0.38, 0.88, 4.75), bx(2.0, 0.05, 1.0, 7.4, 0.885, 4.6), bx(0.02, 0.5, 3.1, wx + 0.01, 1.15, 4.75)];
    const seams: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= 5; i++) seams.push(bx(0.004, 0.66, 0.01, wx + 0.702, 0.45, 3.28 + i * 0.6));
    for (let i = 0; i <= 3; i++) seams.push(bx(0.01, 0.66, 0.004, 6.45 + i * 0.63, 0.45, 5.052));
    // Open shelves above, and the strip of light under the lower one.
    const shelves = [bx(0.26, 0.035, 3.0, wx + 0.13, 1.55, 4.75), bx(0.26, 0.035, 3.0, wx + 0.13, 1.95, 4.75)];
    const strip = bx(0.02, 0.012, 2.9, wx + 0.24, 1.53, 4.75);
    // Stools at the island: a seat, four legs, a ring for the feet.
    const stools: THREE.BufferGeometry[] = [];
    for (const x of [6.75, 7.4, 8.05]) {
      stools.push(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 20).translate(x, 0.66, 5.4));
      for (const [dx, dz] of [[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]]) {
        stools.push(new THREE.CylinderGeometry(0.012, 0.012, 0.64, 6).translate(x + dx, 0.32, 5.4 + dz));
      }
      stools.push(new THREE.TorusGeometry(0.13, 0.008, 6, 18).rotateX(Math.PI / 2).translate(x, 0.25, 5.4));
    }
    return {
      carcass: mergeGeometries([...carcass, ...island]),
      tops: mergeGeometries(tops),
      seams: mergeGeometries(seams),
      shelves: mergeGeometries(shelves),
      strip,
      stools: mergeGeometries(stools),
      cup: lathe(CUP),
      pot: mergeGeometries([
        lathe(POT),
        new THREE.CylinderGeometry(0.009, 0.017, 0.11, 8).rotateZ(-0.95).translate(0.115, 0.095, 0),
        new THREE.TorusGeometry(0.045, 0.007, 6, 14, Math.PI).rotateZ(Math.PI / 2).translate(-0.078, 0.085, 0),
      ]),
      kettle: lathe(KETTLE),
    };
  }, []);
  const [tx, , tz] = [5.06, 0, 4.36];
  const plant = useCopy("potted_plant_04");
  const plant2 = useCopy("potted_plant_04");
  const vase = useCopy("ceramic_vase_02");
  const steamAt: Vec3 = [tx, 0.9 + 0.09 + 0.14, tz];
  return (
    <group>
      <mesh geometry={geo.carcass} material={cabinet} />
      <mesh geometry={geo.tops} material={marble} />
      <mesh geometry={geo.seams} material={seam} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={geo.shelves} material={oak} />
      <mesh geometry={geo.strip} material={deck.led} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={geo.stools} material={oak} />
      {/* The tea things, on the counter. */}
      <mesh geometry={geo.pot} material={glaze} position={[5.06, 0.905, 4.72]} rotation-y={0.6} />
      <mesh geometry={geo.cup} material={ceramic} position={[tx, 0.905, tz]} rotation-y={-0.4} />
      <mesh geometry={geo.cup} material={ceramic} position={[5.12, 0.905, 4.02]} rotation-y={0.9} />
      <mesh geometry={geo.kettle} material={brassMat} position={[5.02, 0.905, 3.62]} />
      <mesh geometry={geo.cup} material={ceramic} position={[4.9, 1.57, 3.7]} />
      <mesh geometry={geo.cup} material={glaze} position={[4.9, 1.57, 3.9]} rotation-y={0.5} />
      <mesh geometry={geo.cup} material={ceramic} position={[4.9, 1.57, 4.1]} rotation-y={1.4} />
      <Prop object={plant} pos={[4.9, 1.97, 5.55]} scale={1.1} />
      <Prop object={vase} pos={[4.9, 1.97, 4.5]} scale={0.8} />
      <Prop object={plant2} pos={[5.1, 0.905, 6.0]} scale={1.25} rot={0.8} />
      <group userData={{ pfDynamic: true }}>
        <TeaSteam anim={anim} pos={steamAt} />
      </group>
    </group>
  );
}

function TeaSteam({ anim, pos }: { anim: Anim; pos: Vec3 }) {
  return <SteamAt pos={pos} amount={() => anim.tea} width={0.12} height={0.28} />;
}

/* -------------------------------------------------------------- furniture -- */

const CASE: CaseSpec = {
  length: 2.9,
  bays: 3,
  rows: 5,
  rowH: 0.44,
  base: 0.36,
  depth: 0.38,
  seed: 41,
  gaps: [
    [1, 1],
    [3, 0],
    [2, 2],
  ],
};

function Furniture({ anim }: { anim: Anim }) {
  const sofa = useCopy("sofa_02");
  const pillowA = useCopy("throw_pillows_01");
  const sideA = useCopy("side_table_01");
  const sideB = useCopy("side_table_01");
  const deskB = useCopy("metal_office_desk");
  const chairB = useCopy("mid_century_lounge_chair");
  const paper = useCopy("stationery_supplies");
  const binder = useCopy("binder_notebook");
  const deskPlant = useCopy("potted_plant_04");
  const tablePlant = useCopy("potted_plant_04");
  const frame = useCopy("standing_picture_frame_01");
  const plantNE = useCopy("potted_plant_02");
  const plantSE = useCopy("potted_plant_02");
  const plantNW = useCopy("potted_plant_02");
  const sofaStudy = useCopy("sofa_02");
  const pillowStudy = useCopy("throw_pillows_01");
  const plantStudy = useCopy("potted_plant_02");
  const pendant = useCopy("modern_ceiling_lamp_01");
  const pendantB = useCopy("modern_ceiling_lamp_01");
  const pendantC = useCopy("modern_ceiling_lamp_01");
  const framed = useCopy("fancy_picture_frame_01");
  const shelfVase = useCopy("ceramic_vase_02");
  const shelfBust = useCopy("marble_bust_01");
  const shelfPlant = useCopy("potted_plant_04");
  const speakerMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1b1c21", roughness: 0.7 }), []);
  const geo = useMemo(() => {
    // The record cabinet against the east wall, and a speaker at each end.
    const cab = mergeGeometries([bx(0.46, 0.6, 2.1, WING.x1 - 0.26, 0.32, 4.4), bx(0.5, 0.03, 2.16, WING.x1 - 0.26, 0.625, 4.4)]);
    const speakers = mergeGeometries([bx(0.3, 0.46, 0.28, WING.x1 - 0.28, 0.86, 3.5), bx(0.3, 0.46, 0.28, WING.x1 - 0.28, 0.86, 5.3)]);
    // A low table of oak and steel.
    const table = mergeGeometries([
      bx(1.2, 0.045, 0.62, 11.6, 0.4, 1.9),
      bx(0.04, 0.38, 0.04, 11.06, 0.19, 1.65),
      bx(0.04, 0.38, 0.04, 12.14, 0.19, 1.65),
      bx(0.04, 0.38, 0.04, 11.06, 0.19, 2.15),
      bx(0.04, 0.38, 0.04, 12.14, 0.19, 2.15),
    ]);
    return { cab, speakers, table };
  }, []);
  const cupGeo = useMemo(() => lathe(CUP), []);
  const seat = 0.4;
  const side = useMemo(() => heightOf(sideA), [sideA]);
  const pendantTop = WING.height;
  return (
    <group>
      {/* The sofa, turned to the fire, on a rug that runs under everything. */}
      <Rug pos={[11.2, 0.004, 1.9]} size={[5.0, 3.7]} seedRot={0} />
      <Prop object={sofa} pos={[10.1, 0, 1.9]} rot={Math.PI / 2} />
      <Prop object={pillowA} pos={[10.05, seat, 1.35]} rot={Math.PI / 2 + 0.25} />
      <Prop object={sideA} pos={[10.1, 0, 0.35]} />
      <PipeLamp anim={anim} pos={[10.1, side, 0.35]} rot={-0.6} />
      <Prop object={sideB} pos={[10.1, 0, 3.45]} />
      <Prop object={tablePlant} pos={[10.1, side, 3.45]} scale={1.0} />
      <Prop object={frame} pos={[10.28, side, 3.58]} rot={Math.PI / 2 + 0.4} scale={0.85} />
      <mesh geometry={geo.table} material={oak} />
      <mesh geometry={cupGeo} material={ceramic} position={[11.75, 0.425, 1.85]} />
      {/* Back in the study: a sofa where the reader used to sit, and a plant in the chalkboard's corner. */}
      <Prop object={sofaStudy} pos={[-2.25, 0, 0.5]} rot={0.785} />
      <Prop object={pillowStudy} pos={[-2.6, seat, 0.25]} rot={0.785 + 0.3} />
      <Prop object={plantStudy} pos={[3.5, 0, -1.5]} scale={1.2} rot={0.5} />
      {/* A second desk, under the first window. */}
      <Prop object={deskB} pos={[8.6, 0, -2.85]} rot={0} />
      <Prop object={chairB} pos={[8.45, 0, -1.8]} rot={Math.PI + 0.3} scale={0.92} />
      <Prop object={paper} pos={[9.2, 0.79, -3.0]} rot={-0.4} />
      <Prop object={binder} pos={[8.95, 0.79, -2.7]} rot={0.3} />
      <PipeLamp anim={anim} pos={[7.95, 0.79, -3.05]} rot={0.9} />
      <Prop object={deskPlant} pos={[9.45, 0.79, -3.1]} scale={1.1} />
      {/* The bookcase along the east wall, and the cabinet with the sound. */}
      <group position={[WING.x1 - 0.06 - 0.38, 0, -1.9]} rotation-y={-Math.PI / 2}>
        <Bookcase spec={CASE} anim={anim}>
          <primitive object={shelfBust} position={[-0.9, 0.36 + 0.44 + 0.015, -0.16]} rotation-y={0.4} scale={0.85} />
          <primitive object={shelfVase} position={[0.05, 0.36 + 0.88 + 0.015, -0.17]} scale={0.6} />
          <primitive object={shelfPlant} position={[0.95, 0.36 + 0.44 * 2 + 0.44 + 0.015, -0.17]} scale={0.8} />
        </Bookcase>
      </group>
      <mesh geometry={geo.cab} material={cabinet} />
      <mesh geometry={geo.speakers} material={speakerMat} />
      <Prop object={framed} pos={[WING.x1 - 0.02, 1.4, 4.4]} rot={-Math.PI / 2} scale={1.5} />
      {/* Plants in the corners, a fan and pendants overhead. */}
      <Prop object={plantNE} pos={[13.85, 0, -3.05]} scale={1.25} rot={0.4} />
      <Prop object={plantSE} pos={[14.0, 0, 6.05]} scale={1.3} rot={2.2} />
      <Prop object={plantNW} pos={[5.1, 0, -3.15]} scale={1.1} rot={1.2} />
      <Fan anim={anim} pos={[8.3, pendantTop, 1.0]} />
      <Prop object={pendant} pos={[11.2, pendantTop, 1.9]} hang />
      <Prop object={pendantB} pos={[7.0, pendantTop, 4.6]} hang />
      <Prop object={pendantC} pos={[7.9, pendantTop, 4.6]} hang />
    </group>
  );
}

/* ------------------------------------------------------------------ lights -- */

function Lights({ anim }: { anim: Anim }) {
  const room = useRef<THREE.PointLight>(null);
  useFrame(() => {
    const night = 1 - anim.day;
    if (room.current) room.current.intensity = anim.hang * (2.2 + night * 11);
  });
  return (
    <>
      <pointLight ref={room} position={[8.6, 3.4, 2.6]} color="#ffbf85" intensity={0} distance={16} decay={2} />
    </>
  );
}

/* -------------------------------------------------------------------- wing -- */

export const Wing = memo(function Wing({ anim }: { anim: Anim }) {
  const { floor, plaster, paint } = useSurfaces();
  const deck = useDeckMaterials();
  const shell = useMemo(buildShell, []);
  const outside = useMemo(buildDeck, []);
  const nightWalls = useRef<THREE.Mesh>(null);
  const dayWalls = useRef<THREE.Mesh>(null);
  const toned = useRef(-1);
  useFrame(() => {
    const day = anim.day;
    if (nightWalls.current) nightWalls.current.visible = day < 0.5;
    if (dayWalls.current) dayWalls.current.visible = day >= 0.5;
    if (Math.abs(toned.current - day) > 0.001) {
      toned.current = day;
      for (const [m, a, b] of TONE_PAIRS) m.color.lerpColors(a, b, day);
    }
  });
  return (
    <group userData={{ pfEdges: true }}>
      <mesh ref={nightWalls} geometry={shell.walls} material={plaster} />
      <mesh ref={dayWalls} geometry={shell.walls} material={paint} userData={{ pfNoTwin: true }} />
      <mesh geometry={shell.floor} material={floor} />
      <mesh geometry={shell.ceiling} material={ceilingMat} userData={{ pfNoCast: true }} />
      <mesh geometry={shell.beams} material={beamMat} />
      <mesh geometry={shell.frames} material={frameMat} />
      <mesh geometry={shell.panes} material={glassMat} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={shell.gframe} material={frameMat} />
      <mesh geometry={shell.gglass} material={glassMat} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <mesh geometry={shell.handle} material={brassMat} />
      <mesh geometry={shell.trim} material={trimMat} />
      <mesh geometry={outside.deck} material={deck.terrace} />
      <mesh geometry={outside.plinth} material={deck.concrete} />
      <mesh geometry={outside.steps} material={deck.concrete} />
      <mesh geometry={outside.posts} material={frameMat} />
      <mesh geometry={outside.tops} material={frameMat} />
      <mesh geometry={outside.panes} material={glassMat} userData={{ pfNoCast: true, pfNoTwin: true }} />
      <Hearth anim={anim} />
      <Kitchen anim={anim} />
      <Furniture anim={anim} />
      <Gallery anim={anim} />
      <Lights anim={anim} />
    </group>
  );
});
