import * as THREE from "three";
import { LOFT, PORTRAIT_HOME, ROOM, STAIR, STAIR2, TERRACE, UPPER, VIEWS, type Vec3 } from "./stage";
import { FLOOR_Y, GROUND, LOFT_WALK, RADIUS, SOLIDS_BY_LAYER, surfaceAt, UPPER_WALK, type Rect } from "./layout";
import { footstep } from "./audio";

/*
 * Free exploration: turning the building, walking through it, and the three
 * places the camera can be sent (the study, upstairs, the terrace).
 *
 * The camera rig reads this every frame. Orbit and walking never touch React:
 * pointer and key handlers write here, the rig eases toward it, so dragging
 * costs no render. An orbit is a yaw and pitch about a pivot at a distance;
 * an area is a preset of the four, plus an optional path to fly along (up the
 * stair, rather than through the floor).
 */

export type Area = "study" | "loft" | "upper" | "terrace" | "commons" | "roof" | "outside" | "garden" | "pond";

type Preset = { yaw: number; pitch: number; dist: number; pivot: Vec3; fov: number; via?: Vec3[]; viaTarget?: Vec3[] };

/** Eye height above whatever floor is underfoot. */
export const EYE = 1.62;

/** Spherical parameters of a camera and its aim. */
function fromShot(pos: Vec3, target: Vec3) {
  const d = new THREE.Vector3(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2]);
  const dist = d.length();
  return { yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y / dist), dist };
}

const home = fromShot(VIEWS.home.pos, VIEWS.home.target);
const homePortrait = fromShot(PORTRAIT_HOME.pos, PORTRAIT_HOME.target);

const stairMid = (t: number): Vec3 => [
  (STAIR.x0 + STAIR.x1) / 2,
  1.55 + STAIR.rise * t,
  STAIR.z0 + (STAIR.z1 - STAIR.z0) * t,
];

export const PRESETS: Record<Area, Preset> = {
  study: { ...home, pivot: [...VIEWS.home.target] as Vec3, fov: VIEWS.home.fov ?? 57 },
  // Upstairs: on the deck by the stair head, looking across the loft.
  loft: {
    yaw: 2.35,
    pitch: 0.02,
    dist: 4.6,
    pivot: [0.6, 3.55, 4.6],
    fov: 62,
    via: [stairMid(0.0), stairMid(0.3), stairMid(0.62), stairMid(0.92)],
    viaTarget: [
      [-3.9, 1.9, 2.0],
      [-3.9, 2.6, 3.6],
      [-3.4, 3.4, 4.6],
      [-2.4, 3.5, 4.8],
    ],
  },
  // The commons: through the opening in the east wall, then the whole great room.
  commons: {
    yaw: -0.76,
    pitch: 0.155,
    dist: 5.85,
    pivot: [10.0, 1.3, 1.2],
    fov: 58,
    via: [[2.6, 1.6, 1.7], [4.6, 1.6, 1.55], [6.6, 1.65, 1.6]],
    viaTarget: [[5.5, 1.4, 1.55], [8.5, 1.4, 1.6], [10.5, 1.3, 1.6]],
  },
  // The terrace: at the rail, the whole sky ahead.
  terrace: { yaw: 0.55, pitch: 0.06, dist: 5.2, pivot: [0.4, 1.5, TERRACE.z0 + 0.4], fov: 58 },
  // Upstairs: up the second flight, then the hall, with the bedrooms along the far wall.
  upper: {
    yaw: 0.2,
    pitch: 0.04,
    dist: 6.0,
    pivot: [-1.0, 6.2, 0.6],
    fov: 60,
    via: [[2.6, 3.3, 6.4], [3.9, 3.5, 5.5], [3.95, 4.45, 3.9], [3.9, 5.6, 2.3]],
    viaTarget: [[3.9, 3.5, 4.5], [3.9, 4.2, 3.5], [3.4, 5.4, 2.0], [1.0, 5.9, 1.0]],
  },
  // The roof terrace over the commons, seen from its south-west corner.
  roof: { yaw: -0.5, pitch: 0.12, dist: 7.5, pivot: [10.0, 5.6, 1.5], fov: 58 },
  // The whole house, from the lawn: far enough that it closes up.
  outside: { yaw: 0.62, pitch: 0.2, dist: 34, pivot: [4.5, 3.0, 2.0], fov: 38 },
  // The front garden from near the gate, and the pond from its far bank.
  garden: { yaw: 0.15, pitch: 0.12, dist: 17, pivot: [2.0, 1.8, 12.0], fov: 50 },
  pond: { yaw: 3.35, pitch: 0.12, dist: 4.6, pivot: [8.0, 1.3, -8.8], fov: 58 },
};

