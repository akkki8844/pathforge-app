// Render a chart as an SVG and file it as an artifact.
//
// WHY SVG, AND WHY BY HAND
//
// Deno Deploy has no canvas, so the usual chart libraries — which all render
// into one — are not available here. The three realistic options were a
// headless browser (not available), a third-party render service such as
// QuickChart (which would mean sending a student's grades to a server outside
// this system to draw them), or writing the SVG directly. The third is a few
// hundred lines of arithmetic, has no dependency, no egress and no per-call
// cost, and produces a chart that is sharp at any size and legible to a screen
// reader because the labels are real text.
//
// The palette is the app's own, written as literal hex rather than CSS
// variables: this file is stored in a bucket and rendered in an <img>, where
// nothing from the page's stylesheet reaches it.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const W = 900;
const H = 520;
const PAD = { top: 64, right: 28, bottom: 76, left: 64 };

// Eight series colours, in the order they are handed out. Chosen to stay
// distinguishable in the two common forms of colour blindness, which a
// rainbow ramp does not.
const SERIES = ["#3557C7", "#E4A700", "#0E9F6E", "#D64545", "#7C4DBE", "#0891B2", "#B45309", "#475569"];
const INK = "#0F172A";
const MUTED = "#64748B";
const GRID = "#E2E8F0";

const MAX_POINTS = 40;

async function verifyAuth(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return { authorized: false } as const;
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return { authorized: false } as const;
  return { authorized: true, userId: user.id, authHeader } as const;
}

/** SVG text is markup: a label containing < or & would otherwise break the file. */
function esc(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .slice(0, 120);
}

/** Round to at most two decimals, without trailing zeros. */
function num(v: number): string {
  return String(Math.round(v * 100) / 100);
}

/** A tick scale that lands on readable numbers rather than on the data's max. */
function niceScale(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 1, step: 0.25 };
  const raw = max / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  return { top: Math.ceil(max / step) * step, step };
}

