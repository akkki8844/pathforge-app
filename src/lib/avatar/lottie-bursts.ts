/**
 * The effects an avatar throws off when it reacts, as Lottie animations.
 *
 * Built here as data rather than shipped as exported files: each burst is a
 * few dozen shape layers whose colours, angles and timings are computed, so
 * every play scatters a little differently and nothing extra is downloaded.
 * The player (lottie-web's light SVG build) is loaded on demand; see
 * AvatarBurst.
 *
 * The composition is 300 units square with the avatar's centre at (150, 150)
 * and its edge at a radius of about 100, so particles can fly out past it.
 */

export type BurstKind = "mixed" | "hearts" | "stars" | "sparkle";

const FPS = 60;
const SIZE = 300;
const C = SIZE / 2;

type Vec = number[];
interface Key {
  t: number;
  s: Vec;
  /** Easing out of this key toward the next, as a cubic-bezier. */
  e?: [number, number, number, number];
}

const OUT: [number, number, number, number] = [0.2, 0, 0, 1];
const IN: [number, number, number, number] = [0.5, 0, 0.9, 0.6];
const BACK: [number, number, number, number] = [0.3, 1.6, 0.6, 1];
const SINE: [number, number, number, number] = [0.37, 0, 0.63, 1];

/** An animated property from keys; the last key's easing is ignored. */
function anim(keys: Key[], spatial = false) {
  if (keys.length === 1) return { a: 0, k: keys[0].s };
  return {
    a: 1,
    k: keys.map((k, i) => {
      if (i === keys.length - 1) return { t: k.t, s: k.s };
      const [ox, oy, ix, iy] = k.e ?? OUT;
      const dims = spatial ? 1 : k.s.length;
      const arr = (v: number) => (spatial ? v : Array(dims).fill(v));
      return { t: k.t, s: k.s, o: { x: arr(ox), y: arr(oy) }, i: { x: arr(ix), y: arr(iy) } };
    }),
  };
}
const still = (v: unknown) => ({ a: 0, k: v });

function rgb(hex: string): Vec {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
}

const fill = (hex: string) => ({ ty: "fl", c: still(rgb(hex)), o: still(100), r: 1 });
const stroke = (hex: string, w: number | ReturnType<typeof anim>) => ({
  ty: "st", c: still(rgb(hex)), o: still(100), w: typeof w === "number" ? still(w) : w, lc: 2, lj: 2,
});
const groupXf = () => ({
  ty: "tr", p: still([0, 0]), a: still([0, 0]), s: still([100, 100]), r: still(0), o: still(100), sk: still(0), sa: still(0),
});
const group = (...items: object[]) => ({ ty: "gr", it: [...items, groupXf()] });

/** A heart of half-width about `s`, centred on its own origin. */
function heart(s: number) {
  return {
    ty: "sh",
    ks: still({
      c: true,
      v: [[0, 0.85 * s], [0, -0.3 * s]],
      o: [[-1.45 * s, -0.8 * s], [0.95 * s, -0.65 * s]],
      i: [[1.45 * s, -0.8 * s], [-0.95 * s, -0.65 * s]],
    }),
  };
}
const star = (outer: number, inner: number, points = 5, innerRound = 0) => ({
  ty: "sr", sy: 1, d: 1, pt: still(points), p: still([0, 0]), r: still(0), ir: still(inner), is: still(innerRound), or: still(outer), os: still(0),
});
const circle = (d: number) => ({ ty: "el", d: 1, p: still([0, 0]), s: still([d, d]) });
const rect = (w: number, h: number, r = 0) => ({ ty: "rc", d: 1, p: still([0, 0]), s: still([w, h]), r: still(r) });

interface LayerSpec {
  shapes: object[];
  p: Key[];
  s?: Key[];
  r?: Key[];
  o?: Key[];
  start?: number;
  end: number;
}

