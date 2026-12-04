/**
 * Pathforge avatars, version 2: build-your-own characters.
 *
 * WHAT IS STORED
 *
 * `profiles.avatar_url` holds `pf2:` followed by one base-36 character per
 * trait, in the order of `FIELDS`. Thirty-five traits fit in thirty-nine
 * characters, so the column, the RPCs that return it and every cache that
 * copies it keep working unchanged. The previous `pf:<face>:<palette>` tokens still parse:
 * they resolve to a generated character so nobody is left on the old art.
 *
 * WHY INDICES AND NOT NAMES
 *
 * The code is an index into each option list, which keeps it short enough to
 * travel in every profile row. The cost is that the lists are append-only:
 * reordering or deleting an entry silently changes everyone who picked a later
 * one. Add new options at the end of a list, never in the middle.
 *
 * WHY NO PHOTOS
 *
 * Most Pathforge users are under 18. Characters instead of uploaded photos means
 * there is no face to leak and nothing to moderate, and every list in the app
 * gets art of the same weight instead of a mix of selfies and grey initials.
 */

export const AVATAR_V2_PREFIX = "pf2:";

export interface Option {
  id: string;
  label: string;
}

export interface Swatch {
  hex: string;
  label: string;
}

const opts = (pairs: [string, string][]): Option[] =>
  pairs.map(([id, label]) => ({ id, label }));
const sw = (pairs: [string, string][]): Swatch[] =>
  pairs.map(([hex, label]) => ({ hex, label }));

/* ------------------------------------------------------------------ colours */

export const SKIN_TONES = sw([
  ["#FFE3D1", "Porcelain"],
  ["#FCD5BA", "Ivory"],
  ["#F4C2A1", "Peach"],
  ["#E9AC84", "Sand"],
  ["#D9956A", "Honey"],
  ["#C27E52", "Caramel"],
  ["#A86A42", "Bronze"],
  ["#8A5333", "Chestnut"],
  ["#6E3F26", "Cocoa"],
  ["#4F2C1B", "Deep"],
]);

export const HAIR_COLORS = sw([
  ["#1F1A17", "Black"],
  ["#3A2A22", "Soft black"],
  ["#55351F", "Dark brown"],
  ["#7A4A2C", "Brown"],
  ["#9A5A2E", "Chestnut"],
  ["#B5482A", "Auburn"],
  ["#DD7034", "Ginger"],
  ["#CC9550", "Honey"],
  ["#E9C46A", "Blonde"],
  ["#F3E3B0", "Platinum"],
  ["#A8A29E", "Silver"],
  ["#EDEBE7", "White"],
  ["#FF5FA8", "Bubblegum"],
  ["#9B5CF6", "Violet"],
  ["#3B82F6", "Electric blue"],
  ["#14B8A6", "Teal"],
  ["#22C55E", "Slime"],
  ["#EF4444", "Cherry"],
  ["#C4B5FD", "Lilac"],
  ["#7DE3C0", "Mint"],
]);

export const EYE_COLORS = sw([
  ["#3B2416", "Dark brown"],
  ["#6B3E1E", "Brown"],
  ["#8A6A2F", "Hazel"],
  ["#3E8E5A", "Green"],
  ["#3C7DD9", "Blue"],
  ["#7C8A99", "Grey"],
  ["#B7791F", "Amber"],
  ["#7C5AC9", "Violet"],
]);

/** Clothes, hats, frames. Vivid first, then the neutrals people actually wear. */
export const ACCENT_COLORS = sw([
  ["#FF4D5E", "Cherry"],
  ["#FF7A45", "Tangerine"],
  ["#FFB020", "Marigold"],
  ["#FFD93D", "Sunshine"],
  ["#8BD346", "Lime"],
  ["#2ECC8F", "Mint"],
  ["#14B8C4", "Lagoon"],
  ["#3D8BFF", "Sky"],
  ["#4465D8", "Pathforge blue"],
  ["#7B5CFF", "Grape"],
  ["#C060F0", "Orchid"],
  ["#FF5FA8", "Bubblegum"],
  ["#1E2A55", "Navy"],
  ["#23262F", "Ink"],
  ["#F4F2EE", "Chalk"],
  ["#9AA3AF", "Heather"],
  ["#8E2A3B", "Maroon"],
  ["#5E7A3A", "Olive"],
  ["#C8915A", "Camel"],
  ["#4A78B5", "Denim"],
  ["#B9A6FF", "Lavender"],
  ["#FF8A80", "Coral"],
  ["#E0B341", "Gold"],
  ["#1F6B4F", "Forest"],
]);

