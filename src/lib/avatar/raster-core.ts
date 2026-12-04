/**
 * Replays avatar SVG markup onto a 2D canvas context.
 *
 * Not an SVG renderer: it understands exactly the subset `render.ts` writes
 * (svg, defs, clipPath, g, path, circle, ellipse, rect; fill, stroke,
 * opacity, transforms, clip-path; linear and radial gradients in user space)
 * and skips anything else. Shared by the raster worker and the main-thread
 * canvas path.
 */

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface Node {
  tag: string;
  attrs: Record<string, string>;
  children: Node[];
}

function parse(markup: string): Node {
  const root: Node = { tag: "#root", attrs: {}, children: [] };
  const stack: Node[] = [root];
  const tagRe = /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g;
  const attrRe = /([a-zA-Z][a-zA-Z0-9:-]*)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(markup))) {
    const [, closing, tag, rawAttrs, selfClosing] = m;
    if (closing) {
      stack.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    let a: RegExpExecArray | null;
    attrRe.lastIndex = 0;
    while ((a = attrRe.exec(rawAttrs))) attrs[a[1]] = a[2];
    const node: Node = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
  }
  return root;
}

const num = (v: string | undefined, d = 0) => (v === undefined ? d : parseFloat(v));

function applyTransform(ctx: Ctx2D, t: string | undefined) {
  if (!t) return;
  const re = /(matrix|translate|rotate|scale)\(([^)]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const v = m[2].split(/[\s,]+/).filter(Boolean).map(Number);
    switch (m[1]) {
      case "matrix":
        ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]);
        break;
      case "translate":
        ctx.translate(v[0], v[1] ?? 0);
        break;
      case "scale":
        ctx.scale(v[0], v[1] ?? v[0]);
        break;
      case "rotate": {
        const r = (v[0] * Math.PI) / 180;
        if (v.length >= 3) {
          ctx.translate(v[1], v[2]);
          ctx.rotate(r);
          ctx.translate(-v[1], -v[2]);
        } else ctx.rotate(r);
        break;
      }
    }
  }
}

function shapePath(n: Node): Path2D | null {
  const a = n.attrs;
  const p = new Path2D();
  switch (n.tag) {
    case "path":
      return a.d ? new Path2D(a.d) : null;
    case "circle":
      p.arc(num(a.cx), num(a.cy), num(a.r), 0, Math.PI * 2);
      return p;
    case "ellipse":
      p.ellipse(num(a.cx), num(a.cy), num(a.rx), num(a.ry), 0, 0, Math.PI * 2);
      return p;
    case "rect": {
      const x = num(a.x), y = num(a.y), w = num(a.width), h = num(a.height);
      const r = Math.min(num(a.rx, num(a.ry)), w / 2, h / 2);
      if (r > 0) {
        p.moveTo(x + r, y);
        p.arcTo(x + w, y, x + w, y + h, r);
        p.arcTo(x + w, y + h, x, y + h, r);
        p.arcTo(x, y + h, x, y, r);
        p.arcTo(x, y, x + w, y, r);
        p.closePath();
      } else p.rect(x, y, w, h);
      return p;
    }
    default:
      return null;
  }
}

