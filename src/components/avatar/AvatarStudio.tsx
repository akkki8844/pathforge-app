import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MutableRefObject, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import {
  Backpack, Check, ChevronLeft, ChevronRight, Dices, Download, Eye, Gem, Glasses, Hand, Image as ImageIcon, PersonStanding,
  Redo2, Scissors, Shirt, Shuffle, Undo2, X, ZoomIn, ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { luminance } from "@/lib/avatar/color";
import { avatarPng } from "@/lib/avatar/cache";
import { LONG_STYLES } from "@/lib/avatar/hair";
import { AvatarImage } from "./AvatarImage";
import { AVATAR_VIEWBOX } from "@/lib/avatar/render";
import {
  ACCENT_COLORS, BAGS, BG_COLORS, BG_PATTERNS, BOTTOM_COLORS, BOTTOMS, BROW_STYLES, BUILDS, EARRINGS, EYE_COLORS,
  EYE_STYLES, EYESHADOW, FACE_MARKS, FACE_SHAPES, FACIAL_HAIR, GLASSES, HAIR_COLORS, HAIR_DYE, HAIR_STYLES, HEADWEAR,
  LIP_COLORS, MOUTH_STYLES, NECKWEAR, NECKWEAR_FIXED_COLOUR, NOSE_STYLES, OUTFITS, PIERCINGS, POSES, SHOE_COLORS, SHOES,
  SKIN_TONES, encodeAvatar, generateAvatar, type AvatarConfig, type AvatarField, type Option, type Swatch,
} from "@/lib/avatar/schema";
import { LiveAvatar, type LiveAvatarHandle } from "./LiveAvatar";

type Section =
  | {
      kind: "tiles";
      field: AvatarField;
      title: string;
      options: Option[];
      viewBox: string;
      /** Portrait tiles, for things worn on the body. */
      tall?: boolean;
      hideWhen?: (c: AvatarConfig) => boolean;
    }
  | {
      kind: "swatches";
      field: AvatarField;
      title: string;
      swatches: Swatch[];
      hideWhen?: (c: AvatarConfig) => boolean;
      /** The first swatch means "none" and is drawn as an empty, crossed circle. */
      firstIsNone?: boolean;
    };

/** Framings for option tiles, so the thing being chosen fills the tile. Tall ones are 3:5. */
const VB = {
  face: "30 30 140 140",
  marks: "56 76 88 88",
  eyes: "66 70 68 68",
  brows: "64 60 72 72",
  nose: "74 90 52 52",
  mouth: "72 100 56 56",
  beard: "48 80 104 104",
  glasses: "56 62 88 88",
  head: "28 8 144 144",
  ears: "28 78 58 58",
  piercing: "72 64 64 64",
  build: "-16 22 232 386",
  pose: "-16 8 232 386",
  top: "25 76 150 250",
  neck: "40 116 120 200",
  bottoms: "25 170 150 250",
  shoes: "52 350 96 96",
  bag: "-6 84 212 352",
  full: AVATAR_VIEWBOX,
};

/** A part of the drawing, as [x, y, width, height]. */
type Region = [number, number, number, number];

/** The whole figure, hat to shadow. */
const FULL: Region = [-20, -4, 240, 420];

/**
 * Where the camera goes for each category when zoomed in: close on the eyes
 * for eyes, the legs for trousers, the feet for shoes.
 */
const FOCUS: Record<string, Region> = {
  face: [36, 30, 128, 128],
  hair: [24, 4, 152, 152],
  eyes: [58, 62, 84, 84],
  mouth: [60, 80, 80, 80],
  makeup: [54, 64, 92, 92],
  beard: [40, 58, 120, 120],
  glasses: [48, 54, 104, 104],
  hats: [20, -2, 160, 160],
  jewel: [30, 50, 140, 140],
  body: FULL,
  tops: [10, 104, 180, 200],
  bottoms: [20, 236, 160, 180],
  shoes: [36, 340, 128, 80],
  bags: [-6, 100, 212, 260],
  pose: FULL,
  bg: FULL,
};

/**
 * `region` grown about its centre to at least `min` units tall. On a big
 * screen a close-up of the eyes alone would fill a monitor; there the camera
 * stops at about head and shoulders.
 */
function atLeast([x, y, w, h]: Region, min: number): Region {
  if (h >= min) return [x, y, w, h];
  const k = min / h;
  const nh = h * k;
  // Grown about its centre, but kept inside the figure: zooming to the shoes
  // shows the shoes, not the knees above them.
  const top = Math.max(FULL[1], Math.min(y + (h - nh) / 2, FULL[1] + FULL[3] - nh));
  return [x + (w - w * k) / 2, top, w * k, nh];
}

/**
 * A viewBox for `region` with the element's own aspect, the region fitted in
 * the band between `top` and `bottom` pixels of padding (where the toolbar
 * floats) and centred across.
 */
function fit([x, y, w, h]: Region, W: number, H: number, top: number, bottom: number): string {
  const band = Math.max(1, H - top - bottom);
  const s = Math.max((w * 1.06) / Math.max(1, W), (h * 1.06) / band);
  const vw = W * s;
  const vh = H * s;
  const vx = x + w / 2 - vw / 2;
  const vy = y + h / 2 - (top + band / 2) * s;
  return [vx, vy, vw, vh].map((v) => v.toFixed(2)).join(" ");
}

/* Category icons, drawn in the same stroke style as the rest of the app's
   icons, for the parts lucide has no icon for. */
const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
    {children}
  </svg>
);
const FaceIcon = () => (
  <Icon>
    <path d="M12 3c4.2 0 7 3.1 7 7.6 0 5.2-3.3 10.4-7 10.4s-7-5.2-7-10.4C5 6.1 7.8 3 12 3z" />
    <path d="M9.4 14.6c.8.8 1.7 1.2 2.6 1.2s1.8-.4 2.6-1.2" />
    <path d="M9.5 10.5h.01M14.5 10.5h.01" />
  </Icon>
);
const LipsIcon = () => (
  <Icon>
    <path d="M2.5 12c2.6-2.7 5.2-4.2 6.8-3.4.9.4 1.8.4 2.7 0s1.8-.4 2.7 0c1.6-.8 4.2.7 6.8 3.4-2.6 3.1-5.8 4.7-9.5 4.7S5.1 15.1 2.5 12z" />
    <path d="M2.5 12h19" />
  </Icon>
);
const LipstickIcon = () => (
  <Icon>
    <path d="M8.5 11h7v10h-7z" />
    <path d="M10 11V6.5L14 3v8" />
    <path d="M8.5 15h7" />
  </Icon>
);
const MustacheIcon = () => (
  <Icon>
    <path d="M12 10.5c-1.6-2.2-4.4-2.8-6.6-1.2C3.7 10.6 3.1 13 4.2 14.2c1.7-1.6 4-1.9 7.8-1.9s6.1.3 7.8 1.9c1.1-1.2.5-3.6-1.2-4.9-2.2-1.6-5-1-6.6 1.2z" />
  </Icon>
);
const CapIcon = () => (
  <Icon>
    <path d="M4 15.5C4 10 7.6 6 12 6s8 4 8 9.5" />
    <path d="M2 15.5h13.5c2.6 0 4.7.8 6.5 2.2" />
    <path d="M12 6V4" />
  </Icon>
);
const TrousersIcon = () => (
  <Icon>
    <path d="M6 3h12l1 18h-5l-2-11-2 11H5z" />
    <path d="M6 7h12" />
  </Icon>
);
const ShoeIcon = () => (
  <Icon>
    <path d="M3 17v-6.5c0-1 1-1.5 2-1.5 1.4 0 2.4.8 3.4 1.8 1.4 1.4 3 2.2 5.2 2.6l4.8.9c1.6.3 2.6 1.4 2.6 2.7V17z" />
    <path d="M3 17v2h18v-2" />
    <path d="M10 12l1.5-1.5M12.5 13.2l1.4-1.6" />
  </Icon>
);