export const BG_COLORS = sw([
  ["#FFD93D", "Sunshine"],
  ["#FF8FB8", "Bubblegum"],
  ["#7DD3FC", "Sky"],
  ["#86EFAC", "Mint"],
  ["#C4B5FD", "Lavender"],
  ["#FFB38A", "Peach"],
  ["#5B7CFA", "Pathforge blue"],
  ["#FF5A5F", "Coral"],
  ["#2DD4BF", "Lagoon"],
  ["#A3E635", "Lime"],
  ["#F472B6", "Pink"],
  ["#FB923C", "Orange"],
  ["#1E2A55", "Midnight"],
  ["#3A3F4C", "Charcoal"],
  ["#E9E6DF", "Paper"],
  ["#9F7AEA", "Purple"],
  ["#FDE68A", "Butter"],
  ["#FCA5A5", "Blush"],
  ["#0F766E", "Deep teal"],
  ["#6D28D9", "Grape"],
]);

/* ------------------------------------------------------------------ options */

export const FACE_SHAPES = opts([
  ["round", "Round"],
  ["oval", "Oval"],
  ["square", "Square"],
  ["heart", "Heart"],
  ["long", "Long"],
  ["soft", "Soft"],
  ["diamond", "Diamond"],
]);

export const EYE_STYLES = opts([
  ["classic", "Classic"],
  ["almond", "Almond"],
  ["big", "Big and bright"],
  ["sleepy", "Sleepy"],
  ["happy", "Happy"],
  ["wink", "Wink"],
  ["lashes", "Lashes"],
  ["starry", "Starry"],
  ["glance", "Side-eye"],
  ["focused", "Focused"],
  ["monolid", "Monolid"],
  ["hearts", "Heart eyes"],
]);

export const BROW_STYLES = opts([
  ["natural", "Natural"],
  ["thick", "Thick"],
  ["arched", "Arched"],
  ["raised", "Raised"],
  ["fierce", "Fierce"],
  ["worried", "Worried"],
  ["straight", "Straight"],
  ["bushy", "Bushy"],
  ["slit", "Slit"],
]);

export const NOSE_STYLES = opts([
  ["button", "Button"],
  ["curve", "Curve"],
  ["round", "Round"],
  ["pointed", "Pointed"],
  ["wide", "Wide"],
  ["tiny", "Tiny"],
]);

export const MOUTH_STYLES = opts([
  ["smile", "Smile"],
  ["grin", "Grin"],
  ["laugh", "Laugh"],
  ["smirk", "Smirk"],
  ["neutral", "Chill"],
  ["wow", "Wow"],
  ["tongue", "Tongue out"],
  ["braces", "Braces"],
  ["cheeky", "Cheeky"],
  ["pucker", "Pucker"],
  ["gap", "Gap tooth"],
  ["lips", "Glossy"],
]);

export const HAIR_STYLES = opts([
  ["bald", "Bald"],
  ["buzz", "Buzz cut"],
  ["crop", "Crop"],
  ["sidepart", "Side part"],
  ["quiff", "Quiff"],
  ["curlytop", "Curly top"],
  ["afro", "Afro"],
  ["mohawk", "Mohawk"],
  ["spiky", "Spiky"],
  ["curtains", "Curtains"],
  ["long", "Long"],
  ["wavy", "Long waves"],
  ["bob", "Bob"],
  ["pixie", "Pixie"],
  ["ponytail", "Ponytail"],
  ["topbun", "Top bun"],
  ["spacebuns", "Space buns"],
  ["pigtails", "Pigtails"],
  ["braids", "Braids"],
  ["locs", "Locs"],
  ["manbun", "Man bun"],
  ["curlylong", "Long curls"],
  ["twists", "Twists"],
  ["slick", "Slicked back"],
  ["shag", "Shag"],
  ["bowl", "Bowl cut"],
  ["fauxhawk", "Faux hawk"],
  ["highpony", "High ponytail"],
  ["bantu", "Bantu knots"],
  ["cornrows", "Cornrows"],
  ["sidebraid", "Side braid"],
  ["waves", "360 waves"],
]);

