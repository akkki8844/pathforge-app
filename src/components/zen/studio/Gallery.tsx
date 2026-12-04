import { memo, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { makeCanvasTexture, MONO, SANS, TEXT } from "./canvases";
import { live, type Live } from "./live";
import { WING } from "./stage";
import type { Anim } from "./anim";

/*
 * The gallery: three frames on the commons' west wall, painted from the
 * student's own record and repainted when it changes.
 *
 *   Momentum   what they did in each of the last twelve weeks, as bars
 *   Streak     days in a row, and how many days they were active
 *   Readiness  the score today and the path it took to get there
 *
 * Nothing is sampled: a frame with nothing behind it says so, quietly.
 */

const PAPER = "#f2efe8";
const INK = "#1a2238";
const MUTE = "#6a7286";
const BLUE = "#4465d8";
const RULE = "rgba(26,34,56,0.14)";

/** Centre (along the wall's z), width and height of each frame, in metres. */
export const FRAMES = [
  { id: "momentum", z: -0.1, w: 1.5, h: 1.0, px: [900, 600] as const },
  { id: "streak", z: -1.35, w: 0.8, h: 1.0, px: [480, 600] as const },
  { id: "readiness", z: -2.5, w: 0.86, h: 1.0, px: [516, 600] as const },
] as const;
const Y = 1.62;

function head(ctx: CanvasRenderingContext2D, w: number, h: number, label: string, right?: string) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.font = `600 22px ${MONO}`;
  ctx.fillStyle = MUTE;
  ctx.fillText(label, 44, 66);
  if (right) {
    ctx.textAlign = "right";
    ctx.fillText(right, w - 44, 66);
    ctx.textAlign = "left";
  }
  ctx.fillStyle = RULE;
  ctx.fillRect(44, 88, w - 88, 2);
}

function quiet(ctx: CanvasRenderingContext2D, w: number, h: number, text: string) {
  ctx.fillStyle = MUTE;
  ctx.font = `500 26px ${TEXT}`;
  ctx.textAlign = "center";
  ctx.fillText(text, w / 2, h / 2 + 8);
  ctx.textAlign = "left";
}

function paintMomentum(ctx: CanvasRenderingContext2D, data: Live, [w, h]: readonly [number, number]) {
  const d = data.d;
  const weeks = d?.momentum ?? [];
  const total = weeks.reduce((n, x) => n + x.count, 0);
  head(ctx, w, h, "MOMENTUM", "LAST 12 WEEKS");
  if (!d) return quiet(ctx, w, h, data.ready ? "Nothing here yet" : "");
  ctx.fillStyle = INK;
  ctx.font = `600 110px ${SANS}`;
  const digits = String(total);
  ctx.fillText(digits, 44, 210);
  const dw = ctx.measureText(digits).width;
  ctx.font = `500 26px ${TEXT}`;
  ctx.fillStyle = MUTE;
  ctx.fillText(total === 1 ? "thing done" : "things done", 44 + dw + 18, 210);
  // Bars.
  const gx = 44;
  const gy = 258;
  const gh = h - gy - 84;
  const bw = (w - gx * 2) / Math.max(1, weeks.length);
  const peak = Math.max(1, ...weeks.map((x) => x.count));
  weeks.forEach((x, i) => {
    const bh = Math.max(6, (x.count / peak) * gh);
    const last = i === weeks.length - 1;
    ctx.fillStyle = x.count === 0 ? "rgba(26,34,56,0.12)" : last ? BLUE : "rgba(26,34,56,0.78)";
    ctx.beginPath();
    ctx.roundRect(gx + i * bw + 5, gy + gh - bh, bw - 10, bh, 4);
    ctx.fill();
  });
  ctx.fillStyle = RULE;
  ctx.fillRect(gx, gy + gh + 8, w - gx * 2, 2);
  ctx.font = `500 20px ${MONO}`;
  ctx.fillStyle = MUTE;
  ctx.fillText("12 WEEKS AGO", gx, h - 40);
  ctx.textAlign = "right";
  ctx.fillText("THIS WEEK", w - gx, h - 40);
  ctx.textAlign = "left";
}

function paintStreak(ctx: CanvasRenderingContext2D, data: Live, [w, h]: readonly [number, number]) {
  const d = data.d;
  head(ctx, w, h, "STREAK");
  if (!d) return quiet(ctx, w, h, data.ready ? "Nothing here yet" : "");
  ctx.fillStyle = INK;
  ctx.font = `600 190px ${SANS}`;
  ctx.textAlign = "center";
  ctx.fillText(String(d.currentStreak), w / 2, 330);
  ctx.font = `500 30px ${TEXT}`;
  ctx.fillStyle = MUTE;
  ctx.fillText(d.currentStreak === 1 ? "day in a row" : "days in a row", w / 2, 384);
  ctx.fillStyle = RULE;
  ctx.fillRect(44, h - 128, w - 88, 2);
  ctx.fillStyle = BLUE;
  ctx.font = `600 44px ${SANS}`;
  ctx.fillText(String(d.activeDays), w / 2, h - 66);
  ctx.fillStyle = MUTE;
  ctx.font = `500 20px ${MONO}`;
  ctx.fillText("ACTIVE DAYS IN 12 WEEKS", w / 2, h - 30);
  ctx.textAlign = "left";
}