/** "#rgb" or "#rrggbb" plus an opacity, as a colour canvas accepts. */
function rgba(hex: string, alpha: number): string {
  if (alpha >= 1 || hex[0] !== "#") return hex;
  const h = hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3") : hex;
  const v = parseInt(h.slice(1, 7), 16);
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${alpha})`;
}

/**
 * A gradient paint for `fill="url(#id)"`. Only userSpaceOnUse without a
 * gradientTransform, which is all render.ts writes: then the coordinates mean
 * the same thing to canvas as to SVG, the user space at the moment of filling.
 */
function paint(ctx: Ctx2D, value: string, defs: Defs): string | CanvasGradient | null {
  const ref = value.match(/^url\(#([^)]+)\)/)?.[1];
  if (!ref) return value;
  const g = defs.gradients.get(ref);
  if (!g) return null;
  const a = g.attrs;
  const grad =
    g.tag === "radialGradient"
      ? ctx.createRadialGradient(num(a.fx, num(a.cx)), num(a.fy, num(a.cy)), 0, num(a.cx), num(a.cy), num(a.r))
      : ctx.createLinearGradient(num(a.x1), num(a.y1), num(a.x2), num(a.y2));
  for (const stop of g.children) {
    if (stop.tag !== "stop") continue;
    const off = stop.attrs.offset ?? "0";
    const o = off.endsWith("%") ? parseFloat(off) / 100 : parseFloat(off);
    grad.addColorStop(Math.max(0, Math.min(1, o)), rgba(stop.attrs["stop-color"] ?? "#000", num(stop.attrs["stop-opacity"], 1)));
  }
  return grad;
}

interface Defs {
  clips: Map<string, Node>;
  gradients: Map<string, Node>;
}

function draw(ctx: Ctx2D, n: Node, defs: Defs, alpha: number) {
  const a = n.attrs;
  const clips = defs.clips;
  if (n.tag === "defs" || n.tag === "clipPath" || n.tag === "radialGradient" || n.tag === "linearGradient") return;
  ctx.save();
  applyTransform(ctx, a.transform);
  const opacity = alpha * num(a.opacity, 1);
  const clipRef = a["clip-path"]?.match(/url\(#([^)]+)\)/)?.[1];
  if (clipRef) {
    const clip = clips.get(clipRef);
    if (clip) {
      const combined = new Path2D();
      for (const c of clip.children) {
        const sp = shapePath(c);
        if (!sp) continue;
        if (c.attrs.transform) {
          // Clip children here never carry transforms; skip rather than misplace.
          continue;
        }
        combined.addPath(sp);
      }
      ctx.clip(combined);
    }
  }

  if (n.tag === "g" || n.tag === "svg") {
    for (const c of n.children) draw(ctx, c, defs, opacity);
  } else {
    const p = shapePath(n);
    if (p) {
      const fill = a.fill ?? "#000";
      const fillPaint = fill === "none" ? null : paint(ctx, fill, defs);
      if (fillPaint) {
        ctx.globalAlpha = opacity * num(a["fill-opacity"], 1);
        ctx.fillStyle = fillPaint;
        ctx.fill(p, a["fill-rule"] === "evenodd" ? "evenodd" : "nonzero");
      }
      const strokePaint = a.stroke && a.stroke !== "none" ? paint(ctx, a.stroke, defs) : null;
      if (strokePaint) {
        ctx.globalAlpha = opacity * num(a["stroke-opacity"], 1);
        ctx.strokeStyle = strokePaint;
        ctx.lineWidth = num(a["stroke-width"], 1);
        ctx.lineCap = (a["stroke-linecap"] as CanvasLineCap) || "butt";
        ctx.lineJoin = (a["stroke-linejoin"] as CanvasLineJoin) || "miter";
        ctx.setLineDash(a["stroke-dasharray"] ? a["stroke-dasharray"].split(/[\s,]+/).map(Number) : []);
        ctx.stroke(p);
      }
    }
  }
  ctx.restore();
}

function collectDefs(n: Node, out: Defs) {
  if (n.attrs.id) {
    if (n.tag === "clipPath") out.clips.set(n.attrs.id, n);
    else if (n.tag === "radialGradient" || n.tag === "linearGradient") out.gradients.set(n.attrs.id, n);
  }
  for (const c of n.children) collectDefs(c, out);
}

/** Paints the avatar markup into `ctx`, filling a `size` wide, `height` tall box (square by default). */
export function paintAvatarMarkup(ctx: Ctx2D, svg: string, size: number, height = size) {
  const root = parse(svg);
  const svgNode = root.children.find((c) => c.tag === "svg");
  if (!svgNode) throw new Error("no svg");
  const [vx, vy, vw, vh] = (svgNode.attrs.viewBox ?? "0 0 200 200").split(/\s+/).map(Number);
  // preserveAspectRatio slice: one scale, centred.
  const scale = Math.max(size / vw, height / vh);
  ctx.save();
  ctx.translate((size - vw * scale) / 2, (height - vh * scale) / 2);
  ctx.scale(scale, scale);
  ctx.translate(-vx, -vy);
  const defs: Defs = { clips: new Map(), gradients: new Map() };
  collectDefs(svgNode, defs);
  for (const c of svgNode.children) draw(ctx, c, defs, 1);
  ctx.restore();
}