export const FACIAL_HAIR = opts([
  ["none", "None"],
  ["stubble", "Stubble"],
  ["mustache", "Mustache"],
  ["goatee", "Goatee"],
  ["beard", "Full beard"],
  ["chinstrap", "Chinstrap"],
  ["vandyke", "Van Dyke"],
]);

export const GLASSES = opts([
  ["none", "None"],
  ["round", "Round"],
  ["square", "Square"],
  ["bold", "Bold frames"],
  ["cateye", "Cat-eye"],
  ["aviator", "Aviators"],
  ["shades", "Shades"],
  ["hearts", "Heart shades"],
  ["stars", "Star shades"],
  ["visor", "Visor"],
  ["rimless", "Rimless"],
  ["retro", "Retro tint"],
  ["goggles", "Ski goggles"],
  ["monocle", "Monocle"],
]);

export const HEADWEAR = opts([
  ["none", "None"],
  ["beanie", "Beanie"],
  ["pombeanie", "Pom beanie"],
  ["cap", "Cap"],
  ["backcap", "Backwards cap"],
  ["bucket", "Bucket hat"],
  ["grad", "Grad cap"],
  ["headphones", "Headphones"],
  ["headband", "Headband"],
  ["crown", "Crown"],
  ["flowers", "Flower crown"],
  ["catears", "Cat ears"],
  ["beret", "Beret"],
  ["hijab", "Hijab"],
  ["turban", "Turban"],
  ["halo", "Halo"],
  ["visor", "Sun visor"],
  ["bow", "Hair bow"],
  ["tiara", "Tiara"],
  ["party", "Party hat"],
  ["bandana", "Bandana"],
  ["sunnies", "Shades on head"],
  ["headset", "Gaming headset"],
  ["clips", "Hair clips"],
]);

export const EARRINGS = opts([
  ["none", "None"],
  ["goldstud", "Gold studs"],
  ["silverstud", "Silver studs"],
  ["goldhoop", "Gold hoops"],
  ["silverhoop", "Silver hoops"],
  ["pearl", "Pearls"],
  ["star", "Stars"],
  ["drops", "Gem drops"],
  ["hearts", "Hearts"],
  ["cuff", "Ear cuffs"],
  ["moons", "Moons"],
]);

export const FACE_MARKS = opts([
  ["none", "None"],
  ["rosy", "Rosy cheeks"],
  ["freckles", "Freckles"],
  ["mole", "Beauty mark"],
  ["bandage", "Bandage"],
  ["sticker", "Star sticker"],
  ["eyeblack", "Game day"],
  ["dimples", "Dimples"],
  ["cheekhearts", "Cheek hearts"],
  ["glitter", "Glitter"],
  ["rainbow", "Rainbow paint"],
]);

export const OUTFITS = opts([
  ["tee", "Tee"],
  ["hoodie", "Hoodie"],
  ["varsity", "Varsity jacket"],
  ["shirt", "Button-up"],
  ["blazer", "Blazer"],
  ["turtleneck", "Turtleneck"],
  ["denim", "Denim jacket"],
  ["puffer", "Puffer"],
  ["overalls", "Overalls"],
  ["jersey", "Jersey"],
  ["gown", "Grad gown"],
  ["stripes", "Striped tee"],
  ["sweater", "Sweater"],
  ["labcoat", "Lab coat"],
  ["polo", "Polo"],
  ["flannel", "Flannel"],
  ["track", "Track jacket"],
  ["cardigan", "Cardigan"],
  ["graphic", "Graphic tee"],
  ["tank", "Tank top"],
  ["ziphoodie", "Zip hoodie"],
  ["collegehoodie", "College hoodie"],
  ["crewneck", "Crest crewneck"],
  ["quarterzip", "Quarter-zip"],
  ["vest", "Sweater vest"],
  ["rugby", "Rugby shirt"],
  ["henley", "Henley"],
  ["schoolblazer", "School blazer"],
  ["tweed", "Tweed jacket"],
  ["preppy", "Sweater and collar"],
]);

