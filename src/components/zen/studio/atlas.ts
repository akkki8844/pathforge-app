import { findCampus, type Campus } from "./campuses";
import { SANS } from "./canvases";

/*
 * The atlas: coastlines and state borders (Natural Earth, public domain,
 * simplified to a few thousand points in /zen/tex/map.json) painted on a
 * canvas at whatever size and in whatever colours the object needs: the
 * globe's skin, the map on the table, the map in its panel. Pins come from the
 * student's own college list.
 */

export type MapData = { land: number[][]; states: number[][] };

let loading: Promise<MapData> | null = null;
/** The outlines, fetched once. */
export function loadMap(): Promise<MapData> {
  loading ??= fetch("/zen/tex/map.json").then((r) => {
    if (!r.ok) throw new Error(`map ${r.status}`);
    return r.json() as Promise<MapData>;
  });
  return loading;
}

/** The student's colleges that the table knows the position of. */
export function pinsFor(names: string[]): Campus[] {
  const seen = new Set<string>();
  const out: Campus[] = [];
  for (const n of names) {
    const c = findCampus(n);
    if (c && !seen.has(c.name)) {
      seen.add(c.name);
      out.push(c);
    }
  }
  return out;
}

/* ---------------------------------------------------------------- projections */

export type Project = (lon: number, lat: number) => [number, number];

/** Albers equal-area conic, fitted to the lower 48 inside a w x h box with a margin. */
export function albersFit(w: number, h: number, margin = 0.06): Project {
  const rad = Math.PI / 180;
  const p1 = 29.5 * rad;
  const p2 = 45.5 * rad;
  const p0 = 37.5 * rad;
  const l0 = -96 * rad;
  const n = (Math.sin(p1) + Math.sin(p2)) / 2;
  const C = Math.cos(p1) ** 2 + 2 * n * Math.sin(p1);
  const r0 = Math.sqrt(C - 2 * n * Math.sin(p0)) / n;
  const raw = (lon: number, lat: number): [number, number] => {
    const r = Math.sqrt(C - 2 * n * Math.sin(lat * rad)) / n;
    const t = n * (lon * rad - l0);
    return [r * Math.sin(t), -(r0 - r * Math.cos(t))];
  };
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let lon = -125; lon <= -66.5; lon += 1.5)
    for (let lat = 24.5; lat <= 49.5; lat += 1.5) {
      const [x, y] = raw(lon, lat);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  const s = Math.min((w * (1 - margin * 2)) / (x1 - x0), (h * (1 - margin * 2)) / (y1 - y0));
  const ox = (w - (x1 - x0) * s) / 2 - x0 * s;
  const oy = (h - (y1 - y0) * s) / 2 - y0 * s;
  return (lon, lat) => {
    const [x, y] = raw(lon, lat);
    return [x * s + ox, y * s + oy];
  };
}

/** Plain equirectangular, the whole world in w x h. */
export const equirect = (w: number, h: number): Project => (lon, lat) => [((lon + 180) / 360) * w, ((90 - lat) / 180) * h];

/* ------------------------------------------------------------------- painters */

export type MapPalette = {
  ocean: string | null;
  land: string;
  coast: string;
  border: string;
  grid: string;
  pin: string;
  pinRing: string;
  label: string;
};

export const GLOBE_PALETTE: MapPalette = {
  ocean: "#2d4fb5",
  land: "#f3ecda",
  coast: "rgba(255,255,255,0.7)",
  border: "rgba(120,110,90,0.35)",
  grid: "rgba(255,255,255,0.16)",
  pin: "#e24a3b",
  pinRing: "#ffffff",
  label: "#1a2238",
};

export const PAPER_PALETTE: MapPalette = {
  ocean: "#e8e1cf",
  land: "#f8f3e6",
  coast: "#9a8f74",
  border: "rgba(154,143,116,0.55)",
  grid: "rgba(68,101,216,0.12)",
  pin: "#d83a2c",
  pinRing: "#ffffff",
  label: "#1a2238",
};

function ring(ctx: CanvasRenderingContext2D, pts: number[], proj: Project, wrapShift = 0) {
  for (let i = 0; i < pts.length; i += 2) {
    const [x, y] = proj(pts[i], pts[i + 1]);
    if (i === 0) ctx.moveTo(x + wrapShift, y);
    else ctx.lineTo(x + wrapShift, y);
  }
  ctx.closePath();
}

