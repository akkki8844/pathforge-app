import { BALCONY, COLLEGE, DOORWAY, LOFT, PLACE, PLOT, POND, ROOM, STAIR, STAIR2, TERRACE, UP, UPPER, WELL, WING } from "./stage";

/*
 * Where a walker can go, as data.
 *
 * The collision in explore.ts, the room names in the HUD and the minimap all
 * read this one description of the building, so a room added here is
 * walkable, named and drawn on the map without touching any of them.
 *
 * Everything is plan view: x is east, z is south (toward the glass wall). A
 * `Rect` is [x0, x1, z0, z1]; a `Solid` is [centre x, centre z, half x, half z].
 * Walkable rects are eroded by the walker's radius, so two rooms are joined by
 * a doorway rect that reaches at least 0.6 m into each.
 *
 * The building has three floors a walker can stand on. Layer 0 is the ground
 * (study, commons, terrace), layer 1 the loft deck, layer 2 the upper storey
 * with its balcony and the roof terrace over the commons.
 */

export type Rect = readonly [number, number, number, number];
export type Solid = readonly [number, number, number, number];

/** The steel door in the front glazing, and the walker's radius. */
export const FRONT_DOOR = { x0: -3.7 + (7.4 / 6) * 4, x1: -3.7 + (7.4 / 6) * 5 };
export const RADIUS = 0.26;

/** The glass door on the commons' south side, in the deck's frame of x. */
export const WING_DOOR = { x0: 10.8, x1: 11.9 };

/** The upper storey's balcony door: the same bay as the front door below it. */
export const BALCONY_DOOR = { x0: FRONT_DOOR.x0, x1: FRONT_DOOR.x1 };

/** Height of the floor on each layer. */
export const FLOOR_Y = [0, LOFT.y, UPPER.y] as const;

/** Everything on the ground floor a walker may stand on. */
export const GROUND: Rect[] = [
  // The study and the lounge under the loft.
  [-ROOM.halfW, ROOM.halfW, ROOM.back, ROOM.front],
  // The commons, and the opening that joins them (0.6 m into each).
  [WING.x0, WING.x1, WING.back, WING.front],
  [ROOM.halfW - 0.7, WING.x0 + 0.7, DOORWAY.z0, DOORWAY.z1],
  // Out through the glass doors, onto the terrace and the commons' deck.
  [FRONT_DOOR.x0, FRONT_DOOR.x1, ROOM.front - 0.8, ROOM.front + 1.0],
  [WING_DOOR.x0, WING_DOOR.x1, WING.front - 0.8, WING.front + 1.0],
  [-ROOM.halfW, WING.x1 + 0.2, ROOM.front + 0.3, TERRACE.z1],
  // Down the steps and onto the grounds: the south lawn, a strip each side and the back garden.
  [0.9, 2.8, TERRACE.z1 - 0.6, TERRACE.z1 + 0.9],
  [10.4, 12.3, TERRACE.z1 - 0.6, TERRACE.z1 + 0.9],
  [-5.8, 15.9, TERRACE.z1 + 0.2, PLOT.z1 - 0.35],
  [PLOT.x0 + 0.5, -5.0, PLOT.z0 + 0.5, PLOT.z1 - 0.35],
  [15.2, PLOT.x1 - 0.5, PLOT.z0 + 0.5, PLOT.z1 - 0.35],
  [PLOT.x0 + 0.5, PLOT.x1 - 0.5, PLOT.z0 + 0.5, ROOM.back - 0.6],
];

/** The loft deck, the foot of the second flight, and the two flights themselves. */
export const LOFT_WALK: Rect[] = [
  [-ROOM.halfW, WELL.x0, LOFT.z0, ROOM.front],
  [2.9, ROOM.halfW, STAIR2.z1 - 0.1, ROOM.front],
  // Down the first flight (it is entered from the ground floor's side).
  [STAIR.x0, STAIR.x1, -0.2, LOFT.z0 + 0.6],
  // Up the second.
  [STAIR2.x0, STAIR2.x1, STAIR2.z0 - 0.4, STAIR2.z1 + 0.45],
];

const rowA = UP.row - 0.05;
const rowB = UP.row + 0.05;