interface Tab {
  id: string;
  label: string;
  icon: ReactNode;
  sections: Section[];
  /** A line under the options, for something the options do not say. */
  note?: (c: AvatarConfig) => string | null;
  /** A one-tap way past whatever the note is about. */
  fix?: { label: string; when: (c: AvatarConfig) => boolean; apply: (c: AvatarConfig) => AvatarConfig; field: AvatarField };
}

/** Outfits that come with their own trousers, or cover the legs. */
const OVERALLS = OUTFITS.findIndex((o) => o.id === "overalls");
const LONG_TOPS = new Set(OUTFITS.map((o, i) => (["gown", "labcoat", "overalls"].includes(o.id) ? i : -1)).filter((i) => i >= 0));

const TEE = Math.max(0, OUTFITS.findIndex((o) => o.id === "tee"));

const TABS: Record<string, Tab> = {
  face: {
    id: "face", label: "Face", icon: <FaceIcon />,
    sections: [
      { kind: "swatches", field: "skin", title: "Skin tone", swatches: SKIN_TONES },
      { kind: "tiles", field: "face", title: "Face shape", options: FACE_SHAPES, viewBox: VB.face },
      { kind: "tiles", field: "marks", title: "Details", options: FACE_MARKS, viewBox: VB.marks },
    ],
  },
  hair: {
    id: "hair", label: "Hair", icon: <Scissors className="h-5 w-5" aria-hidden />,
    sections: [
      { kind: "swatches", field: "hairColor", title: "Colour", swatches: HAIR_COLORS },
      { kind: "tiles", field: "hair", title: "Style", options: HAIR_STYLES, viewBox: VB.head },
      { kind: "tiles", field: "hairDye", title: "Dye", options: HAIR_DYE, viewBox: VB.head, hideWhen: (c) => c.hair === 0 },
      { kind: "swatches", field: "hairDyeColor", title: "Dye colour", swatches: HAIR_COLORS, hideWhen: (c) => c.hairDye === 0 || c.hair === 0 },
    ],
  },
  eyes: {
    id: "eyes", label: "Eyes", icon: <Eye className="h-5 w-5" aria-hidden />,
    sections: [
      { kind: "tiles", field: "eyes", title: "Shape", options: EYE_STYLES, viewBox: VB.eyes },
      { kind: "swatches", field: "eyeColor", title: "Colour", swatches: EYE_COLORS },
      { kind: "tiles", field: "brows", title: "Brows", options: BROW_STYLES, viewBox: VB.brows },
    ],
  },
  mouth: {
    id: "mouth", label: "Mouth", icon: <LipsIcon />,
    sections: [
      { kind: "tiles", field: "mouth", title: "Mouth", options: MOUTH_STYLES, viewBox: VB.mouth },
      { kind: "tiles", field: "nose", title: "Nose", options: NOSE_STYLES, viewBox: VB.nose },
    ],
  },
  makeup: {
    id: "makeup", label: "Makeup", icon: <LipstickIcon />,
    sections: [
      { kind: "swatches", field: "lips", title: "Lips", swatches: LIP_COLORS },
      { kind: "swatches", field: "eyeshadow", title: "Eyeshadow", swatches: EYESHADOW, firstIsNone: true },
    ],
  },
  beard: {
    id: "beard", label: "Beard", icon: <MustacheIcon />,
    sections: [{ kind: "tiles", field: "facialHair", title: "Style", options: FACIAL_HAIR, viewBox: VB.beard }],
    note: () => "Facial hair takes its colour from your hair.",
  },
  body: {
    id: "body", label: "Body", icon: <PersonStanding className="h-5 w-5" aria-hidden />,
    sections: [
      { kind: "tiles", field: "build", title: "Build", options: BUILDS, viewBox: VB.build, tall: true },
      { kind: "swatches", field: "skin", title: "Skin tone", swatches: SKIN_TONES },
    ],
    note: () => "Every outfit is cut to fit the build you choose.",
  },
  tops: {
    id: "tops", label: "Tops", icon: <Shirt className="h-5 w-5" aria-hidden />,
    sections: [
      { kind: "swatches", field: "outfitColor", title: "Colour", swatches: ACCENT_COLORS },
      { kind: "tiles", field: "outfit", title: "Style", options: OUTFITS, viewBox: VB.top, tall: true },
      { kind: "tiles", field: "neck", title: "Neckwear", options: NECKWEAR, viewBox: VB.neck, tall: true },
      {
        kind: "swatches", field: "neckColor", title: "Neckwear colour", swatches: ACCENT_COLORS,
        hideWhen: (c) => NECKWEAR_FIXED_COLOUR.has(NECKWEAR[c.neck]?.id ?? "none"),
      },
    ],
  },
  bottoms: {
    id: "bottoms", label: "Bottoms", icon: <TrousersIcon />,
    sections: [
      { kind: "swatches", field: "bottomsColor", title: "Colour", swatches: BOTTOM_COLORS, hideWhen: (c) => c.outfit === OVERALLS },
      { kind: "tiles", field: "bottoms", title: "Style", options: BOTTOMS, viewBox: VB.bottoms, tall: true, hideWhen: (c) => c.outfit === OVERALLS },
    ],
    note: (c) => (c.outfit === OVERALLS ? "Overalls come with their own trousers." : null),
    fix: { label: "Wear a tee instead", when: (c) => c.outfit === OVERALLS, apply: (c) => ({ ...c, outfit: TEE }), field: "outfit" },
  },
  shoes: {
    id: "shoes", label: "Shoes", icon: <ShoeIcon />,
    sections: [
      { kind: "swatches", field: "shoesColor", title: "Colour", swatches: SHOE_COLORS },
      { kind: "tiles", field: "shoes", title: "Style", options: SHOES, viewBox: VB.shoes },
    ],
  },
  glasses: {
    id: "glasses", label: "Glasses", icon: <Glasses className="h-5 w-5" aria-hidden />,
    sections: [
      { kind: "tiles", field: "glasses", title: "Frames", options: GLASSES, viewBox: VB.glasses },
      { kind: "swatches", field: "glassesColor", title: "Colour", swatches: ACCENT_COLORS, hideWhen: (c) => c.glasses === 0 },
    ],
  },
  hats: {
    id: "hats", label: "Hats", icon: <CapIcon />,
    sections: [
      { kind: "tiles", field: "headwear", title: "Style", options: HEADWEAR, viewBox: VB.head },
      { kind: "swatches", field: "headwearColor", title: "Colour", swatches: ACCENT_COLORS, hideWhen: (c) => c.headwear === 0 },
    ],
  },
  jewel: {
    id: "jewel", label: "Jewellery", icon: <Gem className="h-5 w-5" aria-hidden />,
    sections: [
      { kind: "tiles", field: "earrings", title: "Earrings", options: EARRINGS, viewBox: VB.ears },
      { kind: "tiles", field: "piercing", title: "Piercings", options: PIERCINGS, viewBox: VB.piercing },
    ],
  },
  pose: {
    id: "pose", label: "Pose", icon: <Hand className="h-5 w-5" aria-hidden />,
    sections: [{ kind: "tiles", field: "pose", title: "Pose", options: POSES, viewBox: VB.pose, tall: true }],
    note: () => "Your pose shows in your profile picture too.",
  },
  bags: {
    id: "bags", label: "Bags", icon: <Backpack className="h-5 w-5" aria-hidden />,
    sections: [
      { kind: "tiles", field: "bag", title: "Carry", options: BAGS, viewBox: VB.bag, tall: true },
      { kind: "swatches", field: "bagColor", title: "Colour", swatches: ACCENT_COLORS, hideWhen: (c) => c.bag === 0 },
    ],
  },
  bg: {
    id: "bg", label: "Backdrop", icon: <ImageIcon className="h-5 w-5" aria-hidden />,
    sections: [
      { kind: "swatches", field: "bg", title: "Colour", swatches: BG_COLORS },
      { kind: "tiles", field: "bgPattern", title: "Pattern", options: BG_PATTERNS, viewBox: VB.full },
    ],
  },
};

