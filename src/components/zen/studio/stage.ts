/*
 * The study's layout and choreography constants, in one place so the scene,
 * the camera and the HUD all agree on where things are.
 *
 * Units are metres. The floor is y = 0, the back wall (with the window) is
 * z = -3.5, the wood-slat wall is x = -4.5, the right wall (door, directory)
 * is x = 4.5. The camera looks in from the open +z side.
 */

export type Vec3 = [number, number, number];

/** Every close-up the camera can move to. Each one is a station of the app. */
export type View =
  | "home"
  | "walk"
  | "laptop"
  | "board"
  | "notebook"
  | "phone"
  | "compass"
  | "clock"
  | "calendar"
  | "pinboard"
  | "shelves"
  | "books"
  | "trophy"
  | "reader"
  | "cassette"
  | "window"
  | "door"
  | "progress"
  | "kitchen"
  | "mirror"
  | "globe"
  | "telescope";

export type StationId = Exclude<View, "home" | "walk">;

/** Stations, plus the objects that do something in place. */
export type HotspotId = StationId | "cat" | "lamp" | "hearth" | "bedlamp" | "firepit" | "mailbox";

export const ROOM = { halfW: 4.5, back: -3.5, front: 6.6, height: 4.8 };

/**
 * The commons: a great room through the study's east wall. Same depth and
 * height as the study, ten metres wide, with a hearth, a kitchen, a gallery
 * wall and a second desk under its own windows.
 */
export const WING = { x0: ROOM.halfW + 0.2, x1: ROOM.halfW + 10.2, back: ROOM.back, front: ROOM.front, height: ROOM.height };

/** The opening in the wall between them. */
export const DOORWAY = { z0: 0.8, z1: 2.3, height: 2.35 };

/**
 * The mezzanine over the entry bay: a deck at the height of the first floor's
 * ceiling, reached by a straight steel stair up the slat wall. Everything
 * under it is the front lounge; everything on it is upstairs.
 */
export const LOFT = { y: 2.3, thick: 0.16, z0: 3.7, z1: ROOM.front };

/** The stair: a straight flight against the left wall, rising toward the deck. */
export const STAIR = { x0: -4.42, x1: -3.52, z0: 0.15, z1: LOFT.z0, rise: LOFT.y, steps: 13 };

/**
 * The plot the house stands on, walled and hedged: the front garden to the
 * south with its gate and path, a side lawn each way, and the back garden to
 * the north with a pond.
 */
export const PLOT = { x0: -14.4, x1: 26.4, z0: -14.2, z1: 25.5, gate: { x0: 0.45, x1: 3.25 } };
export const POND = { x: 8.5, z: -9.8, rx: 3.7, rz: 2.4, rot: 0.25 };

/** The terrace outside the glass wall: deck, rail, table, lights. */
export const TERRACE = { z0: ROOM.front, z1: ROOM.front + 3.0 };

/**
 * The upper storey: a second volume stacked on the study, the same footprint,
 * with its own flat roof. `y` is the finished floor; the slab is the 0.18 m
 * under it, and the study's ceiling is the slab's underside.
 */
export const UPPER = { y: 4.98, slab: 0.18, height: 2.6, roof: 0.3 };
/** The underside of the upper storey's ceiling, and the top of its roof. */
export const UPPER_CEIL = UPPER.y + UPPER.height;
export const UPPER_TOP = UPPER_CEIL + UPPER.roof;

/**
 * The second flight: floating treads that climb the east wall from the loft
 * deck (south end, `z1`) northward to the upper floor (`z0`). 14 treads and
 * the landing make 15 risers.
 */
export const STAIR2 = { x0: 3.5, x1: 4.42, z0: 2.35, z1: 5.85, y0: LOFT.y, y1: UPPER.y, steps: 15 };

/** The stairwell: the opening in the slab the second flight rises through. */
export const WELL = { x0: 3.42, x1: ROOM.halfW, z0: STAIR2.z0, z1: 5.5 };

/** The balcony: a slab that carries the upper floor out over the terrace. */
export const BALCONY = { z0: ROOM.front, z1: ROOM.front + 1.5 };