function frame(title: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
<rect width="${W}" height="${H}" fill="#FFFFFF"/>
<text x="${PAD.left}" y="38" font-family="Helvetica,Arial,sans-serif" font-size="21" font-weight="700" fill="${INK}">${esc(title)}</text>
${body}
</svg>`;
}

function legend(labels: string[]): string {
  if (labels.length < 2) return "";
  let x = PAD.left;
  const y = H - 22;
  return labels
    .slice(0, SERIES.length)
    .map((label, i) => {
      const at = x;
      x += 16 + esc(label).length * 7.2 + 22;
      return `<rect x="${at}" y="${y - 9}" width="10" height="10" rx="2" fill="${SERIES[i % SERIES.length]}"/>` +
        `<text x="${at + 16}" y="${y}" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="${MUTED}">${esc(label)}</text>`;
    })
    .join("");
}

/** Shared x/y furniture for the two cartesian chart types. */
function axes(labels: string[], top: number, step: number): string {
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  let out = "";

  for (let v = 0; v <= top + 1e-9; v += step) {
    const y = PAD.top + plotH - (v / top) * plotH;
    out += `<line x1="${PAD.left}" y1="${num(y)}" x2="${W - PAD.right}" y2="${num(y)}" stroke="${GRID}" stroke-width="1"/>`;
    out += `<text x="${PAD.left - 10}" y="${num(y + 4)}" text-anchor="end" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="${MUTED}">${num(v)}</text>`;
  }

  // Every label if they fit, otherwise every nth — overlapping x labels are
  // less readable than fewer of them.
  const stride = Math.ceil(labels.length / Math.max(1, Math.floor(plotW / 70)));
  labels.forEach((label, i) => {
    if (i % stride !== 0) return;
    const x = PAD.left + ((i + 0.5) / labels.length) * plotW;
    out += `<text x="${num(x)}" y="${H - PAD.bottom + 22}" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="12" fill="${MUTED}">${esc(label)}</text>`;
  });

  return out;
}

function barChart(title: string, labels: string[], series: { name: string; values: number[] }[]): string {
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const max = Math.max(...series.flatMap((s) => s.values), 0);
  const { top, step } = niceScale(max);

  const slot = plotW / labels.length;
  const barW = Math.max(4, (slot * 0.68) / series.length);

  let bars = "";
  labels.forEach((_, i) => {
    series.forEach((s, si) => {
      const v = s.values[i] ?? 0;
      const h = top === 0 ? 0 : (v / top) * plotH;
      const x = PAD.left + i * slot + slot * 0.16 + si * barW;
      const y = PAD.top + plotH - h;
      bars += `<rect x="${num(x)}" y="${num(y)}" width="${num(barW)}" height="${num(Math.max(0, h))}" rx="3" fill="${SERIES[si % SERIES.length]}"/>`;
    });
  });

  return frame(title, axes(labels, top, step) + bars + legend(series.map((s) => s.name)));
}

function lineChart(title: string, labels: string[], series: { name: string; values: number[] }[]): string {
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const max = Math.max(...series.flatMap((s) => s.values), 0);
  const { top, step } = niceScale(max);

  const at = (i: number, v: number) => ({
    x: PAD.left + (labels.length === 1 ? plotW / 2 : (i / (labels.length - 1)) * plotW),
    y: PAD.top + plotH - (top === 0 ? 0 : (v / top) * plotH),
  });

  let paths = "";
  series.forEach((s, si) => {
    const colour = SERIES[si % SERIES.length];
    const points = labels.map((_, i) => at(i, s.values[i] ?? 0));
    paths += `<polyline fill="none" stroke="${colour}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${points.map((p) => `${num(p.x)},${num(p.y)}`).join(" ")}"/>`;
    paths += points.map((p) => `<circle cx="${num(p.x)}" cy="${num(p.y)}" r="3.5" fill="#FFFFFF" stroke="${colour}" stroke-width="2"/>`).join("");
  });

  return frame(title, axes(labels, top, step) + paths + legend(series.map((s) => s.name)));
}

function pieChart(title: string, labels: string[], values: number[]): string {
  const total = values.reduce((a, b) => a + Math.max(0, b), 0);
  const cx = PAD.left + 170;
  const cy = PAD.top + (H - PAD.top - PAD.bottom) / 2;
  const r = Math.min(150, (H - PAD.top - PAD.bottom) / 2 - 6);

  if (total <= 0) {
    return frame(title, `<text x="${PAD.left}" y="${cy}" font-family="Helvetica,Arial,sans-serif" font-size="14" fill="${MUTED}">No positive values to chart.</text>`);
  }

  let angle = -Math.PI / 2;
  let slices = "";
  labels.forEach((_, i) => {
    const share = Math.max(0, values[i] ?? 0) / total;
    const sweep = share * Math.PI * 2;
    const x1 = cx + r * Math.cos(angle);
    const y1 = cy + r * Math.sin(angle);
    angle += sweep;
    const x2 = cx + r * Math.cos(angle);
    const y2 = cy + r * Math.sin(angle);
    const large = sweep > Math.PI ? 1 : 0;
    // A single 100% slice cannot be drawn as an arc — the two endpoints are the
    // same point, so the path collapses. It is a circle.
    slices += share >= 0.999
      ? `<circle cx="${cx}" cy="${num(cy)}" r="${num(r)}" fill="${SERIES[i % SERIES.length]}"/>`
      : `<path d="M ${cx} ${num(cy)} L ${num(x1)} ${num(y1)} A ${num(r)} ${num(r)} 0 ${large} 1 ${num(x2)} ${num(y2)} Z" fill="${SERIES[i % SERIES.length]}"/>`;
  });

  // The key carries the percentages, because a label inside a thin slice is
  // unreadable and one outside it needs leader lines to stay attached.
  const keyX = cx + r + 48;
  const key = labels
    .map((label, i) => {
      const y = PAD.top + 18 + i * 24;
      const pct = Math.round((Math.max(0, values[i] ?? 0) / total) * 100);
      return `<rect x="${keyX}" y="${y - 10}" width="11" height="11" rx="2" fill="${SERIES[i % SERIES.length]}"/>` +
        `<text x="${keyX + 18}" y="${y}" font-family="Helvetica,Arial,sans-serif" font-size="13" fill="${INK}">${esc(label)} <tspan fill="${MUTED}">${pct}%</tspan></text>`;
    })
    .join("");

  return frame(title, slices + key);
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const auth = await verifyAuth(req);
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { title, chartType, labels, series, conversationId } = await req.json();
    if (!title || !Array.isArray(labels) || labels.length === 0 || !Array.isArray(series) || series.length === 0) {
      return new Response(JSON.stringify({ error: "title, labels and series required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const safeTitle = String(title).slice(0, 120);
    const type = ["bar", "line", "pie"].includes(String(chartType)) ? String(chartType) : "bar";
    const usedLabels = labels.slice(0, MAX_POINTS).map((l: unknown) => String(l ?? "").slice(0, 60));
    const usedSeries = series.slice(0, SERIES.length).map((s: Record<string, unknown>, i: number) => ({
      name: String(s?.name ?? `Series ${i + 1}`).slice(0, 60),
      values: (Array.isArray(s?.values) ? (s.values as unknown[]) : [])
        .slice(0, usedLabels.length)
        .map((v) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0)),
    }));

    const svg =
      type === "pie"
        // A pie of two series is two pies, which this does not draw. The first
        // series is the one being divided up.
        ? pieChart(safeTitle, usedLabels, usedSeries[0].values)
        : type === "line"
          ? lineChart(safeTitle, usedLabels, usedSeries)
          : barChart(safeTitle, usedLabels, usedSeries);

    const path = `${auth.userId}/${crypto.randomUUID()}/${safeTitle.replace(/[^a-z0-9-_ ]/gi, "").trim() || "chart"}.svg`;
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: auth.authHeader } } },
    );
    const mime = "image/svg+xml";
    const { error: upErr } = await supabase.storage.from("advisor-artifacts").upload(
      path,
      new TextEncoder().encode(svg),
      { contentType: mime, upsert: false },
    );
    if (upErr) throw upErr;

    const { data: row, error: insErr } = await supabase.from("advisor_artifacts").insert({
      user_id: auth.userId, conversation_id: conversationId || null,
      kind: "chart", title: safeTitle,
      content_json: { chartType: type, labels: usedLabels, series: usedSeries },
      file_path: path, file_mime: mime,
    }).select().single();
    if (insErr) throw insErr;

    return new Response(JSON.stringify({ artifact: row }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("generate-artifact-chart error", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