/** Categories in three groups, and the order Back and Next walk them in. */
const GROUPS: { id: string; label: string; tabs: string[] }[] = [
  { id: "head", label: "Head", tabs: ["face", "hair", "eyes", "mouth", "makeup", "beard"] },
  { id: "style", label: "Style", tabs: ["body", "tops", "bottoms", "shoes"] },
  { id: "extras", label: "Extras", tabs: ["glasses", "hats", "jewel", "bags", "pose", "bg"] },
];
const ORDER = GROUPS.flatMap((g) => g.tabs);
const groupOf = (tab: string) => GROUPS.find((g) => g.tabs.includes(tab)) ?? GROUPS[0];

/** Headwear that hides hair or ears, by index in HEADWEAR. */
const HIDES_HAIR = new Set(HEADWEAR.map((h, i) => (["hijab", "turban", "beanie", "pombeanie", "bucket", "beret", "grad", "cap", "backcap"].includes(h.id) ? i : -1)).filter((i) => i >= 0));
const HIDES_EARS = new Set(HEADWEAR.map((h, i) => (["hijab", "headphones", "headset"].includes(h.id) ? i : -1)).filter((i) => i >= 0));

/**
 * Fields whose tiles show the character in the relaxed pose: those cropped
 * to the head, where a pose's fist at the chin, its tilt or its gaze would
 * hide or skew the very feature being picked, plus neckwear (the same fist
 * covers the neckline) and bags (a raised hand cannot carry a tote).
 */
