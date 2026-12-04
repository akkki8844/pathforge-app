import { useEffect, useMemo, useRef } from "react";
import { ChevronsUp, Hand } from "lucide-react";
import { explore } from "./explore";
import { extent, layerOfHeight, roomAt, ROOMS, SOLIDS_BY_LAYER } from "./layout";
import { HOTSPOTS, type HotspotId } from "./stage";

/*
 * The walker's heads-up display: a crosshair, a hint until the mouse is
 * captured, a minimap that follows her, and thumb controls on a touch screen.
 *
 * All of it reads `explore` on its own animation frame and writes to the DOM
 * directly, so a walk never re-renders React.
 */

/* ---------------------------------------------------------------- crosshair */

/** A dot at the middle of the screen, a ring when there is something to use. */
export function Crosshair({ touch }: { touch: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const el = root.current;
      if (el) {
        el.dataset.locked = explore.locked ? "1" : "";
        el.dataset.active = explore.target ? "1" : "";
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div ref={root} className="zen-cross pointer-events-none absolute inset-0" aria-hidden>
      <i />
      {!touch && <span className="zen-cross-hint">Click to look around with the mouse</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ minimap */

const TOKENS = ["--zen-panel", "--zen-well", "--zen-line-strong", "--zen-blue", "--zen-ink", "--zen-mute"] as const;
type Palette = Record<(typeof TOKENS)[number], string>;

/** A plan of the building with her on it, always oriented the way the world is. */
export function WalkMap({ big }: { big: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const ext = useMemo(extent, []);
  const width = big ? 420 : 184;
  const pad = 12;
  const scale = (width - pad * 2) / (ext[1] - ext[0]);
  const height = Math.ceil((ext[3] - ext[2]) * scale + pad * 2);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(width * dpr);
    cv.height = Math.round(height * dpr);
    const root = cv.closest(".pf-zen") as HTMLElement | null;
    let pal: Palette | null = null;
    let palAt = 0;
    let lastName = "";
    let id = 0;
    const X = (x: number) => pad + (x - ext[0]) * scale;
    const Z = (z: number) => pad + (z - ext[2]) * scale;
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      if (!pal || now - palAt > 800) {
        const cs = getComputedStyle(root ?? cv);
        pal = Object.fromEntries(TOKENS.map((t) => [t, cs.getPropertyValue(t).trim() || "#888"])) as Palette;
        palAt = now;
      }
      const w = explore.walk;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const layer = w.layer;
      const up = layer > 0;
      // The ground floor first, faint when she is above it; then her own floor on top.
      for (const pass of [0, layer] as const) {

        for (const r of ROOMS) {
          if (r.layer !== pass || r.map === false) continue;
          const [x0, x1, z0, z1] = r.rect;
          const mine = pass === layer;
          ctx.globalAlpha = mine ? 1 : 0.3;
          ctx.fillStyle = pass > 0 ? "rgba(68,101,216,0.14)" : pal["--zen-well"];
          ctx.strokeStyle = pal["--zen-line-strong"];
          ctx.lineWidth = 1.25;
          ctx.setLineDash(mine ? [] : [3, 3]);
          ctx.beginPath();
          ctx.roundRect(X(x0), Z(z0), (x1 - x0) * scale, (z1 - z0) * scale, 3);
          ctx.fill();
          ctx.stroke();
          if (big && mine) {
            ctx.setLineDash([]);
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = pal["--zen-mute"];
            ctx.font = "600 10px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(r.name.replace(/^The /, ""), X((x0 + x1) / 2), Z((z0 + z1) / 2) + 3);
          }
        }
        if (layer === 0) break;
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      // Furniture.
      ctx.fillStyle = pal["--zen-line-strong"];
      for (const [cx, cz, hx, hz] of SOLIDS_BY_LAYER[Math.min(2, layer)]) ctx.fillRect(X(cx - hx), Z(cz - hz), hx * 2 * scale, hz * 2 * scale);
      // Places to use.
      ctx.globalAlpha = 1;
      for (const hid of Object.keys(HOTSPOTS) as HotspotId[]) {
        const c = HOTSPOTS[hid].center;
        const isTarget = explore.target === hid;
        const here = layer === 2 ? layerOfHeight(c[1]) === 2 : layer === 0 ? layerOfHeight(c[1]) === 0 : false;
        if (!here) continue;
        ctx.fillStyle = pal["--zen-blue"];
        ctx.globalAlpha = isTarget ? 1 : 0.8;
        ctx.beginPath();
        ctx.arc(X(c[0]), Z(c[2]), isTarget ? 4.6 : big ? 3.4 : 2.4, 0, Math.PI * 2);
        ctx.fill();
        if (isTarget) {
          ctx.globalAlpha = 0.35;
          ctx.beginPath();
          ctx.arc(X(c[0]), Z(c[2]), 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      // Her, and the way she faces.
      const px = X(w.x);
      const pz = Z(w.z);
      const a = Math.atan2(Math.cos(w.yaw), Math.sin(w.yaw));
      ctx.save();
      ctx.translate(px, pz);
      ctx.rotate(a);
      ctx.fillStyle = "rgba(68,101,216,0.18)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, big ? 44 : 30, -0.62, 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = pal["--zen-ink"];
      ctx.beginPath();
      ctx.moveTo(6.5, 0);
      ctx.lineTo(-4.5, 4.2);
      ctx.lineTo(-2.2, 0);
      ctx.lineTo(-4.5, -4.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      const name = roomAt(w.x, w.z, w.layer).name;
      if (name !== lastName && label.current) {
        lastName = name;
        label.current.textContent = name;
      }
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [ext, width, height, scale, big]);

  return (
    <div className="zen-map" data-big={big ? "1" : ""} style={{ width, height: height + 26 }}>
      <canvas ref={canvas} style={{ width, height }} />
      <div className="zen-map-foot">
        <span ref={label} />
        <kbd>Tab</kbd>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- touch pad */

const STICK = 48;

/** A thumb stick and two buttons, for walking on a touch screen. */
export function WalkPad() {
  const knob = useRef<HTMLDivElement>(null);
  const origin = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(
    () => () => {
      explore.stick.x = explore.stick.y = 0;
      explore.stick.run = false;
    },
    [],
  );
  const set = (dx: number, dy: number) => {
    const len = Math.hypot(dx, dy);
    const k = len > STICK ? STICK / len : 1;
    const x = dx * k;
    const y = dy * k;
    explore.stick.x = x / STICK;
    explore.stick.y = y / STICK;
    explore.stick.run = Math.hypot(x, y) > STICK * 0.94;
    if (knob.current) knob.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  };
  const end = () => {
    origin.current = null;
    explore.stick.x = explore.stick.y = 0;
    explore.stick.run = false;
    if (knob.current) knob.current.style.transform = "translate3d(0,0,0)";
  };
  return (
    <>
      <div
        className="zen-stick pointer-events-auto absolute bottom-24 left-5 sm:bottom-28"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const r = e.currentTarget.getBoundingClientRect();
          origin.current = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2 };
          set(e.clientX - origin.current.x, e.clientY - origin.current.y);
        }}
        onPointerMove={(e) => {
          const o = origin.current;
          if (o && o.id === e.pointerId) set(e.clientX - o.x, e.clientY - o.y);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        aria-label="Move"
        role="application"
      >
        <div ref={knob} className="zen-stick-knob" />
      </div>
      <div className="pointer-events-auto absolute bottom-24 right-5 flex flex-col gap-3 sm:bottom-28">
        <button
          type="button"
          className="zen-pad-btn"
          aria-label="Use"
          onPointerDown={(e) => {
            e.preventDefault();
            explore.actions.interact = true;
          }}
        >
          <Hand aria-hidden />
        </button>
        <button
          type="button"
          className="zen-pad-btn"
          aria-label="Jump"
          onPointerDown={(e) => {
            e.preventDefault();
            explore.actions.jump = true;
          }}
        >
          <ChevronsUp aria-hidden />
        </button>
      </div>
    </>
  );
}