/**
 * The upper storey's rooms. The three bedrooms and the bath run along the
 * north wall behind one partition (z = `row`); the rest is one long open hall.
 */
export const UP = {
  row: -0.4,
  /** Partitions between the north rooms, at these x. */
  splits: [-0.6, 1.6],
  /** Door openings in the partition: [x0, x1] of each, in room order. */
  doors: [
    [-2.55, -1.65],
    [0.0, 0.8],
    [2.3, 3.2],
  ] as Array<[number, number]>,
  doorHeight: 2.2,
  /** The glass door onto the roof terrace, in the east wall. */
  roofDoor: { z0: 0.35, z1: 1.45 },
};

/**
 * The college room: the north-east room upstairs, where everything about the
 * colleges themselves lives together. The map table sits in the middle, the
 * globe in the corner, the telescope at the east window looking out (for
 * funding), and a long mirror on the wall beside the door (for interviews).
 * The rooms, the stations, the views and the walk all read these.
 */
export const COLLEGE = {
  table: { x: 3.1, z: -2.45, w: 1.4, d: 0.8 },
  globe: { x: 4.12, z: -3.1 },
  telescope: { x: 3.95, z: -1.95 },
  /** The glass's centre in x, its foot and height above the floor; it hangs on the partition. */
  mirror: { x: 3.9, z: UP.row - 0.05, w: 0.6, h: 1.8, foot: 0.26 },
};

export const DESK_TOP = 0.788;

/** The shelving unit: where it stands, and how a spot on it maps to the room. */
export const SHELF_AT: Vec3 = [-4.06, 0, -1.8];
/** A point in the shelves' own frame (x along the unit, y up, z out) in room space. */
export const onShelf = (x: number, y: number, z = 0): Vec3 => [SHELF_AT[0] + z, SHELF_AT[1] + y, SHELF_AT[2] - x];

export const PLACE = {
  desk: { pos: [0.8, 0, -2.78] as Vec3, rot: 0 },
  chair: { pos: [0.72, 0, -1.72] as Vec3, rot: Math.PI + 0.42 },
  laptop: { pos: [0.86, DESK_TOP, -2.66] as Vec3, rot: -0.06 },
  lamp: { pos: [0.02, DESK_TOP, -3.02] as Vec3 },
  notebook: { pos: [1.28, DESK_TOP, -2.5] as Vec3, rot: 0.18 },
  stationery: { pos: [1.62, DESK_TOP, -2.98] as Vec3, rot: -0.3 },
  compass: { pos: [0.34, DESK_TOP, -2.46] as Vec3, rot: 0.5 },
  /** On the record cabinet against the commons' east wall. */
  cassette: { pos: [14.4, 0.64, 4.4] as Vec3, rot: -Math.PI / 2 },
  /** Lying face up at the front of the desk, left of the laptop. */
  phone: { pos: [0.5, DESK_TOP, -2.2] as Vec3, rot: 0.28 },
  deskPlant: { pos: [1.74, DESK_TOP, -2.66] as Vec3, rot: 0.4 },
  shelves: { pos: SHELF_AT, rot: Math.PI / 2 },
  /** Prep books, stacked flat on the lowest shelf (shelf-local x, y). */
  books: { local: [0.4, 1.315] as [number, number] },
  /** The cup on top of the shelves (shelf-local x, y). */
  trophy: { local: [-0.4, 3.315] as [number, number] },
  /** The reader's chair, in the commons: north of the hearth, turned toward the room. */
  armchair: { pos: [12.9, 0, -0.6] as Vec3, rot: -0.67 },
  hangingLamp: { pos: [-2.75, 4.52, 0.05] as Vec3 },
  cat: { pos: [13.05, 0, 0.5] as Vec3, rot: -1.5 },
  floorPlant: { pos: [2.62, 0, -3.02] as Vec3, rot: 0.6 },
  /** The chalkboard, in the commons' north-west corner, turned to the room. */
  board: { pos: [6.0, 0, -2.55] as Vec3, rot: -Math.PI * 0.75 },
  neon: { pos: [3.25, 2.72, -3.47] as Vec3, size: [1.95, 0.49] as [number, number] },
  clock: { pos: [-1.5, 2.5, -3.5] as Vec3 },
  window: { x: 0.8, width: 2.7, sill: 1.0, top: 3.25 },
  door: { z: 1.55, width: 1.02, height: 2.2 },
  rug: { pos: [-2.2, 0.004, 0.45] as Vec3, size: [2.6, 1.9] as [number, number], rot: 0.78 },
  pinboard: { pos: [-2.72, 1.74, -3.47] as Vec3, size: [1.56, 1.04] as [number, number] },
  mug: { pos: [1.56, DESK_TOP, -2.44] as Vec3 },
  calendar: { pos: [-1.5, 1.8, -3.47] as Vec3, size: [0.4, 0.52] as [number, number] },
  /** The building directory beside the door, on the right wall. */
  directory: { pos: [4.49, 1.48, 0.5] as Vec3, size: [0.46, 0.62] as [number, number] },
};