export const NECKWEAR = opts([
  ["none", "None"],
  ["chain", "Gold chain"],
  ["pearls", "Pearls"],
  ["bowtie", "Bow tie"],
  ["tie", "Tie"],
  ["scarf", "Scarf"],
  ["lanyard", "Lanyard"],
  ["pendant", "Star pendant"],
  ["choker", "Choker"],
  ["phones", "Headphones"],
]);

/** Neckwear drawn in fixed colours, which therefore needs no colour picker. */
export const NECKWEAR_FIXED_COLOUR = new Set(["none", "chain", "pearls", "pendant"]);

export const BG_PATTERNS = opts([
  ["solid", "Solid"],
  ["rays", "Sunburst"],
  ["dots", "Dots"],
  ["confetti", "Confetti"],
  ["rings", "Rings"],
  ["sparkles", "Sparkles"],
  ["waves", "Waves"],
  ["hearts", "Hearts"],
  ["stars", "Stars"],
  ["checker", "Checker"],
  ["zigzag", "Zigzag"],
  ["library", "Library"],
  ["chalkboard", "Chalkboard"],
  ["campus", "Campus"],
]);

/** Lip colour. The first is no lipstick: the lips take their colour from the skin. */
export const LIP_COLORS = sw([
  ["#C98A82", "Natural"],
  ["#E0607E", "Rose"],
  ["#D7263D", "Red"],
  ["#C2185B", "Berry"],
  ["#FF7F7F", "Coral"],
  ["#B97A62", "Nude"],
  ["#8E3B5F", "Plum"],
  ["#5B2333", "Wine"],
  ["#FF9EC4", "Bubblegum"],
  ["#7B4BD8", "Violet"],
  ["#2B2D42", "Black"],
]);

/** Eyeshadow. The first is none. */
export const EYESHADOW = sw([
  ["#F4F2EE", "None"],
  ["#E9A0B4", "Pink"],
  ["#C38D6B", "Bronze"],
  ["#9C7BD9", "Lilac"],
  ["#5FA8D3", "Sky"],
  ["#7FB77E", "Sage"],
  ["#E8B04B", "Gold"],
  ["#B04A5A", "Mauve"],
  ["#4A4E5C", "Smoky"],
  ["#FF7A45", "Sunset"],
]);

export const PIERCINGS = opts([
  ["none", "None"],
  ["nosestud", "Nose stud"],
  ["nosering", "Nose ring"],
  ["septum", "Septum"],
  ["brow", "Brow bar"],
  ["lipring", "Lip ring"],
  ["labret", "Lip stud"],
  ["browstud", "Brow studs"],
]);

/** Colour through the hair, in a second hair colour. */
export const HAIR_DYE = opts([
  ["none", "None"],
  ["tips", "Dipped tips"],
  ["ombre", "Ombre"],
  ["streaks", "Highlights"],
  ["peekaboo", "Peekaboo"],
]);

/* ------------------------------------------------------------- full figure */

/** Body shape. The figure, and every garment on it, is cut to the build. */
export const BUILDS = opts([
  ["regular", "Regular"],
  ["slim", "Slim"],
  ["athletic", "Athletic"],
  ["curvy", "Curvy"],
  ["plus", "Plus"],
]);

export const BOTTOMS = opts([
  ["jeans", "Jeans"],
  ["chinos", "Chinos"],
  ["joggers", "Joggers"],
  ["shorts", "Shorts"],
  ["pleated", "Pleated skirt"],
  ["trousers", "Trousers"],
  ["cargos", "Cargos"],
  ["plaidskirt", "Plaid skirt"],
  ["wideleg", "Wide-leg"],
  ["ripped", "Ripped jeans"],
  ["leggings", "Leggings"],
  ["midi", "Midi skirt"],
]);