const NEUTRAL_TILES = new Set<AvatarField>([
  "face", "marks", "hair", "hairDye", "eyes", "brows", "mouth", "nose", "facialHair", "glasses", "headwear", "earrings", "piercing",
  "neck", "bag",
]);

/**
 * The config to draw on an option tile. A tile has to show the option, so
 * anything currently hiding it comes off for the preview: hair tiles are drawn
 * hatless, earring tiles without a hijab or headphones, trousers without a
 * long coat over them.
 */
function tileConfig(draft: AvatarConfig, field: AvatarField, value: number): AvatarConfig {
  const next = { ...draft, [field]: value };
  if (NEUTRAL_TILES.has(field)) next.pose = 0;
  if ((field === "hair" || field === "hairColor" || field === "hairDye" || field === "hairDyeColor") && HIDES_HAIR.has(draft.headwear)) next.headwear = 0;
  if (field === "earrings" && HIDES_EARS.has(draft.headwear)) next.headwear = 0;
  if (field === "piercing") next.glasses = 0;
  // A hijab drapes over the neck.
  if (field === "neck" && HEADWEAR[draft.headwear]?.id === "hijab") next.headwear = 0;
  // A face shape is read from the forehead and jaw, which a hat hides, and
  // which long hair and a full beard cover from the sides and below.
  if (field === "face") {
    next.headwear = 0;
    if (JAW_HIDING_HAIR.has(draft.hair)) next.hair = BUZZ;
    if (JAW_HIDING_BEARD.has(draft.facialHair)) next.facialHair = 0;
  }
  if ((field === "bottoms" || field === "bottomsColor") && LONG_TOPS.has(draft.outfit)) next.outfit = TEE;
  return next;
}

const indexesOf = <T extends { id: string }>(list: T[], ids: string[]) =>
  new Set(list.map((o, i) => (ids.includes(o.id) ? i : -1)).filter((i) => i >= 0));
const JAW_HIDING_HAIR = indexesOf(HAIR_STYLES, [...LONG_STYLES, "afro", "curlylong"]);
const JAW_HIDING_BEARD = indexesOf(FACIAL_HAIR, ["beard", "chinstrap"]);
const BUZZ = Math.max(0, HAIR_STYLES.findIndex((h) => h.id === "buzz"));