const BOOKS_AT = onShelf(PLACE.books.local[0], PLACE.books.local[1]);
const TROPHY_AT = onShelf(PLACE.trophy.local[0], PLACE.trophy.local[1]);

export const VIEWS: Record<Exclude<View, "walk">, { pos: Vec3; target: Vec3; fov?: number }> = {
  home: { pos: [1.05, 1.62, 5.0], target: [-1.07, 1.33, -1.29], fov: 57 },
  laptop: { pos: [0.83, 1.2, -1.72], target: [0.86, 1.02, -2.72], fov: 40 },
  board: { pos: [7.58, 1.28, -0.97], target: [6.1, 0.9, -2.45], fov: 40 },
  notebook: { pos: [0.92, 1.4, -1.66], target: [1.5, 0.84, -2.5], fov: 40 },
  phone: { pos: [0.3, 1.3, -1.55], target: [0.62, 0.8, -2.3], fov: 36 },
  compass: { pos: [0.66, 1.1, -1.82], target: [0.22, 0.87, -2.5], fov: 40 },
  clock: { pos: [-0.8, 2.22, -1.2], target: [-1.12, 2.3, -3.5], fov: 42 },
  calendar: { pos: [-0.85, 1.78, -1.55], target: [-1.18, 1.76, -3.47], fov: 40 },
  pinboard: { pos: [-2.35, 1.72, -0.62], target: [-2.5, 1.68, -3.47], fov: 44 },
  shelves: { pos: [-2.5, 1.95, -0.55], target: [-4.2, 1.9, -0.6], fov: 36 },
  books: { pos: [-2.15, 1.6, -1.05], target: [BOOKS_AT[0] - 0.13, BOOKS_AT[1] + 0.12, BOOKS_AT[2]], fov: 38 },
  trophy: { pos: [-2.0, 3.0, -0.35], target: [TROPHY_AT[0] - 0.14, TROPHY_AT[1] + 0.12, TROPHY_AT[2]], fov: 38 },
  reader: { pos: [11.14, 1.42, 1.63], target: [12.75, 1.0, -0.4], fov: 38 },
  cassette: { pos: [11.4, 1.3, 4.4], target: [14.3, 0.72, 4.4], fov: 36 },
  window: { pos: [0.8, 1.62, -0.55], target: [0.8, 2.0, -5.0], fov: 45 },
  door: { pos: [3.0, 1.5, 0.1], target: [4.5, 1.35, 0.45], fov: 50 },
  progress: { pos: [7.9, 1.55, -1.3], target: [4.73, 1.65, -1.15], fov: 50 },
  kitchen: { pos: [7.1, 1.45, 3.4], target: [5.05, 0.98, 4.5], fov: 38 },
  // Upstairs, all in the college room: the long mirror, the globe, the telescope at the window.
  mirror: { pos: [2.9, UPPER.y + 1.5, -1.75], target: [3.9, UPPER.y + 1.16, -0.45], fov: 60 },
  globe: { pos: [2.55, UPPER.y + 1.4, -1.45], target: [COLLEGE.globe.x, UPPER.y + 0.95, COLLEGE.globe.z], fov: 38 },
  telescope: { pos: [3.85, UPPER.y + 1.55, -0.68], target: [4.0, UPPER.y + 1.3, -1.95], fov: 52 },
};

