/**
 * Small SVG string builders shared by the avatar drawing modules.
 *
 * Everything here emits the subset raster-core.ts can replay onto a canvas:
 * paths, circles, ellipses and rects; flat fills or user-space gradients with
 * no gradientTransform; transforms on groups and shapes.
 */

export type P = [number, number];

/**
 * Two decimals is a hundredth of a unit, finer than a pixel at 4K. Rounded
 * with arithmetic: toFixed was nearly half the time it takes to build an
 * avatar, and every bitmap in a grid of editor tiles builds one.
 */
export const f2 = (v: number) => Math.round(v * 100) / 100;
export const pt = ([x, y]: P) => `${f2(x)} ${f2(y)}`;

export const path = (d: string, fill: string, extra = "") => `<path d="${d}" fill="${fill}"${extra}/>`;
export const line = (d: string, stroke: string, w: number, extra = "") =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
export const dot = (cx: number, cy: number, r: number, fill: string, extra = "") =>
  `<circle cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(r)}" fill="${fill}"${extra}/>`;
export const ell = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = "") =>
  `<ellipse cx="${f2(cx)}" cy="${f2(cy)}" rx="${f2(rx)}" ry="${f2(ry)}" fill="${fill}"${extra}/>`;
export const fillRect = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;

/* -------------------------------------------------------------- gradients */

// Every gradient is in user space with no gradientTransform, the one form
// raster-core.ts can replay onto a canvas exactly. An elliptical glow is a
// unit circle drawn inside a scaled group (`soft`), so the gradient stretches
// with the shape instead of needing a transform of its own.

export type Stop = [offset: number, color: string, alpha?: number];
export const stops = (list: Stop[]) =>
  list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}"${a < 1 ? ` stop-opacity="${f2(a)}"` : ""}/>`).join("");
export const radial = (id: string, cx: number, cy: number, r: number, list: Stop[], fx?: number, fy?: number) =>
  `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(r)}"` +
  `${fx !== undefined ? ` fx="${f2(fx)}" fy="${f2(fy ?? cy)}"` : ""}>${stops(list)}</radialGradient>`;
export const linear = (id: string, x1: number, y1: number, x2: number, y2: number, list: Stop[]) =>
  `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}">${stops(list)}</linearGradient>`;
/** A soft elliptical spot: `id` must be a radial gradient centred on 0,0 with r=1. */
export const soft = (id: string, cx: number, cy: number, rx: number, ry: number, extra = "") =>
  `<g transform="matrix(${f2(rx)} 0 0 ${f2(ry)} ${f2(cx)} ${f2(cy)})"><circle cx="0" cy="0" r="1" fill="url(#${id})"${extra}/></g>`;
/** `soft`, turned by `deg` degrees about its centre. */
export const softTurned = (id: string, cx: number, cy: number, rx: number, ry: number, deg: number, extra = "") => {
  const a = (deg * Math.PI) / 180;
  const m = [rx * Math.cos(a), rx * Math.sin(a), -ry * Math.sin(a), ry * Math.cos(a)].map((v) => +v.toFixed(3));
  return `<g transform="matrix(${m.join(" ")} ${f2(cx)} ${f2(cy)})"><circle cx="0" cy="0" r="1" fill="url(#${id})"${extra}/></g>`;
};

/* ---------------------------------------------------------------- curves */

export const quad = (p0: P, c: P, p2: P) => (t: number): P => [
  (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p2[0],
  (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p2[1],
];

export const cubic = (p0: P, c1: P, c2: P, p3: P) => (t: number): P => {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * p3[1],
  ];
};

/**
 * A stroke whose width varies along its length, as a filled outline: the way
 * an inked line swells and thins. `width(t)` is the full width at t in [0, 1].
 */
export function taper(curve: (t: number) => P, width: (t: number) => number, n = 16): string {
  const pts: P[] = [];
  for (let i = 0; i <= n; i++) pts.push(curve(i / n));
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= n; i++) {
    const [x, y] = pts[i];
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const w = Math.max(0, width(i / n)) / 2;
    const nx = (-dy / len) * w;
    const ny = (dx / len) * w;
    left.push(`${f2(x + nx)} ${f2(y + ny)}`);
    right.push(`${f2(x - nx)} ${f2(y - ny)}`);
  }
  return `M${left.join(" L")} L${right.reverse().join(" L")} Z`;
}

/** Smooth 0 to 1 over [a, b]. */
export const smooth = (a: number, b: number, t: number) => {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

/**
 * A smooth curve through points (uniform Catmull-Rom as cubic Beziers),
 * continuing from the current point, which must be `pts[0]`. Keep the points
 * roughly evenly spaced: closely bunched points next to far ones make the
 * curve bulge.
 */
export function through(pts: P[], k = 1): string {
  let d = "";
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];
    const c1: P = [p1[0] + ((p2[0] - p0[0]) / 6) * k, p1[1] + ((p2[1] - p0[1]) / 6) * k];
    const c2: P = [p2[0] - ((p3[0] - p1[0]) / 6) * k, p2[1] - ((p3[1] - p1[1]) / 6) * k];
    d += ` C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d;
}

/** A closed smooth outline through points. */
export function loop(pts: P[], k = 1): string {
  const n = pts.length;
  let d = `M${pt(pts[0])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1: P = [p1[0] + ((p2[0] - p0[0]) / 6) * k, p1[1] + ((p2[1] - p0[1]) / 6) * k];
    const c2: P = [p2[0] - ((p3[0] - p1[0]) / 6) * k, p2[1] - ((p3[1] - p1[1]) / 6) * k];
    d += ` C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d + " Z";
}

/** An open smooth line through points, as a path's `d`. */
export const curve = (pts: P[], k = 1) => `M${pt(pts[0])}${through(pts, k)}`;

/** Mirror a point across the body's centre line, x = 100. */
export const mx = ([x, y]: P): P => [200 - x, y];

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpP = (a: P, b: P, t: number): P => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