function paintReadiness(ctx: CanvasRenderingContext2D, data: Live, [w, h]: readonly [number, number]) {
  const d = data.d;
  head(ctx, w, h, "READINESS");
  if (!d) return quiet(ctx, w, h, data.ready ? "Nothing here yet" : "");
  ctx.fillStyle = INK;
  ctx.font = `600 130px ${SANS}`;
  ctx.textAlign = "left";
  const score = String(Math.round(d.overall));
  ctx.fillText(score, 44, 230);
  const sw = ctx.measureText(score).width;
  ctx.font = `500 26px ${TEXT}`;
  ctx.fillStyle = MUTE;
  ctx.fillText("/ 100", 44 + sw + 14, 230);
  // The path it took.
  const pts = d.readinessTrend.slice(-12);
  const gx = 44;
  const gy = 290;
  const gw = w - gx * 2;
  const gh = h - gy - 84;
  ctx.fillStyle = RULE;
  ctx.fillRect(gx, gy + gh + 8, gw, 2);
  if (pts.length < 2) {
    ctx.fillStyle = MUTE;
    ctx.font = `500 22px ${TEXT}`;
    ctx.fillText("A line appears after two check-ins", gx, gy + gh / 2);
    return;
  }
  const lo = Math.min(...pts.map((p) => p.score));
  const hi = Math.max(...pts.map((p) => p.score));
  const span = Math.max(8, hi - lo);
  const at = (i: number) => [gx + (gw * i) / (pts.length - 1), gy + gh - ((pts[i].score - lo) / span) * gh * 0.9 - gh * 0.05] as const;
  ctx.strokeStyle = BLUE;
  ctx.lineWidth = 5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  pts.forEach((_, i) => {
    const [x, y] = at(i);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.stroke();
  const [lx, ly] = at(pts.length - 1);
  ctx.fillStyle = BLUE;
  ctx.beginPath();
  ctx.arc(lx, ly, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `500 20px ${MONO}`;
  ctx.fillStyle = MUTE;
  ctx.fillText(pts[0].label.toUpperCase().slice(0, 10), gx, h - 40);
  ctx.textAlign = "right";
  ctx.fillText(pts[pts.length - 1].label.toUpperCase().slice(0, 10), w - gx, h - 40);
  ctx.textAlign = "left";
}

const d0 = 0.022;
const frameWood = new THREE.MeshStandardMaterial({ color: "#1c1d22", roughness: 0.55, metalness: 0.2 });

const PAINT = { momentum: paintMomentum, streak: paintStreak, readiness: paintReadiness } as const;

function Frame({ spec, anim }: { spec: (typeof FRAMES)[number]; anim: Anim }) {
  const page = useMemo(() => makeCanvasTexture(spec.px[0], spec.px[1]), [spec]);
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: page.tex,
        roughness: 0.85,
        emissive: new THREE.Color("#ffffff"),
        emissiveMap: page.tex,
        emissiveIntensity: 0,
        envMapIntensity: 0.2,
      }),
    [page],
  );
  const last = useRef("");
  useFrame(() => {
    const data = live.get();
    mat.emissiveIntensity = 0.06 + anim.strip * 0.18;
    const key = String(data.rev);
    if (key === last.current) return;
    last.current = key;
    const c = page.ctx;
    c.clearRect(0, 0, spec.px[0], spec.px[1]);
    PAINT[spec.id](c, data, spec.px);
    page.tex.needsUpdate = true;
  });
  useLayoutEffect(() => {
    let alive = true;
    void document.fonts?.ready.then(() => {
      if (alive) last.current = "";
    });
    return () => {
      alive = false;
      page.tex.dispose();
      mat.dispose();
    };
  }, [page, mat]);
  const border = useMemo(() => {
    const t = 0.024;
    const d = 0.045;
    return mergeBars(spec.w, spec.h, t, d);
  }, [spec]);
  return (
    <group position={[WING.x0 + 0.005, Y, spec.z]} rotation-y={Math.PI / 2}>
      <mesh geometry={border} material={frameWood} position-z={d0} />
      <mesh material={mat} position-z={0.03} userData={{ pfNoCast: true }}>
        <planeGeometry args={[spec.w - 0.07, spec.h - 0.07]} />
      </mesh>
    </group>
  );
}

/** Four bars round a rectangle, as a picture frame: one draw. */
function mergeBars(w: number, h: number, t: number, d: number) {
  return mergeGeometries([
    new THREE.BoxGeometry(w, t, d).translate(0, h / 2 - t / 2, 0),
    new THREE.BoxGeometry(w, t, d).translate(0, -h / 2 + t / 2, 0),
    new THREE.BoxGeometry(t, h - t * 2, d).translate(-w / 2 + t / 2, 0, 0),
    new THREE.BoxGeometry(t, h - t * 2, d).translate(w / 2 - t / 2, 0, 0),
  ]);
}

export const Gallery = memo(function Gallery({ anim }: { anim: Anim }) {
  return (
    <group>
      {FRAMES.map((f) => (
        <Frame key={f.id} spec={f} anim={anim} />
      ))}
    </group>
  );
});
