import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { majors } from "@/lib/majors";
import { DISCOVERY_SURFACES } from "@/lib/discovery/surfaces";
import { careerPhoto } from "@/lib/discovery/photos";
import { loadCareers, people, signed, usd, usdShort, type Career, type Careers } from "@/lib/discovery/catalogue";
import { useFaceted, type FacetDef, type SortDef } from "../useFaceted";
import {
  ActionLink,
  AskAdvisor,
  Body,
  CARD,
  CardPhoto,
  CardSkeleton,
  Detail,
  DetailPhoto,
  DetailSection,
  Empty,
  Eyebrow,
  ExploreHero,
  FacetPanel,
  Facts,
  FilterSkeleton,
  LinkChip,
  LoadError,
  Pill,
  ResultsBar,
  Rise,
  Shelf,
  SourceNote,
  SwitchRow,
  Toolbar,
} from "../kit";

/**
 * Careers: every occupation the U.S. Bureau of Labor Statistics projects that
 * typically needs a degree, with what it pays, how fast it is growing and how
 * many openings it has a year.
 *
 * The figures are the BLS's own. The fields of study each career is linked to
 * are Pathforge's reading, since the BLS records how much education a job
 * needs but not in what.
 */

const PAY = ["Under $50,000", "$50,000 to $80,000", "$80,000 to $120,000", "Over $120,000"];
const payBand = (w?: number) => (w === undefined ? [] : [w < 50000 ? PAY[0] : w < 80000 ? PAY[1] : w < 120000 ? PAY[2] : PAY[3]]);

const GROWTH = ["Shrinking", "Growing up to 5%", "Growing 5% to 10%", "Growing over 10%"];
const growthBand = (c?: number) =>
  c === undefined ? [] : [c < 0 ? GROWTH[0] : c < 5 ? GROWTH[1] : c < 10 ? GROWTH[2] : GROWTH[3]];