/** Washes of denim first, then neutrals, then colour. */
export const BOTTOM_COLORS = sw([
  ["#2F4C80", "Indigo"],
  ["#4F7DB8", "Mid wash"],
  ["#8EB1D9", "Light wash"],
  ["#26282F", "Black"],
  ["#4C505C", "Charcoal"],
  ["#9AA0A8", "Grey"],
  ["#C9B48A", "Khaki"],
  ["#E2DACB", "Stone"],
  ["#1E2A55", "Navy"],
  ["#5E6E3A", "Olive"],
  ["#6E4B36", "Brown"],
  ["#8E2A3B", "Burgundy"],
  ["#B33A3A", "Tartan red"],
  ["#2E6B4F", "Bottle green"],
  ["#F2EFE8", "White"],
  ["#E89AB8", "Pink"],
  ["#B9A6FF", "Lilac"],
  ["#F2C14E", "Mustard"],
]);

export const SHOES = opts([
  ["sneakers", "Sneakers"],
  ["hightops", "High-tops"],
  ["loafers", "Loafers"],
  ["boots", "Boots"],
  ["oxfords", "Oxfords"],
  ["runners", "Runners"],
  ["slides", "Slides"],
  ["maryjanes", "Mary Janes"],
  ["platforms", "Platforms"],
]);

export const SHOE_COLORS = sw([
  ["#F4F2EE", "White"],
  ["#23262F", "Black"],
  ["#6B4429", "Brown"],
  ["#B5835A", "Tan"],
  ["#7A2232", "Oxblood"],
  ["#1E2A55", "Navy"],
  ["#9AA3AF", "Grey"],
  ["#FF4D5E", "Red"],
  ["#FF8FB8", "Pink"],
  ["#5BA8F0", "Sky"],
  ["#2ECC8F", "Mint"],
  ["#FFC93D", "Yellow"],
  ["#9C7BD9", "Lilac"],
  ["#5E7A3A", "Olive"],
]);

/** How the character stands, as Snapchat's profile poses do. */
export const POSES = opts([
  ["relaxed", "Relaxed"],
  ["hips", "Hands on hips"],
  ["hip", "Hand on hip"],
  ["hi", "Waving"],
  ["peace", "Peace sign"],
  ["cheer", "Cheering"],
  ["flex", "Flexing"],
  ["thumbs", "Thumbs up"],
  ["namaste", "Namaste"],
  ["think", "Thinking"],
  ["pockets", "Hands in pockets"],
]);

export const BAGS = opts([
  ["none", "None"],
  ["backpack", "Backpack"],
  ["tote", "Tote bag"],
  ["crossbody", "Crossbody"],
  ["books", "Books"],
]);

/* ------------------------------------------------------------------ config */

export interface AvatarConfig {
  skin: number;
  face: number;
  eyes: number;
  eyeColor: number;
  brows: number;
  nose: number;
  mouth: number;
  hair: number;
  hairColor: number;
  facialHair: number;
  glasses: number;
  glassesColor: number;
  headwear: number;
  headwearColor: number;
  earrings: number;
  marks: number;
  outfit: number;
  outfitColor: number;
  bg: number;
  bgPattern: number;
  neck: number;
  neckColor: number;
  lips: number;
  eyeshadow: number;
  piercing: number;
  hairDye: number;
  hairDyeColor: number;
  build: number;
  bottoms: number;
  bottomsColor: number;
  shoes: number;
  shoesColor: number;
  bag: number;
  bagColor: number;
  pose: number;
}

export type AvatarField = keyof AvatarConfig;

/**
 * Encoding order and the list each field indexes. Append-only, like the lists
 * themselves: a new trait goes on the end, and a short code from before it
 * existed decodes with that trait at its default.
 */