/** The upper storey: three rooms and the hall, their doors, the balcony and the roof terrace. */
export const UPPER_WALK: Rect[] = [
  [-ROOM.halfW, UP.splits[0] - 0.05, ROOM.back, rowA],
  [UP.splits[0] + 0.05, UP.splits[1] - 0.05, ROOM.back, rowA],
  [UP.splits[1] + 0.05, ROOM.halfW, ROOM.back, rowA],
  ...UP.doors.map(([a, b]) => [a, b, UP.row - 0.65, UP.row + 0.65] as Rect),
  [-ROOM.halfW, ROOM.halfW, rowB, ROOM.front],
  // The balcony, through the door bay.
  [-ROOM.halfW + 0.05, ROOM.halfW - 0.05, ROOM.front + 0.3, BALCONY.z1 - 0.06],
  [BALCONY_DOOR.x0, BALCONY_DOOR.x1, ROOM.front - 0.7, ROOM.front + 1.0],
  // The head of the second flight.
  [STAIR2.x0, STAIR2.x1, STAIR2.z0 - 0.7, STAIR2.z0 + 0.4],
  // The roof terrace over the commons, through the glass door in the east wall.
  [ROOM.halfW - 0.7, ROOM.halfW + 1.25, UP.roofDoor.z0, UP.roofDoor.z1],
  [WING.x0 + 0.2, WING.x1 - 0.1, ROOM.back + 0.1, ROOM.front - 0.1],
];

/** Furniture and fittings a walker cannot pass through, ground floor only. */
export const SOLIDS: Solid[] = [
  // The study.
  [0.86, -2.85, 0.75, 0.42], // the desk
  [0.72, -1.72, 0.36, 0.36], // its chair
  [-4.2, -1.8, 0.28, 1.65], // the library wall and its ladder
  [2.62, -3.02, 0.3, 0.3], // the floor plant
  [3.5, -1.5, 0.3, 0.3], // the plant where the chalkboard stood
  [-2.25, 0.5, 0.75, 0.75], // the lounge sofa
  // The commons.
  [6.0, -2.55, 0.45, 0.45], // the chalkboard
  [8.6, -2.85, 1.0, 0.47], // the second desk
  [8.45, -1.8, 0.36, 0.36], // its chair
  [5.1, -3.15, 0.3, 0.3], // a plant
  [14.45, -1.9, 0.25, 1.5], // the bookcase
  [12.9, -0.6, 0.52, 0.52], // the reader and her chair
  [13.05, 0.5, 0.2, 0.2], // the cat
  [14.4, 1.6, 0.3, 1.45], // the chimney breast
  [10.1, 1.9, 0.44, 0.95], // the sofa
  [10.1, 0.35, 0.3, 0.3], // side tables
  [10.1, 3.45, 0.3, 0.3],
  [11.6, 1.9, 0.62, 0.34], // the low table
  [14.45, 4.4, 0.25, 1.1], // the record cabinet
  [5.05, 4.75, 0.4, 1.57], // the kitchen counter
  [7.4, 4.6, 0.97, 0.47], // the island
  [6.75, 5.4, 0.2, 0.2], // its stools
  [7.4, 5.4, 0.2, 0.2],
  [8.05, 5.4, 0.2, 0.2],
  [13.85, -3.05, 0.3, 0.3], // corner plants
  [14.0, 6.05, 0.32, 0.32],
  // The grounds: the beds, the pond, the bench.
  [-2.25, 17.1, 2.3, 5.2],
  [5.75, 17.1, 2.3, 5.2],
  [5.0, -5.15, 9.8, 0.85],
  [POND.x, POND.z, POND.rx * 0.88, POND.rz * 0.55],
  [POND.x, POND.z, POND.rx * 0.55, POND.rz * 0.92],
  [POND.x - POND.rx - 0.9, POND.z, 0.3, 0.85],
  [21.0, 3.0, 2.1, 1.4], // the greenhouse
  [-3.3, 10.7, 0.6, 0.3], // the bicycles
  [-2.5, 10.9, 0.6, 0.3],
];

/** The deck: the sofa, tables and the science bench. */
export const SOLIDS_LOFT: Solid[] = [
  [0.2, 4.7, 0.9, 0.45], // the reading sofa
  [1.7, 4.75, 0.28, 0.28], // its side table
  [-2.1, 6.2, 0.28, 0.28], // the microscope table
  [3.1, 6.05, 0.28, 0.28], // the projector table
  [-4.06, 5.15, 0.25, 1.4], // the library
  [-3.75, 6.15, 0.3, 0.3], // a plant
];

/** The partitions of the upper storey, as thin solids, and the stairwell. */
const partitions = (): Solid[] => {
  const out: Solid[] = [];
  const edges = [-ROOM.halfW, ...UP.doors.flat(), ROOM.halfW];
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i];
    const b = edges[i + 1];
    out.push([(a + b) / 2, UP.row, (b - a) / 2, 0.06]);
  }
  for (const x of UP.splits) out.push([x, (ROOM.back + UP.row) / 2, 0.06, (UP.row - ROOM.back) / 2]);
  out.push([(WELL.x0 + WELL.x1) / 2, (STAIR2.z0 + 0.55 + WELL.z1) / 2, (WELL.x1 - WELL.x0) / 2, (WELL.z1 - STAIR2.z0 - 0.55) / 2]);
  return out;
};