/**
 * A tall phone screen cannot hold the whole room, so its home shot is built
 * around the desk, the window and the sign, from inside the room.
 */
export const PORTRAIT_HOME: { pos: Vec3; target: Vec3; fov: number } = {
  pos: [1.0, 1.5, 3.4],
  target: [1.2, 1.32, -3.0],
  fov: 86,
};

/** Where the camera starts the entrance: high, far and turned away. */
export const INTRO_PATH: Vec3[] = [[17, 9.5, 30], [11, 6.2, 16], [5.4, 3.7, 9.2], [2.8, 2.5, 5.9], VIEWS.home.pos];
export const INTRO_TARGET: Vec3 = [4.0, 2.6, 1.5];

/** Axis-aligned hit boxes, [center, size]. Also what the hover frame traces. */
export const HOTSPOTS: Record<HotspotId, { center: Vec3; size: Vec3; label: string }> = {
  laptop: { center: [0.86, 1.02, -2.72], size: [0.68, 0.5, 0.52], label: "Focus session" },
  board: { center: [6.0, 0.78, -2.55], size: [0.95, 1.55, 0.95], label: "Today's plan" },
  notebook: { center: [1.28, DESK_TOP + 0.03, -2.5], size: [0.36, 0.08, 0.3], label: "Essays and applications" },
  phone: { center: [0.5, DESK_TOP + 0.02, -2.2], size: [0.16, 0.06, 0.2], label: "Messages" },
  compass: { center: [0.34, DESK_TOP + 0.05, -2.46], size: [0.16, 0.12, 0.2], label: "Your journey" },
  clock: { center: [-1.5, 2.5, -3.44], size: [0.44, 0.44, 0.1], label: "Your day" },
  calendar: { center: [-1.5, 1.8, -3.44], size: [0.44, 0.56, 0.1], label: "This week" },
  pinboard: { center: [-2.72, 1.74, -3.44], size: [1.62, 1.1, 0.08], label: "Your colleges" },
  shelves: { center: onShelf(-1.22, 1.99, -0.14), size: [0.3, 0.36, 0.62], label: "Documents" },
  books: { center: [BOOKS_AT[0] - 0.13, BOOKS_AT[1] + 0.12, BOOKS_AT[2]], size: [0.3, 0.26, 0.4], label: "Test prep" },
  trophy: { center: [TROPHY_AT[0] - 0.14, TROPHY_AT[1] + 0.15, TROPHY_AT[2]], size: [0.24, 0.32, 0.24], label: "Activities and awards" },
  reader: { center: [12.9, 0.86, -0.6], size: [1.05, 1.72, 1.05], label: "The news desk" },
  cassette: { center: [14.4, 0.72, 4.4], size: [0.16, 0.22, 0.28], label: "Sound" },
  window: { center: [0.8, 2.12, -3.45], size: [2.7, 2.25, 0.2], label: "Take a breath" },
  lamp: { center: [0.12, DESK_TOP + 0.36, -2.94], size: [0.36, 0.72, 0.36], label: "Desk lamp" },
  cat: { center: [13.05, 0.15, 0.5], size: [0.36, 0.3, 0.36], label: "Pet the cat" },
  hearth: { center: [14.05, 0.55, 1.6], size: [1.2, 1.1, 1.7], label: "The fire" },
  progress: { center: [4.78, 1.65, -1.35], size: [0.16, 1.2, 3.3], label: "Your progress" },
  kitchen: { center: [5.05, 1.0, 4.4], size: [0.7, 0.32, 0.8], label: "Take a break" },
  mirror: { center: [COLLEGE.mirror.x, UPPER.y + COLLEGE.mirror.foot + COLLEGE.mirror.h / 2, COLLEGE.mirror.z - 0.03], size: [0.72, 1.92, 0.08], label: "Practise an interview" },
  globe: { center: [COLLEGE.globe.x, UPPER.y + 0.78, COLLEGE.globe.z], size: [0.56, 1.1, 0.56], label: "The atlas" },
  telescope: { center: [COLLEGE.telescope.x, UPPER.y + 1.0, COLLEGE.telescope.z], size: [1.1, 1.75, 0.8], label: "Look for funding" },
  bedlamp: { center: [-0.95, UPPER.y + 0.78, -3.22], size: [0.28, 0.42, 0.28], label: "Bedside lamp" },
  firepit: { center: [9.7, UPPER.y + 0.45, 2.1], size: [1.0, 0.9, 1.0], label: "The fire bowl" },
  mailbox: { center: [4.2, 1.28, 24.8], size: [0.6, 0.5, 0.5], label: "Check the post" },
  door: { center: [4.44, 1.15, 1.05], size: [0.14, 2.3, 2.1], label: "Go anywhere" },
};