export const explore = {
  area: "study" as Area,
  /** Bumped on each area change, so the rig knows to start a flight. */
  areaSerial: 0,
  yaw: home.yaw,
  pitch: home.pitch,
  dist: home.dist,
  pivot: new THREE.Vector3(...VIEWS.home.target),
  fov: VIEWS.home.fov ?? 57,
  // Fling: angular velocity after a release, radians per second.
  yawV: 0,
  pitchV: 0,
  dragging: false,
  /** True from a drag until the next press: a drag's release is not a click. */
  moved: false,
  keys: new Set<string>(),
  /** Reduced motion: no head bob, no lean. */
  calm: false,
  /** What the walker would use right now (the crosshair's object), for the map and the prompt. */
  target: null as string | null,
  /** The pointer is over something clickable (a click then uses it, not captures). */
  aimed: false,
  /** The mouse is captured by the canvas: it looks, and the crosshair aims. */
  locked: false,
  /** Touch stick, each axis -1..1 (up is negative y); `run` is the run button. */
  stick: { x: 0, y: 0, run: false },
  /** One-shot presses, consumed by whoever handles them. */
  actions: { jump: false, interact: false },
  walk: {
    x: 0.9,
    z: 5.3,
    y: 0,
    yaw: Math.PI,
    pitch: 0,
    layer: 0,
    vx: 0,
    vz: 0,
    /** Height above the floor in a hop, and its vertical speed. */
    hop: 0,
    hopV: 0,
    grounded: true,
    /** 0..1 eased: how far into a run, and into a crouch. */
    sprint: 0,
    crouch: 0,
    /** Stride phase (a footfall every pi), and the bob and dip worked from it. */
    phase: 0,
    bobAmp: 0,
    land: 0,
    roll: 0,
  },
};

export function setPortrait(portrait: boolean) {
  const s = portrait ? homePortrait : home;
  PRESETS.study.yaw = s.yaw;
  PRESETS.study.pitch = s.pitch;
  PRESETS.study.dist = s.dist;
  PRESETS.study.pivot = [...(portrait ? PORTRAIT_HOME.target : VIEWS.home.target)] as Vec3;
  PRESETS.study.fov = portrait ? PORTRAIT_HOME.fov : (VIEWS.home.fov ?? 57);
  if (explore.area === "study") applyPreset("study", false);
}

export function applyPreset(area: Area, fly = true) {
  const p = PRESETS[area];
  explore.area = area;
  explore.yaw = p.yaw;
  explore.pitch = p.pitch;
  explore.dist = p.dist;
  explore.pivot.set(...p.pivot);
  explore.fov = p.fov;
  explore.yawV = explore.pitchV = 0;
  if (fly) explore.areaSerial++;
}

/** The point the orbit camera wants to be at, and what it looks at. */
export function orbitGoal(pos: THREE.Vector3, tgt: THREE.Vector3) {
  const cp = Math.cos(explore.pitch);
  tgt.copy(explore.pivot);
  pos.set(
    explore.pivot.x + Math.sin(explore.yaw) * cp * explore.dist,
    explore.pivot.y + Math.sin(explore.pitch) * explore.dist,
    explore.pivot.z + Math.cos(explore.yaw) * cp * explore.dist,
  );
}

/* ------------------------------------------------------------------- walking */

/*
 * Walking is a small first-person controller in the way a game has one:
 * velocity that accelerates and settles rather than snapping, a run, a crouch
 * and a hop with real gravity, a step that bobs the eye and lands with a dip,
 * footfalls that sound like what is underfoot, and collision that slides
 * round furniture instead of stopping dead against it. Keys, the mouse
 * (pointer-locked), a touch stick and a gamepad all feed the same wish vector.
 */

const R = RADIUS;
/** Ground speeds, metres per second. */
const WALK = 1.9;
const RUN = 3.5;
const CROUCH_MUL = 0.52;
const EYE_CROUCH = 1.12;
const GRAVITY = 12.5;
const JUMP_V = 3.7;
const PITCH_LIMIT = 1.3;

const clamp = THREE.MathUtils.clamp;