let layerIndex = 0;
function layer(l: LayerSpec) {
  layerIndex += 1;
  return {
    ddd: 0, ind: layerIndex, ty: 4, nm: `p${layerIndex}`, sr: 1, ao: 0, bm: 0,
    ip: l.start ?? 0, op: l.end, st: 0,
    ks: {
      o: anim(l.o ?? [{ t: 0, s: [100] }]),
      r: anim(l.r ?? [{ t: 0, s: [0] }]),
      p: anim(l.p.map((k) => ({ ...k, s: [...k.s, 0] })), true),
      a: still([0, 0, 0]),
      s: anim((l.s ?? [{ t: 0, s: [100] }]).map((k) => ({ ...k, s: [k.s[0], k.s[1] ?? k.s[0], 100] }))),
    },
    shapes: l.shapes,
  };
}

/** A tiny seeded random, so a burst can be replayed exactly in tests. */
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

const at = (a: number, r: number): Vec => [C + Math.cos(a) * r, C + Math.sin(a) * r];

/** A ring that rings out from the avatar's edge, the beat every burst lands on. */
function shockwave(hex: string, from = 96, to = 136, end = 26) {
  // The ring's own size grows rather than the layer's scale, which would
  // scale the stroke along with it.
  const ring = { ty: "el", d: 1, p: still([0, 0]), s: anim([{ t: 0, s: [from * 2, from * 2], e: OUT }, { t: end, s: [to * 2, to * 2] }]) };
  return layer({
    shapes: [group(ring, stroke(hex, anim([{ t: 0, s: [7], e: OUT }, { t: end, s: [0.5] }])))],
    p: [{ t: 0, s: [C, C] }],
    o: [{ t: 0, s: [70], e: OUT }, { t: end, s: [0] }],
    end: end + 1,
  });
}

/** Short lines that shoot out from the edge and vanish, comic-book style. */
function popLines(hex: string, n: number, r: () => number, delay = 0) {
  const out: object[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2 + (r() - 0.5) * 0.25;
    const r0 = 104;
    const len = 18 + r() * 12;
    const [x1, y1] = at(a, r0);
    const [x2, y2] = at(a, r0 + len);
    const t0 = delay + Math.round(r() * 3);
    out.push(
      layer({
        shapes: [
          {
            ty: "gr",
            it: [
              { ty: "sh", ks: still({ c: false, v: [[x1 - C, y1 - C], [x2 - C, y2 - C]], i: [[0, 0], [0, 0]], o: [[0, 0], [0, 0]] }) },
              stroke(hex, 3.4),
              { ty: "tm", s: anim([{ t: t0 + 4, s: [0], e: OUT }, { t: t0 + 18, s: [100] }]), e: anim([{ t: t0, s: [0], e: OUT }, { t: t0 + 10, s: [100] }]), o: still(0), m: 1 },
              groupXf(),
            ],
          },
        ],
        p: [{ t: 0, s: [C, C] }],
        end: t0 + 19,
      }),
    );
  }
  return out;
}

/** Something thrown from near the avatar's edge that pops in, drifts out and fades. */
function fling(opts: {
  shape: object[];
  a: number;
  r0: number;
  r1: number;
  lift: number;
  t0: number;
  life: number;
  size: number;
  spin: number;
  gravity?: boolean;
}) {
  const { a, r0, r1, lift, t0, life, size, spin } = opts;
  const [x0, y0] = at(a, r0);
  const [x1, y1] = at(a, r1);
  const mid = t0 + Math.round(life * 0.38);
  const end = t0 + life;
  const p: Key[] = opts.gravity
    ? [
        { t: t0, s: [x0, y0], e: OUT },
        { t: mid, s: [x0 + (x1 - x0) * 0.75, y0 + (y1 - y0) * 0.75 - lift], e: [0.4, 0, 0.8, 0.6] },
        { t: end, s: [x1, y1 + lift * 0.9] },
      ]
    : [
        { t: t0, s: [x0, y0], e: OUT },
        { t: end, s: [x1, y1 - lift] },
      ];
  return layer({
    shapes: opts.shape,
    p,
    s: [
      { t: t0, s: [0], e: BACK },
      { t: t0 + 9, s: [size] },
      { t: end - 10, s: [size], e: IN },
      { t: end, s: [size * 0.4] },
    ],
    r: [{ t: t0, s: [0], e: OUT }, { t: end, s: [spin] }],
    o: [{ t: t0, s: [0] }, { t: t0 + 3, s: [100] }, { t: end - 9, s: [100], e: IN }, { t: end, s: [0] }],
    start: t0,
    end: end + 1,
  });
}

