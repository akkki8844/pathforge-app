import { useId, type ReactNode } from "react";

/**
 * The covers a student can put across the top of their Outcomes profile, the
 * way LinkedIn offers a shelf of backgrounds. Each is flat, bright shapes
 * drawn as svg (no photos, no gradients), framed for a wide strip: the art is
 * drawn on a 1200 x 300 board and cropped from the middle on narrow screens,
 * so nothing that matters sits near the left or right edge.
 */

export interface BannerPreset {
  id: string;
  name: string;
  /** The ground colour, shown while the svg paints and under a photo. */
  ground: string;
  /** The drawing; `uid` keeps pattern ids apart when several copies are on a page. */
  art: (uid: string) => ReactNode;
}

/** A fixed scatter of points, so a star field is the same on every load. */
function scatter(n: number, seed: number): [number, number, number][] {
  let s = seed;
  const next = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  return Array.from({ length: n }, () => [next() * 1200, next() * 300, next()]);
}

const STARS = scatter(70, 7);
const CONFETTI = scatter(46, 23);

export const BANNER_PRESETS: BannerPreset[] = [
  {
    id: "lake",
    name: "Lake",
    ground: "#0a66c2",
    art: () => (
      <>
        <rect width="1200" height="300" fill="#0a66c2" />
        <circle cx="980" cy="40" r="210" fill="#2f80d8" />
        <circle cx="1080" cy="250" r="150" fill="#5aa2ec" />
        <circle cx="180" cy="300" r="170" fill="#2f80d8" />
        <circle cx="430" cy="-20" r="90" fill="#1d73cd" />
        <circle cx="860" cy="230" r="34" fill="#a9d1ff" />
        <circle cx="620" cy="90" r="14" fill="#a9d1ff" />
      </>
    ),
  },
  {
    id: "sunrise",
    name: "Sunrise",
    ground: "#ff6b4a",
    art: () => (
      <>
        <rect width="1200" height="300" fill="#ff6b4a" />
        <circle cx="820" cy="220" r="130" fill="#ffc83d" />
        <rect y="200" width="1200" height="22" fill="#ff8a5c" />
        <rect y="236" width="1200" height="22" fill="#f0503a" />
        <rect y="272" width="1200" height="28" fill="#d93a2f" />
        <circle cx="300" cy="70" r="26" fill="#ffd979" />
      </>
    ),
  },
  {
    id: "meadow",
    name: "Meadow",
    ground: "#0f8a46",
    art: () => (
      <>
        <rect width="1200" height="300" fill="#8fd8a8" />
        <circle cx="930" cy="80" r="46" fill="#ffe066" />
        <path d="M0 190 C 220 120 420 130 620 190 S 1000 250 1200 170 V300 H0 Z" fill="#2fb565" />
        <path d="M0 240 C 260 190 520 200 760 250 S 1080 290 1200 240 V300 H0 Z" fill="#15924c" />
        <path d="M0 280 C 300 250 700 260 1200 280 V300 H0 Z" fill="#0b7a3d" />
      </>
    ),
  },
  {
    id: "grape",
    name: "Grape",
    ground: "#6d28d9",
    art: (uid) => (
      <>
        <defs>
          <pattern id={`${uid}-dots`} width="28" height="28" patternUnits="userSpaceOnUse">
            <circle cx="14" cy="14" r="3" fill="#8b5cf6" />
          </pattern>
        </defs>
        <rect width="1200" height="300" fill="#6d28d9" />
        <rect width="1200" height="300" fill={`url(#${uid}-dots)`} />
        <circle cx="900" cy="150" r="190" fill="none" stroke="#c4b5fd" strokeWidth="26" />
        <circle cx="900" cy="150" r="110" fill="#a78bfa" />
        <circle cx="260" cy="250" r="60" fill="#f0abfc" />
      </>
    ),
  },
  {
    id: "citrus",
    name: "Citrus",
    ground: "#ffc83d",
    art: () => (
      <>
        <rect width="1200" height="300" fill="#ffc83d" />
        <circle cx="1000" cy="300" r="300" fill="#ffad33" />
        <circle cx="1000" cy="300" r="220" fill="#ff8f2a" />
        <circle cx="1000" cy="300" r="140" fill="#ff6b3d" />
        <circle cx="200" cy="0" r="150" fill="#ffd96b" />
        <circle cx="560" cy="210" r="22" fill="#ff6b3d" />
      </>
    ),
  },
  {
    id: "night",
    name: "Night sky",
    ground: "#111a3a",
    art: () => (
      <>
        <rect width="1200" height="300" fill="#111a3a" />
        {STARS.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={0.8 + r * 1.8} fill="#ffffff" opacity={0.45 + r * 0.55} />
        ))}
        <circle cx="940" cy="110" r="62" fill="#ffe08a" />
        <circle cx="970" cy="92" r="58" fill="#111a3a" />
        <path d="M0 270 L180 230 L320 255 L480 215 L640 250 L820 222 L1000 252 L1200 228 V300 H0 Z" fill="#1d2a57" />
      </>
    ),
  },
  {
    id: "confetti",
    name: "Confetti",
    ground: "#ff5fa2",
    art: () => (
      <>
        <rect width="1200" height="300" fill="#ff5fa2" />
        {CONFETTI.map(([x, y, r], i) => {
          const fill = ["#ffe066", "#ffffff", "#7c3aed", "#22d3ee"][i % 4];
          return i % 3 === 0 ? (
            <circle key={i} cx={x} cy={y} r={5 + r * 7} fill={fill} />
          ) : (
            <rect
              key={i}
              x={x}
              y={y}
              width={18}
              height={7}
              rx={3.5}
              fill={fill}
              transform={`rotate(${Math.round(r * 180)} ${x + 9} ${y + 3.5})`}
            />
          );
        })}
      </>
    ),
  },
  {
    id: "ocean",
    name: "Ocean",
    ground: "#0e93ad",
    art: () => (
      <>
        <rect width="1200" height="300" fill="#0e93ad" />
        <path d="M0 120 Q 100 80 200 120 T 400 120 T 600 120 T 800 120 T 1000 120 T 1200 120 V300 H0 Z" fill="#1aa9c4" />
        <path d="M0 180 Q 100 140 200 180 T 400 180 T 600 180 T 800 180 T 1000 180 T 1200 180 V300 H0 Z" fill="#35c1d8" />
        <path d="M0 240 Q 100 200 200 240 T 400 240 T 600 240 T 800 240 T 1000 240 T 1200 240 V300 H0 Z" fill="#7fdcea" />
        <circle cx="980" cy="56" r="30" fill="#ffe066" />
      </>
    ),
  },
  {
    id: "graph",
    name: "Graph paper",
    ground: "#eaf2ff",
    art: (uid) => (
      <>
        <defs>
          <pattern id={`${uid}-grid`} width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0 H0 V40" fill="none" stroke="#c6dbff" strokeWidth="1.5" />
          </pattern>
        </defs>
        <rect width="1200" height="300" fill="#eaf2ff" />
        <rect width="1200" height="300" fill={`url(#${uid}-grid)`} />
        <polyline
          points="80,250 260,215 420,230 580,160 740,175 900,95 1100,60"
          fill="none"
          stroke="#0a66c2"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {[
          [580, 160],
          [900, 95],
          [1100, 60],
        ].map(([x, y]) => (
          <circle key={x} cx={x} cy={y} r="13" fill="#ffffff" stroke="#0a66c2" strokeWidth="7" />
        ))}
      </>
    ),
  },
  {
    id: "mosaic",
    name: "Mosaic",
    ground: "#1d4ed8",
    art: () => (
      <>
        <rect width="1200" height="300" fill="#f7f3ea" />
        <rect x="600" width="150" height="150" fill="#1d4ed8" />
        <path d="M750 0 H900 V150 A150 150 0 0 1 750 0 Z" fill="#ffc83d" />
        <rect x="900" width="150" height="150" fill="#ef4444" />
        <circle cx="1125" cy="75" r="75" fill="#111827" />
        <path d="M600 150 A150 150 0 0 1 750 300 H600 Z" fill="#ffc83d" />
        <rect x="750" y="150" width="150" height="150" fill="#111827" />
        <circle cx="975" cy="225" r="75" fill="#1d4ed8" />
        <path d="M1050 150 H1200 V300 A150 150 0 0 1 1050 150 Z" fill="#ef4444" />
        <rect x="450" y="150" width="150" height="150" fill="#ef4444" />
        <circle cx="525" cy="75" r="75" fill="#1d4ed8" />
        <path d="M300 300 A150 150 0 0 1 450 150 V300 Z" fill="#111827" />
        <rect x="150" width="150" height="150" fill="#ffc83d" />
        <circle cx="75" cy="225" r="75" fill="#ef4444" />
        <path d="M150 150 H300 A150 150 0 0 1 150 300 Z" fill="#1d4ed8" />
      </>
    ),
  },
];

export const DEFAULT_BANNER = "lake";

export function bannerPreset(id: string | null | undefined): BannerPreset {
  return BANNER_PRESETS.find((b) => b.id === id) ?? BANNER_PRESETS[0];
}

/** One preset, filling its box. */
export function BannerArt({ preset, className }: { preset: BannerPreset; className?: string }) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      viewBox="0 0 1200 300"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
      className={className}
      style={{ backgroundColor: preset.ground }}
    >
      {preset.art(uid)}
    </svg>
  );
}