const EDUCATION = ["Associate's degree", "Bachelor's degree", "Master's degree", "Doctoral or professional degree"];
const eduShort = (e: string) =>
  e === "Doctoral or professional degree" ? "Doctorate" : e.replace(/'s degree$/, "'s");

const FACETS: FacetDef<Career>[] = [
  { key: "field", label: "Field", values: (c) => [c.field], collapse: 8 },
  { key: "study", label: "Fields of study", values: (c) => c.majors, collapse: 6, searchable: true },
  { key: "edu", label: "Education to enter", values: (c) => [c.education], order: EDUCATION },
  { key: "pay", label: "Median pay", values: (c) => payBand(c.wage), order: PAY },
  { key: "growth", label: "Growth to 2035", values: (c) => growthBand(c.growth), order: GROWTH },
];

const byName = (a: Career, b: Career) => a.title.localeCompare(b.title);
const desc = (get: (c: Career) => number | undefined) => (a: Career, b: Career) => {
  const x = get(a);
  const y = get(b);
  if (x === undefined && y === undefined) return byName(a, b);
  if (x === undefined) return 1;
  if (y === undefined) return -1;
  return y - x || byName(a, b);
};

const SORTS: SortDef<Career>[] = [
  { key: "openings", label: "Most openings a year", compare: desc((c) => c.openings) },
  { key: "pay", label: "Highest paid", compare: desc((c) => c.wage) },
  { key: "growth", label: "Fastest growing", compare: desc((c) => c.growth) },
  { key: "name", label: "Name, A to Z", compare: byName },
];

const text = (c: Career) => `${c.title} ${c.field} ${c.majors.join(" ")}`;

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export default function CareersView() {
  const meta = DISCOVERY_SURFACES.careers;
  const { onboardingData } = useAuth();
  const major = onboardingData?.intended_major?.trim() || "";

  const [data, setData] = useState<Careers | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    loadCareers()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const rows = data?.rows ?? null;
  const [mine, setMine] = useState(false);
  const fits = useCallback((c: Career) => c.majors.includes(major), [major]);
  const canFilterMine = !!major && !!rows?.some(fits);

  const f = useFaceted({ items: rows, facets: FACETS, sorts: SORTS, text, extraFilter: mine && canFilterMine ? fits : undefined });

  const stats = useMemo(() => {
    if (!data) return null;
    const wages = data.rows.map((c) => c.wage).filter((w): w is number => w !== undefined);
    const faster = data.rows.filter((c) => (c.growth ?? -Infinity) > data.all.growth).length;
    return [
      { value: data.rows.length.toLocaleString("en-US"), label: "careers that need a degree" },
      { value: usd(median(wages)), label: "their median pay" },
      { value: faster.toLocaleString("en-US"), label: `growing faster than the ${signed(data.all.growth)} for all jobs` },
      { value: people(data.rows.reduce((n, c) => n + (c.openings ?? 0), 0)), label: "openings a year between them" },
    ];
  }, [data]);

  const opened = useMemo(() => rows?.find((c) => c.id === f.open) ?? null, [rows, f.open]);
  const shownIds = useMemo(() => new Set(f.results.map((c) => c.id)), [f.results]);

  const panel = rows ? (
    <FacetPanel
      f={f}
      facets={FACETS}
      top={
        canFilterMine ? (
          <SwitchRow on={mine} onChange={setMine}>
            <span className="min-w-0">
              Open to my major
              <span className="block truncate text-[12px] font-normal text-muted-foreground">{major}</span>
            </span>
          </SwitchRow>
        ) : null
      }
    />
  ) : (
    <FilterSkeleton />
  );

  return (
    <>
      <ExploreHero
        surface={meta}
        lede="Work backwards from the job: what it pays, whether it is growing, how many openings there are each year, and the fields of study that lead into it."
        stats={stats}
      />
      <Toolbar f={f} sorts={SORTS} placeholder="Search careers" panel={panel} label="Search careers" />
      <Body panel={panel}>
        {data && (
          <PayGrowth data={data} shown={shownIds} onPick={(id) => f.setOpen(id)} />
        )}
        <ResultsBar f={f} loaded={!!rows} one="career" many="careers" />
        {failed ? (
          <LoadError retry={load} />
        ) : !rows ? (
          <Shelf>
            {Array.from({ length: 9 }, (_, i) => (
              <CardSkeleton key={i} photo />
            ))}
          </Shelf>
        ) : f.results.length === 0 ? (
          <Empty f={f} what="careers" />
        ) : (
          <Shelf>
            {f.results.slice(0, f.shown).map((c, i) => (
              <Rise key={c.id} i={i}>
                <CareerCard c={c} all={data!.all.growth} onOpen={() => f.setOpen(c.id)} />
              </Rise>
            ))}
          </Shelf>
        )}
        {rows && f.results.length > f.shown && <div ref={f.sentinel} className="h-px" aria-hidden />}
        {data && (
          <SourceNote>
            Pay, growth, openings and education from the{" "}
            <a href={data.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
              U.S. Bureau of Labor Statistics Employment Projections, {data.year} to {data.horizon}
            </a>
            . Pay is the median annual wage for wage and salary workers in the United States, so it leaves out the
            self-employed. The fields of study each career links to are Pathforge's own reading. Photographs are public
            domain, from NASA and museum open-access collections.
          </SourceNote>
        )}
      </Body>

      <CareerDetail
        c={opened}
        data={data}
        onClose={() => f.setOpen(null)}
        onPick={(id) => f.setOpen(id)}
      />
    </>
  );
}

/* -------------------------------------------------------------------- card */

function Growth({ value, all }: { value?: number; all: number }) {
  if (value === undefined) return <span className="text-muted-foreground">No projection</span>;
  const up = value >= 0;
  return (
    <span className={cn("inline-flex items-center gap-1 font-medium tabular-nums", value > all ? "text-primary" : "text-foreground/80")}>
      {up ? <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> : <ArrowDownRight className="h-3.5 w-3.5" aria-hidden />}
      {signed(value)}
    </span>
  );
}

function CareerCard({ c, all, onOpen }: { c: Career; all: number; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={CARD}>
      <CardPhoto photo={careerPhoto(c)} />
      <div className="flex items-start justify-between gap-3">
        <Eyebrow>{c.field}</Eyebrow>
        <Pill>{eduShort(c.education)}</Pill>
      </div>
      <h3 className="mt-2.5 line-clamp-2 font-display text-[16.5px] font-semibold leading-[1.25] tracking-[-0.015em] text-foreground">
        {c.title}
      </h3>

      <div className="mt-auto pt-5">
        <p className="font-display text-[1.75rem] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
          {c.wage !== undefined ? usd(c.wage) : "Not published"}
          {c.wageFloor && <span className="ml-1 text-[13px] font-medium text-muted-foreground">or more</span>}
        </p>
        <p className="mt-1.5 text-[12px] text-muted-foreground">median pay a year</p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3.5 text-[12px]">
        <span className="min-w-0">
          <Growth value={c.growth} all={all} />
          <span className="block truncate text-muted-foreground">to 2035</span>
        </span>
        <span className="min-w-0">
          <span className="block font-medium tabular-nums text-foreground/85">{c.openings !== undefined ? people(c.openings) : "Not published"}</span>
          <span className="block truncate text-muted-foreground">openings a year</span>
        </span>
      </div>
    </button>
  );
}

/* ------------------------------------------------------------------- chart */

/**
 * Pay against growth, one dot per career. The careers the filters leave in
 * are drawn in the accent; the rest stay as a grey field behind them, so a
 * filter reads as a selection from the whole economy rather than a new chart.
 */
const PayGrowth = memo(function PayGrowth({
  data,
  shown,
  onPick,
}: {
  data: Careers;
  shown: Set<string>;
  onPick: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const height = width < 520 ? 260 : 320;
  const m = { top: 18, right: 18, bottom: 40, left: 54 };
  const iw = Math.max(0, width - m.left - m.right);
  const ih = height - m.top - m.bottom;

  const pts = useMemo(() => data.rows.filter((c) => c.wage !== undefined && c.growth !== undefined), [data]);
  const xs = pts.map((c) => c.growth!);
  const x0 = Math.min(-10, Math.floor(Math.min(...xs) / 10) * 10);
  const x1 = Math.max(40, Math.ceil(Math.max(...xs) / 10) * 10);
  const y0 = Math.log(30000);
  const y1 = Math.log(Math.max(520000, ...pts.map((c) => c.wage!)) * 1.02);
  const sx = (v: number) => m.left + ((v - x0) / (x1 - x0)) * iw;
  const sy = (v: number) => m.top + ih - ((Math.log(v) - y0) / (y1 - y0)) * ih;
  const yTicks = [50000, 100000, 200000, 400000];
  const xTicks: number[] = [];
  for (let v = x0; v <= x1; v += 10) xTicks.push(v);

  const [hover, setHover] = useState<Career | null>(null);
  const move = (e: React.PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left + m.left;
    const py = e.clientY - r.top + m.top;
    let best: Career | null = null;
    let bestD = 18 * 18;
    for (const c of pts) {
      if (!shown.has(c.id)) continue;
      const dx = sx(c.growth!) - px;
      const dy = sy(c.wage!) - py;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    setHover(best);
  };

  const inCount = pts.filter((c) => shown.has(c.id)).length;

  return (
    <figure className="mb-6 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-1">
        <span className="font-display text-[15px] font-semibold tracking-[-0.01em] text-foreground">Pay against growth</span>
        <span className="text-[12.5px] text-muted-foreground">
          {inCount.toLocaleString("en-US")} of {pts.length.toLocaleString("en-US")} careers highlighted. Hover a dot, click to open.
        </span>
      </figcaption>
      <div ref={box} className="relative mt-3">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`Scatter chart of ${pts.length} careers, median pay against projected growth to ${data.horizon}. The list below holds the same careers.`}
            className="block select-none"
          >
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={m.left} x2={m.left + iw} y1={sy(t)} y2={sy(t)} className="stroke-border" strokeWidth={1} />
                <text x={m.left - 10} y={sy(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                  {usdShort(t)}
                </text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={t} x={sx(t)} y={m.top + ih + 18} textAnchor="middle" className="fill-muted-foreground text-[11px] tabular-nums">
                {t > 0 ? `+${t}%` : `${t}%`}
              </text>
            ))}
            <line x1={sx(0)} x2={sx(0)} y1={m.top} y2={m.top + ih} className="stroke-foreground/25" strokeWidth={1} />

            {/* The economy as a whole, for reference. */}
            <line x1={sx(data.all.growth)} x2={sx(data.all.growth)} y1={m.top} y2={m.top + ih} className="stroke-primary/50" strokeDasharray="3 4" />
            <line x1={m.left} x2={m.left + iw} y1={sy(data.all.wage)} y2={sy(data.all.wage)} className="stroke-primary/50" strokeDasharray="3 4" />
            <text x={m.left + iw} y={sy(data.all.wage) - 6} textAnchor="end" className="fill-muted-foreground text-[10.5px]">
              All jobs: {usd(data.all.wage)}
            </text>
            <text x={sx(data.all.growth) + 6} y={m.top + 10} className="fill-muted-foreground text-[10.5px]">
              All jobs: {signed(data.all.growth)}
            </text>

            {pts.map((c) =>
              shown.has(c.id) ? null : (
                <circle key={c.id} cx={sx(c.growth!)} cy={sy(c.wage!)} r={3} className="fill-foreground" fillOpacity={0.1} />
              ),
            )}
            {pts.map((c) =>
              shown.has(c.id) ? (
                <circle key={c.id} cx={sx(c.growth!)} cy={sy(c.wage!)} r={3.6} className="fill-primary" fillOpacity={0.55} />
              ) : null,
            )}
            {hover && (
              <circle cx={sx(hover.growth!)} cy={sy(hover.wage!)} r={7} className="fill-primary stroke-background" strokeWidth={2.5} />
            )}

            <text x={m.left + iw / 2} y={height - 4} textAnchor="middle" className="fill-muted-foreground text-[11px]">
              Projected growth, {data.year} to {data.horizon}
            </text>
            <rect
              x={m.left}
              y={m.top}
              width={iw}
              height={ih}
              fill="transparent"
              className={hover ? "cursor-pointer" : undefined}
              onPointerMove={move}
              onPointerLeave={() => setHover(null)}
              onClick={() => hover && onPick(hover.id)}
            />
          </svg>
        )}
        {hover && width > 0 && (
          <div
            className="pointer-events-none absolute z-10 w-max max-w-[16rem] rounded-lg border border-border bg-popover px-3 py-2 text-[12.5px] shadow-lg"
            style={{
              left: Math.min(Math.max(sx(hover.growth!) - 60, 0), width - 200),
              top: Math.max(sy(hover.wage!) - 72, 0),
            }}
          >
            <p className="font-medium leading-snug text-foreground">{hover.title}</p>
            <p className="mt-0.5 tabular-nums text-muted-foreground">
              {usd(hover.wage!)} &middot; {signed(hover.growth!)}
            </p>
          </div>
        )}
        {width === 0 && <div style={{ height }} aria-hidden />}
      </div>
    </figure>
  );
});