/** True on a screen wide enough to show the stage beside the options. */
function useWide() {
  const query = "(min-width: 768px)";
  const [wide, setWide] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const on = () => setWide(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

/** Room left for the toolbar floating along the bottom of the stage. */
const TOOLBAR_SPACE = 76;
/** Wider than this and the backdrop would run out at the sides. */
const MAX_STAGE_ASPECT = 1.9;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: AvatarConfig;
  onSave: (next: AvatarConfig) => void;
}

/**
 * The avatar editor, full screen.
 *
 * The whole character stands on the left (on top, on a phone) in front of
 * its own backdrop. Options are on the right in three groups, Head, Style and
 * Extras, each a short rail of categories, with Back and Next to walk through
 * all of them in order. Every pick animates onto the character in its own way
 * and option tiles are drawn with the person's own character wearing each
 * option. The camera can zoom in on the part being edited and back out to
 * the whole figure.
 */
export function AvatarStudio({ open, onOpenChange, value, onSave }: Props) {
  const [draft, setDraft] = useState<AvatarConfig>(value);
  const [pop, setPop] = useState<AvatarField | null>(null);
  const [past, setPast] = useState<AvatarConfig[]>([]);
  const [future, setFuture] = useState<AvatarConfig[]>([]);
  const [tab, setTab] = useState(ORDER[0]);
  const [dir, setDir] = useState(1);
  const [busy, setBusy] = useState(false);
  const wide = useWide();
  // On a big screen the whole figure shows by default; on a phone the camera
  // follows the part being edited.
  const [zoomed, setZoomed] = useState(!wide);
  const [reveal, setReveal] = useState(false);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const live = useRef<LiveAvatarHandle>(null);
  // A callback ref: the dialog mounts its content a commit after `open`
  // turns true, so an effect keyed on `open` alone would find no element.
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const reduce = useReducedMotion();

  // Each opening starts from what is saved, not from a previous abandoned
  // edit. Done during render (React's derived-state pattern) rather than in an
  // effect, so the first frame of a reopened editor is already the fresh one.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(value);
      setPast([]);
      setFuture([]);
      setPop(null);
      setTab(ORDER[0]);
      setZoomed(!wide);
      setReveal(false);
    }
  }

  // The opening shot: on a big screen the camera starts on the face, as in
  // the profile picture, and pulls back to show the whole character; on a
  // phone it shows the whole character first, then moves in to the face.
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setReveal(true), reduce ? 0 : wide ? 380 : 1100);
    return () => window.clearTimeout(t);
  }, [open, wide, reduce]);

  // The stage's size, for a camera framing of the same shape.
  useLayoutEffect(() => {
    const el = stage;
    if (!open || !el) return;
    const measure = () => {
      // Layout size, not the bounding box: the dialog scales in as it
      // opens, and a box measured mid-animation would be too small.
      const rw = el.offsetWidth;
      const rh = el.offsetHeight;
      if (rw < 2 || rh < 2) return;
      const w = Math.round(Math.min(rw, rh * MAX_STAGE_ASPECT));
      const h = Math.round(rh);
      setBox((b) => (b && b.w === w && b.h === h ? b : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, stage]);

  const apply = (next: AvatarConfig, field: AvatarField | null) => {
    if (encodeAvatar(next) === encodeAvatar(draft)) return;
    setPast((h) => [...h.slice(-49), draft]);
    setFuture([]);
    setDraft(next);
    setPop(field);
  };

  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast((h) => h.slice(0, -1));
    setFuture((f) => [draft, ...f]);
    setDraft(prev);
    setPop(null);
  };

  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture((f) => f.slice(1));
    setPast((h) => [...h, draft]);
    setDraft(next);
    setPop(null);
  };

  const index = Math.max(0, ORDER.indexOf(tab));
  const active = TABS[tab] ?? TABS.face;
  const group = groupOf(tab);

  const goTo = (i: number) => {
    const to = Math.max(0, Math.min(ORDER.length - 1, i));
    setDir(to >= index ? 1 : -1);
    setTab(ORDER[to]);
    // Keep the chosen category in view on a narrow rail.
    requestAnimationFrame(() =>
      document.getElementById(`avatar-tab-${ORDER[to]}`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: reduce ? "auto" : "smooth" }),
    );
  };
  // The navigation reads goTo through a ref, so it renders only when the
  // category changes, not on every pick.
  const goToRef = useRef(goTo);
  goToRef.current = goTo;

  /** New choices for every trait in the open category, nothing else. */
  const shufflePart = () => {
    const next = { ...draft };
    for (const s of active.sections) {
      if (s.hideWhen?.(draft)) continue;
      const n = s.kind === "tiles" ? s.options.length : s.swatches.length;
      let v = Math.floor(Math.random() * n);
      if (v === draft[s.field] && n > 1) v = (v + 1 + Math.floor(Math.random() * (n - 1))) % n;
      next[s.field] = v;
    }
    apply(next, active.sections[0].field);
  };

  const download = async (full: boolean) => {
    setBusy(true);
    const blob = await avatarPng(draft, full ? 4320 : 3840, full);
    setBusy(false);
    if (!blob) {
      toast.error("Your browser couldn't draw the image. Try another browser.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = full ? "pathforge-avatar-full-body.png" : "pathforge-avatar.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const dirty = encodeAvatar(draft) !== encodeAvatar(value);
  const stageTint = BG_COLORS[draft.bg]?.hex ?? "#FFD93D";
  const prevTab = ORDER[index - 1];
  const nextTab = ORDER[index + 1];
  const focus = (id: string) => atLeast(FOCUS[id] ?? FULL, wide ? 176 : 0);
  const region = !reveal ? (wide ? focus("face") : FULL) : zoomed ? focus(tab) : FULL;
  const framing = box ? fit(region, box.w, box.h, wide ? 24 : 16, TOOLBAR_SPACE) : null;
  // The camera never shows more than the whole figure, so the backdrop need not either.
  const backdrop = box ? fit(FULL, box.w, box.h, wide ? 24 : 16, TOOLBAR_SPACE) : undefined;
  const save = () => {
    onSave(draft);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "fixed left-0 top-0 flex h-[100dvh] max-h-none w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden",
          "rounded-none border-0 bg-background p-0 sm:rounded-none sm:p-0 md:flex-row",
          "data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100 data-[state=open]:slide-in-from-top-0 data-[state=closed]:slide-out-to-top-0",
          // The dialog's own close button; this editor has its own.
          "[&>button:last-child]:hidden",
        )}
      >
        {/* Stage: the whole character in front of its backdrop. */}
        <div
          ref={setStage}
          className="relative h-[44dvh] min-h-[16rem] shrink-0 overflow-hidden transition-colors duration-500 md:h-full md:min-h-0 md:flex-1"
          style={{ backgroundColor: stageTint }}
        >
          {box && framing && (
            <div className="absolute inset-y-0 left-1/2 -translate-x-1/2" style={{ width: box.w }}>
              <LiveAvatar
                ref={live}
                config={draft}
                pop={pop}
                figure="full"
                fidget={false}
                framing={framing}
                backdrop={backdrop}
                label="Your avatar preview"
                className="h-full w-full"
              />
            </div>
          )}

          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close the editor"
            className="aq-btn aq-gloss aq-white absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full text-foreground transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
          >
            <X className="h-5 w-5" />
          </button>

          <p
            className={cn(
              "pointer-events-none absolute left-5 top-5 hidden rounded-full px-3 py-1.5 text-xs font-medium md:block",
              luminance(stageTint) > 0.55 ? "bg-black/10 text-black/70" : "bg-white/15 text-white/85",
            )}
          >
            Tap your character to say hi
          </p>

          {/* Toolbar, floating along the bottom of the stage. */}
          <div className="absolute inset-x-0 bottom-4 flex justify-center px-3">
            <div className="flex items-center gap-1 rounded-full border border-border/60 bg-background/95 p-1 shadow-[0_10px_30px_-12px_rgba(20,20,40,0.45)]">
              <ToolButton label="Undo" onClick={undo} disabled={past.length === 0}>
                <Undo2 className="h-4 w-4" />
              </ToolButton>
              <ToolButton label="Redo" onClick={redo} disabled={future.length === 0}>
                <Redo2 className="h-4 w-4" />
              </ToolButton>
              <span className="mx-0.5 h-5 w-px bg-border" aria-hidden />
              <ToolButton label="Shuffle everything" onClick={() => apply(generateAvatar(Math.random), null)}>
                <Shuffle className="h-4 w-4" />
              </ToolButton>
              <ToolButton
                label={zoomed ? "Show the whole character" : `Zoom in on ${active.label.toLowerCase()}`}
                onClick={() => setZoomed((z) => !z)}
                pressed={zoomed}
              >
                {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
              </ToolButton>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Download"
                    title="Download"
                    disabled={busy}
                    className={toolClass}
                  >
                    <Download className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="center" side="top" sideOffset={10} className="w-56">
                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Download as PNG</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={() => void download(false)}>
                    Profile picture
                    <span className="ml-auto text-xs text-muted-foreground">3840 px</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void download(true)}>
                    Full body
                    <span className="ml-auto text-xs text-muted-foreground">2386 x 4320</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>

        {/* Controls */}
        <motion.div
          initial={reduce ? false : { opacity: 0, x: 28 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1], delay: 0.06 }}
          className="flex min-h-0 flex-1 flex-col border-border bg-background md:w-[30rem] md:flex-none md:border-l lg:w-[34rem]"
        >
          <div className="flex items-start gap-3 px-5 pt-4 md:px-7 md:pt-6">
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-lg font-semibold tracking-tight md:text-xl">Edit your avatar</DialogTitle>
              <DialogDescription className="mt-1 hidden text-sm sm:block">
                Pick a category, then any option. Every change shows on your character straight away.
              </DialogDescription>
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close the editor"
              className="hidden h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:grid"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <CategoryNav tab={tab} onGo={goToRef} />

          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4 md:px-7">
            <AnimatePresence mode="popLayout" initial={false} custom={dir}>
              <motion.div
                key={active.id}
                id="avatar-tabpanel"
                role="tabpanel"
                aria-labelledby={`avatar-tab-${active.id}`}
                custom={dir}
                initial={reduce ? false : { opacity: 0, x: dir * 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, x: dir * -16, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } }}
                transition={{ duration: 0.26, ease: [0.2, 0, 0, 1] }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold tracking-tight">{active.label}</h2>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={shufflePart}
                    disabled={active.sections.every((x) => x.hideWhen?.(draft))}
                    className="h-8 gap-1.5 text-muted-foreground hover:text-foreground"
                  >
                    <Dices className="h-4 w-4" />
                    Surprise me
                  </Button>
                </div>
                {active.sections.map((s) =>
                  s.hideWhen?.(draft) ? null : s.kind === "tiles" ? (
                    <TileSection key={s.field} section={s} draft={draft} onPick={(v) => apply({ ...draft, [s.field]: v }, s.field)} />
                  ) : (
                    <SwatchSection key={s.field} section={s} draft={draft} onPick={(v) => apply({ ...draft, [s.field]: v }, s.field)} />
                  ),
                )}
                {active.note?.(draft) && <p className="text-sm text-muted-foreground">{active.note(draft)}</p>}
                {active.fix?.when(draft) && (
                  <Button type="button" variant="outline" size="sm" onClick={() => apply(active.fix!.apply(draft), active.fix!.field)}>
                    {active.fix.label}
                  </Button>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-2 border-t border-border px-4 py-3 md:px-7">
            <Button type="button" variant="ghost" size="sm" onClick={() => goTo(index - 1)} disabled={!prevTab} className="gap-1 px-2.5">
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">{prevTab ? TABS[prevTab].label : "Back"}</span>
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => (nextTab ? goTo(index + 1) : save())} disabled={!nextTab && !dirty} className="gap-1 px-2.5">
              <span>{nextTab ? <><span className="hidden sm:inline">Next: </span>{TABS[nextTab].label}</> : "Done"}</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <div className="ml-auto flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} className="hidden sm:inline-flex">
                Cancel
              </Button>
              <Button type="button" onClick={save} disabled={!dirty}>
                Use this avatar
              </Button>
            </div>
          </div>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The group switch and the category rail. Memoised on the open category:
 * its highlight is a shared-layout animation, and re-rendering it on every
 * pick made framer-motion measure the page's layout each time.
 */
const CategoryNav = memo(function CategoryNav({ tab, onGo }: { tab: string; onGo: MutableRefObject<(i: number) => void> }) {
  const reduce = useReducedMotion();
  const index = Math.max(0, ORDER.indexOf(tab));
  const group = groupOf(tab);
  const goTo = (i: number) => onGo.current(i);
  return (
    <>
      {/* Groups */}
      <div className="mt-3 px-5 md:mt-4 md:px-7">
        <div className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1" role="group" aria-label="Avatar sections">
          {GROUPS.map((g) => {
            const on = g.id === group.id;
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={on}
                onClick={() => !on && goTo(ORDER.indexOf(g.tabs[0]))}
                className={cn(
                  "relative rounded-full px-3 py-1.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {on && (
                  <motion.span
                    layoutId="avatar-studio-group"
                    className="absolute inset-0 rounded-full bg-background shadow-sm"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }}
                  />
                )}
                <span className="relative">{g.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Category rail */}
      <div className="relative mt-3 shrink-0 border-b border-border">
        <div
          role="tablist"
          aria-label={`${group.label} categories`}
          onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
            // Arrow keys move between categories, as in any tablist.
            const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
            const to = e.key === "Home" ? 0 : e.key === "End" ? ORDER.length - 1 : step ? index + step : -1;
            if (to < 0 && !step) return;
            e.preventDefault();
            const target = Math.max(0, Math.min(ORDER.length - 1, to));
            goTo(target);
            requestAnimationFrame(() => document.getElementById(`avatar-tab-${ORDER[target]}`)?.focus());
          }}
          className="flex gap-0.5 overflow-x-auto scroll-px-6 px-4 pb-2 [scrollbar-width:none] md:px-6 [&::-webkit-scrollbar]:hidden"
        >
          {group.tabs.map((id) => {
            const t = TABS[id];
            const on = id === tab;
            return (
              <button
                key={id}
                id={`avatar-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls="avatar-tabpanel"
                tabIndex={on ? 0 : -1}
                onClick={() => goTo(ORDER.indexOf(id))}
                className={cn(
                  "group relative flex w-[4.25rem] shrink-0 flex-col items-center gap-1 rounded-xl px-1 pb-1.5 pt-2 text-[11px] font-medium md:min-w-0 md:flex-1",
                  "transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  on ? "text-foreground" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                )}
              >
                {on && (
                  <motion.span
                    layoutId="avatar-studio-tab"
                    className="absolute inset-0 rounded-xl bg-muted"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }}
                  />
                )}
                <span
                  className={cn(
                    "relative grid h-9 w-9 place-items-center rounded-full transition-[background-color,color,transform] duration-200",
                    on ? "bg-foreground text-background" : "bg-transparent group-active:scale-90",
                  )}
                >
                  {t.icon}
                </span>
                <span className="relative w-full truncate text-center leading-tight">{t.label}</span>
                {on && (
                  <motion.span
                    layoutId="avatar-studio-bar"
                    className="absolute -bottom-2 left-3 right-3 h-0.5 rounded-full bg-foreground"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 40 }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
});

const toolClass = cn(
  "grid h-9 w-9 place-items-center rounded-full text-foreground transition-[background-color,transform] duration-150",
  "hover:bg-muted active:scale-90 disabled:pointer-events-none disabled:opacity-35",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
);

function ToolButton({
  label, onClick, disabled, pressed, children,
}: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(toolClass, pressed && "bg-foreground text-background hover:bg-foreground/90")}
    >
      {children}
    </button>
  );
}

function SectionTitle({ children, current }: { children: ReactNode; current?: string }) {
  return (
    <h3 className="mb-2.5 flex items-baseline gap-2 text-sm font-medium text-foreground">
      {children}
      {current && <span className="truncate font-normal text-muted-foreground">{current}</span>}
    </h3>
  );
}

function TileSection({
  section, draft, onPick,
}: {
  section: Extract<Section, { kind: "tiles" }>;
  draft: AvatarConfig;
  onPick: (v: number) => void;
}) {
  const current = draft[section.field];
  const tall = !!section.tall;
  return (
    <section>
      <SectionTitle current={section.options[current]?.label}>{section.title}</SectionTitle>
      <div className={cn("grid gap-2.5", tall ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-4 sm:grid-cols-5 xl:grid-cols-6")}>
        {section.options.map((o, i) => {
          const selected = current === i;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={selected}
              aria-label={o.label}
              title={o.label}
              onClick={() => onPick(i)}
              style={{ ["--i" as string]: Math.min(i, 18) }}
              className="pfa-tile group flex flex-col items-center gap-1 rounded-2xl text-center focus-visible:outline-none"
            >
              {/*
                The tile lifts on hover with a CSS transform on its own layer.
                A framer-motion spring plus a fading border repainted the
                tile every frame, and repainting a tile means redrawing its
                avatar: sweeping the pointer across a grid of them dropped a
                4K screen to about 20fps.
              */}
              <span
                className={cn(
                  "relative block w-full rounded-2xl will-change-transform",
                  tall ? "aspect-[3/5]" : "aspect-square",
                  "transition-transform duration-150 ease-out group-hover:-translate-y-0.5 group-active:scale-95",
                  "motion-reduce:transform-none motion-reduce:transition-none",
                  "group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-background",
                )}
              >
                <AvatarImage
                  config={tileConfig(draft, section.field, i)}
                  viewBox={section.viewBox}
                  cssPx={tall ? 112 : 120}
                  className="h-full w-full rounded-2xl"
                />
                {/*
                  The ring changes at once rather than fading: the tile is a
                  layer of its own, and every frame of a colour fade redrew
                  it, avatar and all. The check pops on a layer of its own
                  for the same reason.
                */}
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute inset-0 rounded-2xl border-2",
                    selected ? "border-foreground" : "border-transparent group-hover:border-border",
                  )}
                />
                {selected && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    transition={{ type: "spring", stiffness: 600, damping: 24 }}
                    className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-foreground text-background shadow will-change-transform"
                  >
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </motion.span>
                )}
              </span>
              <span className={cn("w-full truncate text-[11px] leading-tight", selected ? "font-medium text-foreground" : "text-muted-foreground")}>
                {o.label}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SwatchSection({
  section, draft, onPick,
}: {
  section: Extract<Section, { kind: "swatches" }>;
  draft: AvatarConfig;
  onPick: (v: number) => void;
}) {
  const current = draft[section.field];
  return (
    <section>
      <SectionTitle current={section.swatches[current]?.label}>{section.title}</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {section.swatches.map((s, i) => {
          const selected = current === i;
          const none = section.firstIsNone && i === 0;
          return (
            <button
              key={s.hex + i}
              type="button"
              aria-pressed={selected}
              aria-label={s.label}
              title={s.label}
              onClick={() => onPick(i)}
              style={{ ["--i" as string]: Math.min(i, 18), backgroundColor: none ? undefined : s.hex }}
              className={cn(
                "pfa-tile relative grid h-9 w-9 place-items-center rounded-full border border-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:border-white/15",
                "transition-transform duration-150 ease-out hover:scale-110 active:scale-90 motion-reduce:transform-none motion-reduce:transition-none",
                none && "bg-background",
                selected && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
              )}
            >
              {none && !selected && (
                <span aria-hidden className="absolute inset-[22%] border-t-2 border-muted-foreground/60 [transform:rotate(-45deg)_translateY(45%)]" />
              )}
              {selected && (
                <Check
                  className="h-4 w-4"
                  strokeWidth={3}
                  style={{ color: none || luminance(s.hex) > 0.6 ? "#1b1b22" : "#ffffff" }}
                />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