/** The parts of the room. Each station belongs to one; the index groups by them. */
export const ZONES = [
  { id: "desk", title: "The desk" },
  { id: "wall", title: "The back wall" },
  { id: "shelves", title: "The shelves" },
  { id: "commons", title: "The commons" },
  { id: "upper", title: "The college room, upstairs" },
  { id: "room", title: "Around the house" },
] as const;

export type ZoneId = (typeof ZONES)[number]["id"];

/**
 * The app, as places in the room. Order is the index's order; `key` flies
 * there; `side` is where the panel sits so it never covers the object, and
 * `place` names the object, the way a label on a museum wall would.
 */
export const STATIONS: Array<{
  id: StationId;
  title: string;
  key: string;
  zone: ZoneId;
  place: string;
  side: "left" | "right" | "center";
}> = [
  { id: "laptop", title: "Focus", key: "1", zone: "desk", place: "The laptop", side: "right" },
  { id: "notebook", title: "Essays", key: "3", zone: "desk", place: "The binder", side: "right" },
  { id: "phone", title: "Messages", key: "4", zone: "desk", place: "Your phone", side: "right" },
  { id: "compass", title: "Journey", key: "5", zone: "desk", place: "The compass", side: "right" },
  { id: "clock", title: "Today", key: "6", zone: "wall", place: "The clock", side: "right" },
  { id: "calendar", title: "This week", key: "7", zone: "wall", place: "The calendar", side: "right" },
  { id: "pinboard", title: "Colleges", key: "8", zone: "wall", place: "The pinboard", side: "right" },
  { id: "shelves", title: "Documents", key: "9", zone: "shelves", place: "The binders", side: "right" },
  { id: "books", title: "Test prep", key: "0", zone: "shelves", place: "The prep books", side: "right" },
  { id: "trophy", title: "Activities", key: "A", zone: "shelves", place: "The trophy", side: "right" },
  { id: "board", title: "Plan", key: "2", zone: "commons", place: "The chalkboard", side: "right" },
  { id: "reader", title: "News", key: "N", zone: "commons", place: "The reading chair", side: "right" },
  { id: "cassette", title: "Sound", key: "S", zone: "commons", place: "The cassette player", side: "right" },
  { id: "progress", title: "Progress", key: "P", zone: "commons", place: "The gallery wall", side: "right" },
  { id: "kitchen", title: "Break", key: "K", zone: "commons", place: "The tea counter", side: "right" },
  { id: "mirror", title: "Interview", key: "I", zone: "upper", place: "The long mirror", side: "right" },
  { id: "globe", title: "Atlas", key: "G", zone: "upper", place: "The globe", side: "right" },
  { id: "telescope", title: "Funding", key: "O", zone: "upper", place: "The telescope", side: "right" },
  { id: "window", title: "Breathe", key: "W", zone: "room", place: "The window", side: "center" },
  { id: "door", title: "Directory", key: "D", zone: "room", place: "Beside the door", side: "left" },
];

/** The station a key press flies to, if any. Letters match either case. */
export const stationForKey = (key: string) =>
  key.length === 1 ? STATIONS.find((s) => s.key === key.toUpperCase()) : undefined;

export const isStation = (id: HotspotId): id is StationId => STATIONS.some((s) => s.id === id);

/**
 * The key light, through the window: the sun by day, the moon at night. Its
 * shadows and the shafts of light in the air are both worked from this.
 */
export const SUN = { pos: [-0.6, 6.4, -10.5] as Vec3, target: [1.2, 0, -0.4] as Vec3 };

/** Pathforge's editorial blue, the room's one accent. */
export const BLUE = "#4465d8";