/* ------------------------------------------------------------------ detail */

const majorId = new Map(majors.map((m) => [m.name, m.id]));

function CareerDetail({
  c,
  data,
  onClose,
  onPick,
}: {
  c: Career | null;
  data: Careers | null;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const [last, setLast] = useState<Career | null>(c);
  useEffect(() => {
    if (c) setLast(c);
  }, [c]);
  const r = c ?? last;

  const near = useMemo(() => {
    if (!r || !data) return [];
    return data.rows
      .filter((o) => o.id !== r.id && o.field === r.field && o.wage !== undefined)
      .sort((a, b) => Math.abs((a.wage ?? 0) - (r.wage ?? 0)) - Math.abs((b.wage ?? 0) - (r.wage ?? 0)))
      .slice(0, 5);
  }, [r, data]);

  if (!r || !data) return null;
  const max = Math.max(r.jobs ?? 0, r.jobsLater ?? 0);

  return (
    <Detail
      open={!!c}
      onClose={onClose}
      eyebrow={r.field}
      title={r.title}
      media={<DetailPhoto photo={careerPhoto(r)} />}
      actions={
        <>
          {r.ooh && (
            <ActionLink href={r.ooh} primary>
              Read the BLS profile
            </ActionLink>
          )}
          <AskAdvisor prompt={`I'm interested in this career: ${r.title}. What should I study, and what can I do in high school to get there?`} />
        </>
      }
    >
      <Facts
        items={[
          { label: "Median pay", value: r.wage !== undefined ? `${usd(r.wage)}${r.wageFloor ? "+" : ""}` : "Not published", hint: "a year" },
          { label: `Growth to ${data.horizon}`, value: r.growth !== undefined ? signed(r.growth) : "None given", hint: `all jobs: ${signed(data.all.growth)}` },
          { label: "Openings", value: r.openings !== undefined ? people(r.openings) : "None given", hint: "a year, on average" },
          { label: "To enter", value: eduShort(r.education), hint: r.education === "Doctoral or professional degree" ? "doctoral or professional" : undefined },
          { label: "Experience", value: r.experience ?? "None", hint: "in a related job" },
          { label: "Training", value: r.training ?? "None", hint: "once hired" },
        ]}
      />

      {r.jobs !== undefined && r.jobsLater !== undefined && max > 0 && (
        <DetailSection title="People in the job">
          <div className="space-y-2.5">
            {[
              { year: data.year, value: r.jobs },
              { year: data.horizon, value: r.jobsLater },
            ].map((b, i) => (
              <div key={b.year} className="grid grid-cols-[3rem_minmax(0,1fr)_6.5rem] items-center gap-3 text-[13px]">
                <span className="tabular-nums text-muted-foreground">{b.year}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-foreground/[0.06]">
                  <span
                    className={cn("block h-full rounded-full", i === 0 ? "bg-foreground/30" : "bg-primary")}
                    style={{ width: `${(b.value / max) * 100}%` }}
                  />
                </span>
                <span className="text-right font-medium tabular-nums text-foreground">{people(b.value)}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[12px] text-muted-foreground">{data.horizon} is the BLS projection.</p>
        </DetailSection>
      )}

      <DetailSection title="Fields of study that lead here">
        <div className="flex flex-wrap gap-2">
          {r.majors.map((m) =>
            majorId.has(m) ? (
              <LinkChip key={m} to={`/explore/programs?open=${encodeURIComponent(majorId.get(m)!)}`}>
                {m}
              </LinkChip>
            ) : (
              <Pill key={m}>{m}</Pill>
            ),
          )}
        </div>
      </DetailSection>

      {near.length > 0 && (
        <DetailSection title="Close by in the same field">
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {near.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => onPick(o.id)}
                  className="flex w-full items-center justify-between gap-4 bg-card px-4 py-3 text-left text-[13.5px] transition-colors hover:bg-muted"
                >
                  <span className="min-w-0 truncate text-foreground">{o.title}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{usd(o.wage!)}</span>
                </button>
              </li>
            ))}
          </ul>
        </DetailSection>
      )}
    </Detail>
  );
}