/** Furniture upstairs: filled in by the rooms themselves (see UpperRooms). */
export const UPPER_FURNITURE: Solid[] = [
  // The bedroom.
  [-1.75, -2.1, 1.07, 0.88], // the bed
  [-0.96, -3.22, 0.23, 0.22], // its bedside table
  [-3.78, -0.74, 0.68, 0.31], // the wardrobe
  [-3.75, -2.8, 0.5, 0.5], // the armchair
  [-4.15, -2.05, 0.28, 0.24], // the side table
  // The bathroom.
  [0.5, -3.125, 0.86, 0.38], // the bath
  [1.26, -1.75, 0.28, 0.26], // the toilet
  [-0.3, -1.5, 0.3, 0.35], // the basin
  // The college room.
  [COLLEGE.table.x, COLLEGE.table.z, COLLEGE.table.w / 2 + 0.02, COLLEGE.table.d / 2 + 0.02], // the map table
  [COLLEGE.globe.x, COLLEGE.globe.z, 0.24, 0.24], // the globe
  [COLLEGE.telescope.x - 0.08, COLLEGE.telescope.z - 0.03, 0.36, 0.38], // the tripod
  [1.86, -2.1, 0.2, 1.15], // the shelves
  // The hall.
  [-0.6, 3.85, 1.0, 0.5], // the sofa
  [-0.6, 5.05, 0.6, 0.32], // the low table
  [-2.5, 5.1, 0.45, 0.45], // the armchairs
  [1.0, 5.25, 0.45, 0.45],
  [1.35, 3.9, 0.28, 0.28], // the lamp table
  [-4.0, 4.2, 0.46, 0.95], // the desk
  [-3.2, 4.2, 0.35, 0.35], // its chair
  [-4.2, 1.05, 0.3, 1.3], // the library
  [1.61, -0.135, 0.31, 0.22], // the clock
  [-4.0, 6.1, 0.3, 0.3], // plants
  [2.95, 6.15, 0.3, 0.3],
  // The balcony.
  [-4.1, 7.65, 0.45, 0.28], // planters
  [4.1, 7.65, 0.45, 0.28],
  [-2.3, 7.42, 0.88, 0.52], // the bistro set
  // The roof terrace.
  [9.7, 0.3, 1.25, 0.45], // the sofas
  [7.85, 2.15, 0.45, 0.9],
  [11.55, 2.15, 0.45, 0.9],
  [9.7, 2.1, 0.45, 0.45], // the fire bowl
  [6.4, 6.25, 0.72, 0.3], // planters along the south edge
  [8.2, 6.25, 0.72, 0.3],
  [10.0, 6.25, 0.72, 0.3],
  [11.8, 6.25, 0.72, 0.3],
  [13.6, 6.25, 0.72, 0.3],
  [14.4, -1.6, 0.3, 1.0], // and the east
  [14.4, 1.0, 0.3, 0.8],
  [12.7, 4.9, 0.7, 0.7], // the bistro set
  [14.4, 1.6, 0.38, 0.7], // the chimney
  [7.3, -0.1, 0.1, 0.1], // the pergola's posts
  [12.1, -0.1, 0.1, 0.1],
  [7.3, 4.3, 0.1, 0.1],
  [12.1, 4.3, 0.1, 0.1],
];

export const SOLIDS_UPPER: Solid[] = [...partitions(), ...UPPER_FURNITURE];

/** The solids a walker on a given layer pushes against. */
export const SOLIDS_BY_LAYER: Solid[][] = [SOLIDS, SOLIDS_LOFT, SOLIDS_UPPER];

export type Surface = "wood" | "rug" | "metal" | "deck" | "grass" | "stone";

const inRect = (x: number, z: number, r: Rect) => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3];

/** What is underfoot, for the sound of a step. */
export function surfaceAt(x: number, z: number, layer: number): Surface {
  if (layer === 2) {
    if (x > STAIR2.x0 - 0.05 && x < STAIR2.x1 + 0.05 && z > STAIR2.z0 && z < STAIR2.z1) return "metal";
    if (z > ROOM.front + 0.05 || x > ROOM.halfW + 0.3) return "deck";
    return "wood";
  }
  if (z > TERRACE.z1 + 0.05) {
    // Out on the grounds: flags on the paths and the patio, grass elsewhere.
    const path = Math.abs(x - (PLOT.gate.x0 + PLOT.gate.x1) / 2) < 0.8 || (Math.abs(x - 11.35) < 0.6 && z < 14.7) || Math.hypot(x - 11.35, z - 16.7) < 2.1;
    return path ? "stone" : "grass";
  }
  if (z < ROOM.back - 0.4) return "grass";
  if (z > ROOM.front + 0.05) return "deck";
  if (x > ROOM.halfW + 0.1 && Math.abs(x - 11.2) < 2.5 && Math.abs(z - 1.9) < 1.85) return "rug";
  if (x > STAIR.x0 - 0.05 && x < STAIR.x1 + 0.05 && z > STAIR.z0 && z < STAIR.z1) return "metal";
  if (x > STAIR2.x0 - 0.05 && x < STAIR2.x1 + 0.05 && z > STAIR2.z0 && z < STAIR2.z1 && layer === 1) return "metal";
  if (layer) return "deck";
  const [rx, , rz] = PLACE.rug.pos;
  if (Math.abs(x - rx) < 1.3 && Math.abs(z - rz) < 1.05) return "rug";
  return "wood";
}

