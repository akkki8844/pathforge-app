import { useMemo, type ReactNode } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { cn } from "@/lib/utils";

/**
 * The small charts on a university's page. Plain bars and rules in the app's
 * own colours: each one answers one question at a glance and carries its
 * numbers as text, so nothing depends on reading a shape.
 */

/** Series colours for charts with several lines or segments: the brand blue, then neutral steps. */
const SERIES = ["hsl(var(--primary))", "hsl(222 47% 22%)", "hsl(199 60% 48%)", "hsl(222 12% 58%)", "hsl(28 70% 52%)", "hsl(160 40% 40%)", "hsl(340 45% 50%)", "hsl(48 70% 50%)", "hsl(222 10% 80%)"];

/** A figure with its label: the building block of every stats row. */
export function Stat({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-display text-[1.6rem] font-semibold leading-tight tabular-nums tracking-[-0.02em] text-foreground">{value}</dd>
      {sub && <dd className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{sub}</dd>}
    </div>
  );
}

/** A row of stats that fills its width, ruled like the facts strip under the hero. */
export function StatGrid({ children, min = "9.5rem" }: { children: ReactNode; min?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      <dl className="-mb-px -mr-px grid [&>*]:border-b [&>*]:border-r [&>*]:border-border [&>*]:px-4 [&>*]:py-3.5" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(50%, ${min}), 1fr))` }}>
        {children}
      </dl>
    </div>
  );
}

/** A share from 0 to 1 as a filled track. */
export function Meter({ value, label, detail }: { value: number; label: string; detail?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
        <span className="text-foreground">{label}</span>
        <span className="font-semibold tabular-nums text-foreground">{Math.round(pct)}%</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${label}: ${Math.round(pct)}%`}>
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      {detail && <p className="mt-1 text-[12px] text-muted-foreground">{detail}</p>}
    </div>
  );
}

/**
 * Labelled horizontal bars, longest first. `max` sets the full-width value;
 * by default the largest bar fills the track.
 */
export function BarList({ items, format, max }: { items: { label: string; value: number; note?: string }[]; format: (v: number) => string; max?: number }) {
  const top = max ?? Math.max(...items.map((i) => i.value), 0);
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.label}>
          <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
            <span className="min-w-0 truncate text-foreground" title={i.label}>
              {i.label}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-foreground">
              {format(i.value)}
              {i.note && <span className="ml-1.5 font-normal text-muted-foreground">{i.note}</span>}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary/85" style={{ width: `${top > 0 ? (i.value / top) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Parts of a whole as one bar with a legend underneath. */
export function StackBar({ parts, format }: { parts: { label: string; value: number }[]; format: (v: number) => string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (!total) return null;
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={parts.map((p) => `${p.label} ${format(p.value)}`).join(", ")}>
        {parts.map((p, i) => (
          <div key={p.label} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(p.value / total) * 100}%`, background: SERIES[i % SERIES.length] }} />
        ))}
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-[13px] [grid-template-columns:repeat(auto-fill,minmax(min(100%,13rem),1fr))]">
        {parts.map((p, i) => (
          <li key={p.label} className="flex min-w-0 items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: SERIES[i % SERIES.length] }} aria-hidden />
            <span className="min-w-0 truncate text-foreground/85">{p.label}</span>
            <span className="ml-auto shrink-0 font-semibold tabular-nums text-foreground">{format(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A middle-50% score range on the test's full scale: the band runs from the
 * 25th to the 75th percentile of admitted students, the tick marks the median.
 */
export function RangeBar({ label, range, scale }: { label: string; range: [number, number | null, number]; scale: [number, number] }) {
  const [lo, mid, hi] = range;
  const at = (v: number) => ((v - scale[0]) / (scale[1] - scale[0])) * 100;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
        <span className="text-foreground">{label}</span>
        <span className="font-semibold tabular-nums text-foreground">
          {lo} to {hi}
          {mid !== null && <span className="ml-1.5 font-normal text-muted-foreground">median {mid}</span>}
        </span>
      </div>
      <div className="relative mt-2 h-2.5 rounded-full bg-muted" role="img" aria-label={`${label}: middle half scored ${lo} to ${hi}${mid !== null ? `, median ${mid}` : ""}`}>
        <div className="absolute inset-y-0 rounded-full bg-primary/80" style={{ left: `${at(lo)}%`, width: `${Math.max(at(hi) - at(lo), 1.5)}%` }} />
        {mid !== null && <div className="absolute -inset-y-1 w-0.5 rounded bg-foreground" style={{ left: `calc(${at(mid)}% - 1px)` }} />}
      </div>
      <div className="mt-1 flex justify-between text-[11px] tabular-nums text-muted-foreground">
        <span>{scale[0]}</span>
        <span>{scale[1]}</span>
      </div>
    </div>
  );
}

/**
 * Rank over time, one line per ranking. Rank 1 sits at the top, so a line
 * that climbs is a school that improved.
 */
export function RankChart({ series }: { series: { key: string; name: string; points: [number, number][] }[] }) {
  const { data, maxRank } = useMemo(() => {
    const years = [...new Set(series.flatMap((s) => s.points.map(([y]) => y)))].sort((a, b) => a - b);
    const rows = years.map((year) => {
      const row: Record<string, number> = { year };
      for (const s of series) {
        const hit = s.points.find(([y]) => y === year);
        if (hit) row[s.key] = hit[1];
      }
      return row;
    });
    return { data: rows, maxRank: Math.max(...series.flatMap((s) => s.points.map(([, r]) => r))) };
  }, [series]);

  return (
    <div>
    {series.length > 1 && (
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-foreground/85">
        {series.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2">
            <span className="h-0.5 w-4 rounded" style={{ background: SERIES[i % SERIES.length] }} aria-hidden />
            {s.name}
          </li>
        ))}
      </ul>
    )}
    <div className="h-[17rem] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="year" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickLine={false} axisLine={{ stroke: "hsl(var(--border))" }} minTickGap={16} />
          <YAxis
            reversed
            allowDecimals={false}
            domain={[1, Math.max(5, Math.ceil(maxRank * 1.1))]}
            tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={false}
            tickFormatter={(v: number) => `#${v}`}
            width={52}
          />
          <Tooltip
            contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 10, fontSize: 13 }}
            labelStyle={{ fontWeight: 600, color: "hsl(var(--foreground))" }}
            formatter={(v, name) => [`#${v}`, String(name)]}
          />
          {series.map((s, i) => (
            <Line
              key={s.key}
              type="linear"
              dataKey={s.key}
              name={s.name}
              stroke={SERIES[i % SERIES.length]}
              strokeWidth={2.25}
              dot={{ r: 2.5, strokeWidth: 0, fill: SERIES[i % SERIES.length] }}
              activeDot={{ r: 4.5 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
    </div>
  );
}