const RISE2 = (STAIR2.y1 - STAIR2.y0) / STAIR2.steps;
const GOING2 = (STAIR2.z1 - STAIR2.z0) / (STAIR2.steps - 1);
const inStair1 = (x: number, z: number) => x > STAIR.x0 - 0.05 && x < STAIR.x1 + 0.05 && z > STAIR.z0 && z < STAIR.z1;
const inStair2 = (x: number, z: number) => x > STAIR2.x0 - 0.02 && x < STAIR2.x1 + 0.02 && z > STAIR2.z0 && z < STAIR2.z1;

/** How high the floor is at a point, given which floor the walker is on. */
export function floorAt(x: number, z: number, layer: number) {
  if (layer < 2 && inStair1(x, z)) return ((z - STAIR.z0) / (STAIR.z1 - STAIR.z0)) * STAIR.rise;
  if (layer >= 1 && inStair2(x, z)) return STAIR2.y0 + ((STAIR2.z1 - z) / GOING2) * RISE2;
  return FLOOR_Y[Math.min(2, layer)];
}

/** A point is standable when a rect, eroded by the walker's radius, holds it. */
function holds(rects: readonly Rect[], x: number, z: number) {
  for (const r of rects) if (x >= r[0] + R && x <= r[1] - R && z >= r[2] + R && z <= r[3] - R) return true;
  return false;
}
const groundHolds = (x: number, z: number) => holds(GROUND, x, z);

function blocked(x: number, z: number, layer: number) {
  if (layer === 1) return !holds(LOFT_WALK, x, z);
  if (layer === 2) return !holds(UPPER_WALK, x, z);
  if (!groundHolds(x, z)) return true;
  // The stair is walled on its slat side.
  const onStair = x < STAIR.x1 + 0.05 && z > STAIR.z0 && z < STAIR.z1;
  return onStair && x < STAIR.x0 - 0.02;
}

/**
 * Pushes a circle out of every piece of furniture it overlaps, along the way
 * that is shortest, so a walker slides round a corner instead of catching on it.
 */
function pushOut(p: { x: number; z: number }, layer: number) {
  const solids = SOLIDS_BY_LAYER[Math.min(2, layer)];
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const [sx, sz, hx, hz] of solids) {
      const cx = clamp(p.x, sx - hx, sx + hx);
      const cz = clamp(p.z, sz - hz, sz + hz);
      const dx = p.x - cx;
      const dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      moved = true;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        p.x += (dx / d) * (R - d);
        p.z += (dz / d) * (R - d);
      } else {
        // Centre inside the box: leave by the nearest face.
        const ex = hx - Math.abs(p.x - sx);
        const ez = hz - Math.abs(p.z - sz);
        if (ex < ez) p.x = sx + Math.sign(p.x - sx || 1) * (hx + R);
        else p.z = sz + Math.sign(p.z - sz || 1) * (hz + R);
      }
    }
    if (!moved) return;
  }
}

/** Puts the walker on the floor where the orbit camera stands, facing the room. */
export function enterWalk() {
  const w = explore.walk;
  // Where each place starts a walk: [x, z, layer, yaw].
  const at: Record<Area, [number, number, 0 | 1 | 2, number]> = {
    study: [0.9, 5.3, 0, Math.PI],
    commons: [6.4, 1.6, 0, Math.PI / 2],
    terrace: [0.4, TERRACE.z0 + 1.0, 0, 0],
    outside: [0.4, TERRACE.z1 + 0.2, 0, Math.PI],
    loft: [-2.6, 4.9, 1, Math.PI],
    upper: [0.2, 5.3, 2, Math.PI],
    roof: [7.2, 1.0, 2, Math.PI / 2],
    garden: [1.85, 21.5, 0, Math.PI],
    pond: [3.0, -7.0, 0, Math.PI / 2],
  };
  const [sx, sz, sl, sy] = at[explore.area];
  w.layer = sl;
  w.x = sx;
  w.z = sz;
  w.yaw = sy;
  w.pitch = 0;
  w.vx = w.vz = 0;
  w.hop = w.hopV = 0;
  w.sprint = w.crouch = w.bobAmp = w.land = 0;
  w.phase = 0;
  w.roll = 0;
  w.grounded = true;
  w.y = floorAt(w.x, w.z, w.layer);
  explore.locked = false;
  explore.stick.x = explore.stick.y = 0;
  explore.actions.jump = explore.actions.interact = false;
}