/** The world on an equirectangular canvas, graticule every 30 degrees. */
export function paintWorld(ctx: CanvasRenderingContext2D, w: number, h: number, data: MapData, pal: MapPalette) {
  const proj = equirect(w, h);
  if (pal.ocean) {
    ctx.fillStyle = pal.ocean;
    ctx.fillRect(0, 0, w, h);
  } else ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = Math.max(1, w / 1400);
  ctx.beginPath();
  for (let lon = -180; lon <= 180; lon += 30) {
    const [x] = proj(lon, 0);
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const [, y] = proj(0, lat);
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
  ctx.fillStyle = pal.land;
  ctx.strokeStyle = pal.coast;
  ctx.lineWidth = Math.max(1, w / 1500);
  ctx.lineJoin = "round";
  for (const r of data.land) {
    ctx.beginPath();
    ring(ctx, r, proj);
    ctx.fill();
    ctx.stroke();
  }
}

/** The lower 48 on an Albers canvas: land, state borders, a faint grid. Returns the projection. */
export function paintUS(ctx: CanvasRenderingContext2D, w: number, h: number, data: MapData, pal: MapPalette): Project {
  const proj = albersFit(w, h);
  if (pal.ocean) {
    ctx.fillStyle = pal.ocean;
    ctx.fillRect(0, 0, w, h);
  } else ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = Math.max(1, w / 1000);
  for (let lon = -130; lon <= -60; lon += 10) {
    ctx.beginPath();
    for (let lat = 20; lat <= 55; lat += 1) {
      const [x, y] = proj(lon, lat);
      if (lat === 20) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  for (let lat = 25; lat <= 50; lat += 5) {
    ctx.beginPath();
    for (let lon = -130; lon <= -60; lon += 1) {
      const [x, y] = proj(lon, lat);
      if (lon === -130) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.lineJoin = "round";
  ctx.fillStyle = pal.land;
  ctx.strokeStyle = pal.coast;
  ctx.lineWidth = Math.max(1.2, w / 700);
  for (const r of data.land) {
    // Only the North American pieces.
    if (r[0] > -50 || r[0] < -170) continue;
    ctx.beginPath();
    ring(ctx, r, proj);
    ctx.fill();
    ctx.stroke();
  }
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = Math.max(1, w / 1100);
  for (const r of data.states) {
    const lon = r[0];
    const lat = r[1];
    // Leave out Alaska and Hawaii, which the projection cannot hold.
    if (lon < -128 || lat < 24 || lat > 50) continue;
    ctx.beginPath();
    ring(ctx, r, proj);
    ctx.stroke();
  }
  return proj;
}

/** Pins and their names, placed so labels do not sit on each other. */
export function paintPins(ctx: CanvasRenderingContext2D, proj: Project, pins: Campus[], pal: MapPalette, scale: number) {
  const r = 7 * scale;
  const taken: Array<[number, number, number, number]> = [];
  const pts = pins.map((c) => ({ c, p: proj(c.lon, c.lat) }));
  ctx.font = `600 ${Math.round(15 * scale)}px ${SANS}`;
  ctx.textBaseline = "middle";
  for (const { c, p } of pts) {
    const [x, y] = p;
    ctx.save();
    ctx.shadowColor = "rgba(20,24,40,0.35)";
    ctx.shadowBlur = 6 * scale;
    ctx.shadowOffsetY = 2 * scale;
    ctx.fillStyle = pal.pinRing;
    ctx.beginPath();
    ctx.arc(x, y, r + 2.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = pal.pin;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const { c, p } of pts) {
    const label = c.name.replace(/ University$/, "").replace(/^University of /, "").replace(/^The /, "");
    const tw = ctx.measureText(label).width;
    const th = 18 * scale;
    // Try right, left, above, below; take the first that is clear.
    const spots: Array<[number, number, CanvasTextAlign]> = [
      [p[0] + r + 8 * scale, p[1], "left"],
      [p[0] - r - 8 * scale, p[1], "right"],
      [p[0], p[1] - r - 14 * scale, "center"],
      [p[0], p[1] + r + 14 * scale, "center"],
    ];
    let best = spots[0];
    let placed = false;
    const edge = 6 * scale;
    for (const s of spots) {
      const x0 = s[2] === "left" ? s[0] : s[2] === "right" ? s[0] - tw : s[0] - tw / 2;
      const box: [number, number, number, number] = [x0, s[1] - th / 2, x0 + tw, s[1] + th / 2];
      const inside = box[0] > edge && box[2] < ctx.canvas.width / (ctx.getTransform().a || 1) - edge && box[1] > edge && box[3] < ctx.canvas.height / (ctx.getTransform().d || 1) - edge;
      if (inside && !taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) {
        best = s;
        placed = true;
        break;
      }
    }
    if (!placed) {
      // Nothing clear: take the first spot that at least stays on the canvas.
      for (const s of spots) {
        const x0 = s[2] === "left" ? s[0] : s[2] === "right" ? s[0] - tw : s[0] - tw / 2;
        if (x0 > edge && x0 + tw < ctx.canvas.width / (ctx.getTransform().a || 1) - edge) {
          best = s;
          break;
        }
      }
    }
    const x0 = best[2] === "left" ? best[0] : best[2] === "right" ? best[0] - tw : best[0] - tw / 2;
    taken.push([x0, best[1] - th / 2, x0 + tw, best[1] + th / 2]);
    ctx.textAlign = best[2];
    ctx.lineWidth = 4 * scale;
    ctx.strokeStyle = "rgba(248,243,230,0.92)";
    ctx.lineJoin = "round";
    ctx.strokeText(label, best[0], best[1]);
    ctx.fillStyle = pal.label;
    ctx.fillText(label, best[0], best[1]);
  }
}