const PALETTE = ["#FF4D5E", "#FFD93D", "#3D8BFF", "#2ECC8F", "#FF5FA8", "#7B5CFF", "#FF7A45", "#14B8C4"];

export function burstAnimation(kind: BurstKind, seed = Date.now()) {
  const r = rng(seed);
  layerIndex = 0;
  const layers: object[] = [];
  let op = 70;

  if (kind === "hearts") {
    const pinks = ["#FF3B6B", "#FF5FA8", "#FF4D5E", "#FF8FB8"];
    layers.push(shockwave("#FF8FB8"));
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.36 + (r() - 0.5) * 0.2;
      layers.push(
        fling({
          shape: [group(heart(9), fill(pinks[i % pinks.length])), group({ ...circle(5), p: still([-4, -3]) }, fill("#FFFFFF"))],
          a, r0: 70 + r() * 20, r1: 118 + r() * 26, lift: 24 + r() * 26, t0: Math.round(r() * 12), life: 52 + Math.round(r() * 14),
          size: 80 + r() * 50, spin: (r() - 0.5) * 50,
        }),
      );
    }
    op = 84;
  } else if (kind === "stars") {
    const golds = ["#FFD93D", "#FFB020", "#FFE57A", "#FFFFFF"];
    layers.push(...popLines("#FFD93D", 12, r));
    layers.push(shockwave("#FFE57A", 96, 132, 20));
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2 + (r() - 0.5) * 0.4;
      layers.push(
        fling({
          shape: [group(i % 2 ? star(10, 3.2, 4, 40) : star(11, 4.6), fill(golds[i % golds.length]))],
          a, r0: 92, r1: 132 + r() * 14, lift: 6, t0: 2 + Math.round(r() * 6), life: 40 + Math.round(r() * 10),
          size: 80 + r() * 50, spin: (r() < 0.5 ? -1 : 1) * (120 + r() * 120),
        }),
      );
    }
    op = 62;
  } else if (kind === "sparkle") {
    // A few twinkles by the winking eye, up and to the right.
    const spots: [number, number, number][] = [[64, -70, 1], [86, -48, 0.7], [44, -88, 0.6], [90, -78, 0.5]];
    spots.forEach(([dx, dy, k], i) => {
      const t0 = i * 4;
      layers.push(
        layer({
          shapes: [group(star(12, 2.2, 4, 0), fill(i % 2 ? "#FFFFFF" : "#FFD93D"))],
          p: [{ t: 0, s: [C + dx, C + dy] }],
          s: [{ t: t0, s: [0], e: BACK }, { t: t0 + 10, s: [110 * k] }, { t: t0 + 22, s: [70 * k], e: IN }, { t: t0 + 32, s: [0] }],
          r: [{ t: t0, s: [0], e: SINE }, { t: t0 + 32, s: [90] }],
          start: t0,
          end: t0 + 33,
        }),
      );
    });
    op = 46;
  } else {
    // Confetti: thrown up out of the avatar, turning over, falling away.
    layers.push(shockwave("#FFFFFF", 96, 128, 20));
    for (let i = 0; i < 22; i++) {
      const a = -Math.PI / 2 + (r() - 0.5) * Math.PI * 1.5;
      const hex = PALETTE[i % PALETTE.length];
      const shape =
        i % 4 === 0 ? [group(circle(8), fill(hex))]
        : i % 4 === 1 ? [group(star(8, 3.4), fill(hex))]
        : i % 4 === 2 ? [group(heart(5.6), fill(hex))]
        : [group(rect(6, 13, 2), fill(hex))];
      layers.push(
        fling({
          shape, a, r0: 60 + r() * 30, r1: 112 + r() * 34, lift: 34 + r() * 30, t0: Math.round(r() * 6), life: 56 + Math.round(r() * 16),
          size: 85 + r() * 45, spin: (r() < 0.5 ? -1 : 1) * (180 + r() * 260), gravity: true,
        }),
      );
    }
    op = 80;
  }

  return { v: "5.7.4", fr: FPS, ip: 0, op, w: SIZE, h: SIZE, nm: `pfa-${kind}`, ddd: 0, assets: [], layers: layers.reverse() };
}