/** A named part of the building, for the HUD and the map. */
export type RoomDef = { id: string; name: string; rect: Rect; layer: 0 | 1 | 2; /** False for places the map does not frame (the grounds). */ map?: boolean };

export const ROOMS: RoomDef[] = [
  { id: "study", name: "The study", rect: [-ROOM.halfW, ROOM.halfW, ROOM.back, LOFT.z0], layer: 0 },
  { id: "lounge", name: "The lounge", rect: [-ROOM.halfW, ROOM.halfW, LOFT.z0, ROOM.front], layer: 0 },
  { id: "loft", name: "The loft", rect: [-ROOM.halfW, ROOM.halfW, LOFT.z0, ROOM.front], layer: 1 },
  { id: "commons", name: "The commons", rect: [WING.x0, WING.x1, WING.back, WING.front], layer: 0 },
  { id: "terrace", name: "The terrace", rect: [-ROOM.halfW, WING.x1 + 0.2, ROOM.front, TERRACE.z1], layer: 0 },
  { id: "sidelawn", name: "The lawn", rect: [PLOT.x0, PLOT.x1, PLOT.z0, PLOT.z1], layer: 0, map: false },
  { id: "front", name: "The front garden", rect: [-5.8, 15.9, TERRACE.z1 + 0.1, PLOT.z1], layer: 0, map: false },
  { id: "back", name: "The back garden", rect: [PLOT.x0, PLOT.x1, PLOT.z0, ROOM.back - 0.2], layer: 0, map: false },
  { id: "hall", name: "The upper hall", rect: [-ROOM.halfW, ROOM.halfW, rowB, ROOM.front], layer: 2 },
  { id: "bedroom", name: "The bedroom", rect: [-ROOM.halfW, UP.splits[0], ROOM.back, rowA], layer: 2 },
  { id: "bath", name: "The bathroom", rect: [UP.splits[0], UP.splits[1], ROOM.back, rowA], layer: 2 },
  { id: "maproom", name: "The college room", rect: [UP.splits[1], ROOM.halfW, ROOM.back, rowA], layer: 2 },
  { id: "balcony", name: "The balcony", rect: [-ROOM.halfW, ROOM.halfW, ROOM.front, BALCONY.z1], layer: 2 },
  { id: "roof", name: "The roof terrace", rect: [WING.x0, WING.x1 + 0.2, ROOM.back, ROOM.front], layer: 2 },
];

/**
 * Whether a walker at (px, pz) can use something at (hx, hz): the same side of
 * the wall between the study and the commons, or standing in the opening; and
 * upstairs, the same room.
 */
export function sameSpace(px: number, pz: number, hx: number, hz: number, layer = 0) {
  if (layer === 2) return roomAt(px, pz, 2).id === roomAt(hx, hz, 2).id;
  const west = (x: number) => x <= ROOM.halfW + 0.1;
  if (west(px) === west(hx)) return true;
  return pz > DOORWAY.z0 - 0.2 && pz < DOORWAY.z1 + 0.2 && Math.abs(px - ROOM.halfW) < 0.9;
}

/** The floor a hotspot belongs to: anything above the study's ceiling is upstairs. */
export const layerOfHeight = (y: number): 0 | 2 => (y > ROOM.height - 0.2 ? 2 : 0);

/** Which room a point is in. The last match wins, so specific rooms go last. */
export function roomAt(x: number, z: number, layer: number): RoomDef {
  let hit = ROOMS.find((r) => r.layer === layer) ?? ROOMS[0];
  for (const r of ROOMS) if (r.layer === layer && inRect(x, z, r.rect)) hit = r;
  return hit;
}

/** The whole footprint of the building, for the map's frame. */
export function extent(): Rect {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const r of ROOMS) {
    if (r.map === false) continue;
    x0 = Math.min(x0, r.rect[0]);
    x1 = Math.max(x1, r.rect[1]);
    z0 = Math.min(z0, r.rect[2]);
    z1 = Math.max(z1, r.rect[3]);
  }
  return [x0, x1, z0, z1];
}