/** The first connected gamepad, if the browser has one to offer. */
function gamepad(): Gamepad | null {
  const list = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : null;
  if (!list) return null;
  for (const p of list) if (p && p.connected) return p;
  return null;
}

const dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
let padWas = { jump: false, use: false };

const eased = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-dt * rate));

const probe = { x: 0, z: 0 };

export function stepWalk(dt: number) {
  const w = explore.walk;
  const k = explore.keys;

  // Gamepad: left stick moves, right stick looks, A hops, B crouches, X uses.
  let padFwd = 0;
  let padSide = 0;
  let padSprint = false;
  let padCrouch = false;
  const pad = gamepad();
  if (pad) {
    padSide = dead(pad.axes[0] ?? 0);
    padFwd = -dead(pad.axes[1] ?? 0);
    w.yaw -= dead(pad.axes[2] ?? 0) * dt * 2.6;
    w.pitch = clamp(w.pitch - dead(pad.axes[3] ?? 0) * dt * 1.8, -PITCH_LIMIT, PITCH_LIMIT);
    padSprint = !!pad.buttons[5]?.pressed || !!pad.buttons[10]?.pressed;
    padCrouch = !!pad.buttons[1]?.pressed;
    const jump = !!pad.buttons[0]?.pressed;
    const use = !!pad.buttons[2]?.pressed;
    if (jump && !padWas.jump) explore.actions.jump = true;
    if (use && !padWas.use) explore.actions.interact = true;
    padWas = { jump, use };
  }

  const fwd =
    clamp((k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0) + padFwd - explore.stick.y, -1, 1);
  const side = clamp((k.has("d") ? 1 : 0) - (k.has("a") ? 1 : 0) + padSide + explore.stick.x, -1, 1);
  const turn = (k.has("arrowleft") ? 1 : 0) - (k.has("arrowright") ? 1 : 0);
  w.yaw += turn * dt * 1.9;

  // Wish: the direction asked for, never faster diagonally.
  const wishLen = Math.hypot(fwd, side);
  const wf = wishLen > 1 ? fwd / wishLen : fwd;
  const ws = wishLen > 1 ? side / wishLen : side;
  const moving = wishLen > 0.05;

  // Run and crouch ease in and out; running needs to be going somewhere,
  // and a crouch cannot start in the air or be held over a hop.
  const wantRun = (k.has("shift") || padSprint || explore.stick.run) && moving && wf > -0.2;
  const wantCrouch = k.has("c") || padCrouch;
  w.sprint = eased(w.sprint, wantRun && !wantCrouch ? 1 : 0, 7, dt);
  w.crouch = eased(w.crouch, wantCrouch ? 1 : 0, 10, dt);

  const top = (WALK + (RUN - WALK) * w.sprint) * (1 - (1 - CROUCH_MUL) * w.crouch);
  const speedGoal = moving ? top * Math.min(1, wishLen) : 0;
  const sy = Math.sin(w.yaw);
  const cy = Math.cos(w.yaw);
  // Forward is (sin yaw, cos yaw); right is its quarter turn.
  const wantX = (sy * wf - cy * ws) * speedGoal;
  const wantZ = (cy * wf + sy * ws) * speedGoal;
  // Quick to get going, quicker to stop; in the air, almost no steering.
  const grip = w.grounded ? (moving ? 10 : 15) : 1.6;
  w.vx = eased(w.vx, wantX, grip, dt);
  w.vz = eased(w.vz, wantZ, grip, dt);

  // Hop.
  if (explore.actions.jump) {
    explore.actions.jump = false;
    if (w.grounded && w.crouch < 0.4) {
      w.hopV = JUMP_V;
      w.grounded = false;
    }
  }
  if (!w.grounded) {
    w.hopV -= GRAVITY * dt;
    w.hop += w.hopV * dt;
    if (w.hop <= 0) {
      if (w.hopV < -1.6) w.land = clamp(-w.hopV * 0.018, 0.02, 0.09);
      if (w.hopV < -1.2) footstep(surfaceAt(w.x, w.z, w.layer), 1.5);
      w.hop = 0;
      w.hopV = 0;
      w.grounded = true;
    }
  }

  // Move, slide along whichever axis is free, and push out of furniture. Speed
  // lost to a wall or a table is taken off the velocity, so pressing into one
  // does not build up, and being nudged clear of one does not launch her.
  const ox = w.x;
  const oz = w.z;
  const wantPx = w.x + w.vx * dt;
  const wantPz = w.z + w.vz * dt;
  probe.x = wantPx;
  probe.z = wantPz;
  pushOut(probe, w.layer);
  if (blocked(probe.x, probe.z, w.layer)) {
    if (!blocked(probe.x, w.z, w.layer)) probe.z = w.z;
    else if (!blocked(w.x, probe.z, w.layer)) probe.x = w.x;
    else {
      probe.x = w.x;
      probe.z = w.z;
    }
  }
  if (Math.abs(probe.x - wantPx) > 1e-4) w.vx = 0;
  if (Math.abs(probe.z - wantPz) > 1e-4) w.vz = 0;
  w.x = probe.x;
  w.z = probe.z;
  const walked = Math.min(Math.hypot(w.x - ox, w.z - oz), Math.hypot(w.vx, w.vz) * dt * 1.5 + 0.02);

  // The first flight's head lands on the deck, its foot on the floor; the
  // second flight joins the deck to the upper storey.
  if (w.layer < 2 && w.x > STAIR.x0 - 0.05 && w.x < STAIR.x1 + 0.05) {
    if (w.z >= STAIR.z1 - 0.05) w.layer = 1;
    else if (w.z <= STAIR.z0 + 0.05) w.layer = 0;
  }
  if (w.layer >= 1 && w.x > STAIR2.x0 - 0.02 && w.x < STAIR2.x1 + 0.02) {
    if (w.z <= STAIR2.z0 + 0.04) w.layer = 2;
    else if (w.layer === 2 && w.z > STAIR2.z0 + 0.1 && w.z < STAIR2.z1) w.layer = 1;
  }
  const floor = floorAt(w.x, w.z, w.layer);
  w.y += (floor - w.y) * (1 - Math.exp(-dt * 14));

  // Stride: the eye dips at each footfall and sways side to side, more when
  // running, none in the air; a footfall is heard as the eye bottoms out.
  const speed = walked / Math.max(dt, 1e-4);
  const stepLen = 0.74 + 0.26 * w.sprint - 0.14 * w.crouch;
  const before = Math.floor(w.phase / Math.PI);
  if (w.grounded) w.phase += (walked / stepLen) * Math.PI;
  const after = Math.floor(w.phase / Math.PI);
  if (after !== before && w.grounded && speed > 0.35) {
    footstep(surfaceAt(w.x, w.z, w.layer), (0.55 + 0.45 * w.sprint) * (1 - 0.5 * w.crouch));
  }
  const bobGoal = w.grounded ? clamp(speed / RUN, 0, 1) : 0;
  w.bobAmp = eased(w.bobAmp, bobGoal, 9, dt);
  w.land = eased(w.land, 0, 8, dt);
  // Lean into a strafe.
  const strafe = w.vx * cy - w.vz * sy;
  w.roll = eased(w.roll, clamp(strafe * 0.006, -0.02, 0.02) + Math.sin(w.phase) * 0.0035 * w.bobAmp, 9, dt);
}