export const FIELDS: { key: AvatarField; size: number }[] = [
  { key: "skin", size: SKIN_TONES.length },
  { key: "face", size: FACE_SHAPES.length },
  { key: "eyes", size: EYE_STYLES.length },
  { key: "eyeColor", size: EYE_COLORS.length },
  { key: "brows", size: BROW_STYLES.length },
  { key: "nose", size: NOSE_STYLES.length },
  { key: "mouth", size: MOUTH_STYLES.length },
  { key: "hair", size: HAIR_STYLES.length },
  { key: "hairColor", size: HAIR_COLORS.length },
  { key: "facialHair", size: FACIAL_HAIR.length },
  { key: "glasses", size: GLASSES.length },
  { key: "glassesColor", size: ACCENT_COLORS.length },
  { key: "headwear", size: HEADWEAR.length },
  { key: "headwearColor", size: ACCENT_COLORS.length },
  { key: "earrings", size: EARRINGS.length },
  { key: "marks", size: FACE_MARKS.length },
  { key: "outfit", size: OUTFITS.length },
  { key: "outfitColor", size: ACCENT_COLORS.length },
  { key: "bg", size: BG_COLORS.length },
  { key: "bgPattern", size: BG_PATTERNS.length },
  { key: "neck", size: NECKWEAR.length },
  { key: "neckColor", size: ACCENT_COLORS.length },
  { key: "lips", size: LIP_COLORS.length },
  { key: "eyeshadow", size: EYESHADOW.length },
  { key: "piercing", size: PIERCINGS.length },
  { key: "hairDye", size: HAIR_DYE.length },
  { key: "hairDyeColor", size: HAIR_COLORS.length },
  { key: "build", size: BUILDS.length },
  { key: "bottoms", size: BOTTOMS.length },
  { key: "bottomsColor", size: BOTTOM_COLORS.length },
  { key: "shoes", size: SHOES.length },
  { key: "shoesColor", size: SHOE_COLORS.length },
  { key: "bag", size: BAGS.length },
  { key: "bagColor", size: ACCENT_COLORS.length },
  { key: "pose", size: POSES.length },
];

/**
 * Traits that existed when codes were first written. A code only carries the
 * traits after these when one of them differs from its default, so a
 * character without neckwear keeps the original twenty-character code that
 * a browser still running the previous release can read.
 */
const FIRST_RELEASE_FIELDS = 20;

// One base-36 character per trait: a list that outgrows 36 options would
// encode as two characters and shift every trait after it. Fail loudly in
// development instead of corrupting saved avatars.
if (import.meta.env?.DEV) {
  for (const f of FIELDS) {
    if (f.size > 36) throw new Error(`Avatar trait "${f.key}" has ${f.size} options; the code allows 36.`);
  }
}

export const DEFAULT_AVATAR: AvatarConfig = {
  skin: 3,
  face: 0,
  eyes: 0,
  eyeColor: 1,
  brows: 0,
  nose: 0,
  mouth: 0,
  hair: 3,
  hairColor: 2,
  facialHair: 0,
  glasses: 0,
  glassesColor: 13,
  headwear: 0,
  headwearColor: 8,
  earrings: 0,
  marks: 0,
  outfit: 1,
  outfitColor: 8,
  bg: 0,
  bgPattern: 0,
  neck: 0,
  neckColor: 0,
  lips: 0,
  eyeshadow: 0,
  piercing: 0,
  hairDye: 0,
  hairDyeColor: 12,
  build: 0,
  bottoms: 0,
  bottomsColor: 1,
  shoes: 0,
  shoesColor: 0,
  bag: 0,
  bagColor: 8,
  pose: 0,
};

export function encodeAvatar(c: AvatarConfig): string {
  const chars = FIELDS.map(({ key }) => (c[key] ?? DEFAULT_AVATAR[key]).toString(36));
  while (chars.length > FIRST_RELEASE_FIELDS && chars[chars.length - 1] === DEFAULT_AVATAR[FIELDS[chars.length - 1].key].toString(36)) {
    chars.pop();
  }
  return AVATAR_V2_PREFIX + chars.join("");
}

/**
 * Strict decode. Every character must be a valid index for its trait, so a
 * hand-edited or truncated value can never reach the renderer as an
 * out-of-range number. Missing trailing traits take their defaults.
 */
export function decodeAvatar(value: string | null | undefined): AvatarConfig | null {
  if (typeof value !== "string" || !value.startsWith(AVATAR_V2_PREFIX)) return null;
  const body = value.slice(AVATAR_V2_PREFIX.length);
  if (body.length === 0 || body.length > FIELDS.length) return null;
  const out: AvatarConfig = { ...DEFAULT_AVATAR };
  for (let i = 0; i < body.length; i++) {
    const n = parseInt(body[i], 36);
    const f = FIELDS[i];
    if (!Number.isInteger(n) || n < 0 || n >= f.size) return null;
    out[f.key] = n;
  }
  return out;
}

/* --------------------------------------------------------------- generation */