/** Vertical field of view: opens as she runs, tightens as she crouches. */
export function walkFov() {
  const w = explore.walk;
  return 68 + 9 * w.sprint * Math.min(1, Math.hypot(w.vx, w.vz) / WALK) - 4 * w.crouch;
}

/** The walker's eye and what it looks at. */
export function walkGoal(pos: THREE.Vector3, tgt: THREE.Vector3) {
  const w = explore.walk;
  const eye = EYE + (EYE_CROUCH - EYE) * w.crouch;
  const bob = explore.calm ? 0 : 1;
  const bobY = -bob * w.bobAmp * 0.034 * (0.5 + 0.5 * Math.cos(2 * w.phase)) * (1 - 0.4 * w.crouch);
  const bobX = bob * w.bobAmp * 0.016 * Math.sin(w.phase);
  const cp = Math.cos(w.pitch);
  const sy = Math.sin(w.yaw);
  const cy = Math.cos(w.yaw);
  // The sway moves along the walker's right, so the aim swings with it.
  const ox = -cy * bobX;
  const oz = sy * bobX;
  const y = w.y + eye + w.hop + bobY - w.land;
  pos.set(w.x + ox, y, w.z + oz);
  tgt.set(w.x + ox + sy * cp * 2, y + Math.sin(w.pitch) * 2, w.z + oz + cy * cp * 2);
}

// For poking at the walker from the console while developing.
if (import.meta.env.DEV && typeof window !== "undefined") (window as unknown as { __explore?: unknown }).__explore = explore;