function fnv1a(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** mulberry32: tiny, fast, and the same sequence in every JS engine. */
export function seededRandom(seed: string): () => number {
  let a = fnv1a(seed) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (rnd: () => number, list: number[]) => list[Math.floor(rnd() * list.length)];
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** How many options of each trait a generated character may use. */
interface GenerateFrom {
  skin: number; face: number; eyeColor: number; nose: number; hair: number; hairColor: number;
  facialHair: number; accent: number; earrings: number; outfit: number; bg: number; bgPattern: number;
  /** Whether to draw neckwear at all. */
  neck: boolean;
  /** Whether to draw makeup, piercings and dyed hair at all. */
  extras: boolean;
  /** How many of each full-figure option to draw from: build, bottoms, shoes, bags. */
  figure: { build: number; bottoms: number; bottomColors: number; shoes: number; shoeColors: number; bags: number; bagColors: number; poses: number };
}

/** Everything there is: for Shuffle. */
const ALL_OPTIONS: GenerateFrom = {
  skin: SKIN_TONES.length, face: FACE_SHAPES.length, eyeColor: EYE_COLORS.length, nose: NOSE_STYLES.length,
  hair: HAIR_STYLES.length, hairColor: HAIR_COLORS.length, facialHair: FACIAL_HAIR.length,
  accent: ACCENT_COLORS.length, earrings: EARRINGS.length, outfit: OUTFITS.length, bg: BG_COLORS.length,
  bgPattern: BG_PATTERNS.length, neck: true, extras: true,
  figure: {
    build: BUILDS.length, bottoms: BOTTOMS.length, bottomColors: BOTTOM_COLORS.length, shoes: SHOES.length,
    shoeColors: SHOE_COLORS.length, bags: BAGS.length, bagColors: ACCENT_COLORS.length, poses: POSES.length,
  },
};

/**
 * The lists as they were at first release. A person who never picked an
 * avatar is shown one generated from their user id, and it has to stay the
 * same character as the lists grow, so their defaults keep drawing from
 * these counts and these alone.
 */
const FIRST_RELEASE_OPTIONS: GenerateFrom = {
  skin: 10, face: 7, eyeColor: 8, nose: 6, hair: 25, hairColor: 20, facialHair: 7,
  accent: 20, earrings: 7, outfit: 14, bg: 16, bgPattern: 7, neck: false, extras: false,
  // The full figure arrived later; these counts are frozen at that release.
  figure: { build: 5, bottoms: 12, bottomColors: 18, shoes: 9, shoeColors: 14, bags: 5, bagColors: 20, poses: 6 },
};

/**
 * A character that looks deliberate rather than random.
 *
 * Fully uniform picks produce a lot of clowns: violet hair, star shades, a
 * crown and a lab coat on one person. This draws the expressive traits only
 * some of the time and favours natural hair colours, so a generated default is
 * something a student might plausibly have chosen for themselves.
 */
export function generateAvatar(rnd: () => number, n: GenerateFrom = ALL_OPTIONS): AvatarConfig {
  const naturalHair = range(12);
  const vividHair = range(n.hairColor).filter((i) => i >= 12);
  const friendlyEyes = [0, 0, 1, 2, 3, 4, 6, 7, 8, 10];
  const friendlyMouths = [0, 0, 1, 1, 2, 3, 6, 8, 10, 11];
  const everydayHats = [1, 2, 3, 4, 5, 7, 8, 12];
  const everydayGlasses = [1, 2, 3, 4, 5, 6];
  const outfitColors = range(n.accent);

  const hair = pick(rnd, range(n.hair).filter((i) => i !== 0 || rnd() < 0.3));
  // Property order is draw order: the seeded defaults depend on it.
  const out: AvatarConfig = {
    skin: Math.floor(rnd() * n.skin),
    face: Math.floor(rnd() * n.face),
    eyes: pick(rnd, friendlyEyes),
    eyeColor: Math.floor(rnd() * n.eyeColor),
    brows: pick(rnd, [0, 0, 1, 2, 3, 6, 7]),
    nose: Math.floor(rnd() * n.nose),
    mouth: pick(rnd, friendlyMouths),
    hair,
    hairColor: rnd() < 0.82 ? pick(rnd, naturalHair) : pick(rnd, vividHair),
    facialHair: rnd() < 0.18 ? 1 + Math.floor(rnd() * (n.facialHair - 1)) : 0,
    glasses: rnd() < 0.28 ? pick(rnd, everydayGlasses) : 0,
    glassesColor: pick(rnd, [13, 13, 12, 16, 18, 8, 0, 9]),
    headwear: rnd() < 0.22 ? pick(rnd, everydayHats) : 0,
    headwearColor: pick(rnd, outfitColors),
    earrings: rnd() < 0.3 ? 1 + Math.floor(rnd() * (n.earrings - 1)) : 0,
    marks: rnd() < 0.35 ? pick(rnd, [1, 2, 2, 3, 7]) : 0,
    outfit: Math.floor(rnd() * n.outfit),
    outfitColor: pick(rnd, outfitColors),
    bg: Math.floor(rnd() * n.bg),
    bgPattern: rnd() < 0.55 ? 0 : 1 + Math.floor(rnd() * (n.bgPattern - 1)),
    neck: 0,
    neckColor: 0,
    lips: 0,
    eyeshadow: 0,
    piercing: 0,
    hairDye: 0,
    hairDyeColor: DEFAULT_AVATAR.hairDyeColor,
    build: 0,
    bottoms: 0,
    bottomsColor: DEFAULT_AVATAR.bottomsColor,
    shoes: 0,
    shoesColor: 0,
    bag: 0,
    bagColor: DEFAULT_AVATAR.bagColor,
    pose: 0,
  };
  if (n.neck && rnd() < 0.25) {
    out.neck = 1 + Math.floor(rnd() * (NECKWEAR.length - 1));
    out.neckColor = pick(rnd, outfitColors);
  }
  if (n.extras) {
    if (rnd() < 0.2) out.lips = 1 + Math.floor(rnd() * (LIP_COLORS.length - 1));
    if (rnd() < 0.12) out.eyeshadow = 1 + Math.floor(rnd() * (EYESHADOW.length - 1));
    if (rnd() < 0.1) out.piercing = 1 + Math.floor(rnd() * (PIERCINGS.length - 1));
    if (rnd() < 0.14) {
      out.hairDye = 1 + Math.floor(rnd() * (HAIR_DYE.length - 1));
      out.hairDyeColor = Math.floor(rnd() * HAIR_COLORS.length);
    }
  }
  // The full figure is drawn last of all, so adding it changed nobody's face
  // or outfit. Everyday clothes are favoured over the statement pieces.
  const f = n.figure;
  const within = (list: number[], size: number) => {
    const ok = list.filter((i) => i < size);
    return ok.length ? ok : [0];
  };
  out.build = rnd() < 0.55 ? 0 : 1 + Math.floor(rnd() * (f.build - 1));
  out.bottoms = pick(rnd, within([0, 0, 0, 1, 1, 2, 2, 3, 4, 5, 5, 6, 7, 8, 9, 10, 11], f.bottoms));
  out.bottomsColor = pick(rnd, within([0, 0, 1, 1, 2, 3, 3, 4, 5, 6, 6, 7, 8, 8, 9, 10, 11, 12, 13], f.bottomColors));
  out.shoes = pick(rnd, within([0, 0, 0, 1, 1, 2, 3, 4, 5, 5, 6, 7, 8], f.shoes));
  out.shoesColor = pick(rnd, within([0, 0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 9, 10], f.shoeColors));
  if (rnd() < 0.34) {
    out.bag = 1 + Math.floor(rnd() * (f.bags - 1));
    out.bagColor = pick(rnd, outfitColors.filter((i) => i < f.bagColors));
  }
  // Most people stand relaxed; some strike a pose.
  if (rnd() < 0.3) out.pose = 1 + Math.floor(rnd() * (f.poses - 1));
  return out;
}

/** Stable per-person default: the same character on every device, no write needed. */
export function defaultAvatarFor(seed: string): AvatarConfig {
  return generateAvatar(seededRandom(seed || "pathforge"), FIRST_RELEASE_OPTIONS);
}

/** Map of trait to its option list, for the editor. */
export const OPTION_COUNTS: Record<AvatarField, number> = Object.fromEntries(
  FIELDS.map(({ key, size }) => [key, size]),
) as Record<AvatarField, number>;
