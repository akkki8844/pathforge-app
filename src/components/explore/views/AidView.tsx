import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { cn } from "@/lib/utils";
import { DISCOVERY_SURFACES } from "@/lib/discovery/surfaces";
import { schoolStandIn } from "@/lib/discovery/photos";
import { loadAid, pct, usd, type Aid, type School } from "@/lib/discovery/catalogue";
import { loadAtlas, type University } from "@/lib/universityAtlas";
import { stateName } from "@/lib/aidPath";
import { CampusPhoto } from "@/components/universities/UniVisuals";
import { AidFormsSection, AidPathSection } from "@/components/explore/AidPath";
import { useAidPath } from "@/hooks/useAidPath";
import { useFaceted, type FacetDef, type SortDef } from "../useFaceted";
import {
  ActionLink,
  AskAdvisor,
  Body,
  CARD,
  CardSkeleton,
  Detail,
  DetailSection,
  Empty,
  ExploreHero,
  FacetPanel,
  Facts,
  FilterSkeleton,
  LoadError,
  ResultsBar,
  Rise,
  Shelf,
  SourceNote,
  Toolbar,
} from "../kit";

/**
 * Financial aid: what families actually paid, by income, at every four-year
 * college in the U.S. federal data.
 *
 * The sticker price is the number that scares students off; the net price is
 * the one they would pay. The College Scorecard publishes the second at five
 * family incomes, which turns "can I afford this" from a guess into a lookup.
 * The page asks for an income once and reads every school at it.
 */

const INCOME = [
  { key: "all", short: "Any income", long: "across all incomes" },
  { key: "0", short: "Under $30k", long: "with family income under $30,000" },
  { key: "1", short: "$30k to $48k", long: "with family income of $30,001 to $48,000" },
  { key: "2", short: "$48k to $75k", long: "with family income of $48,001 to $75,000" },
  { key: "3", short: "$75k to $110k", long: "with family income of $75,001 to $110,000" },
  { key: "4", short: "Over $110k", long: "with family income over $110,000" },
] as const;

const RATE = ["Under 10%", "10% to 25%", "25% to 50%", "50% and over"];
const rateBand = (r?: number) => (r === undefined ? [] : [r < 0.1 ? RATE[0] : r < 0.25 ? RATE[1] : r < 0.5 ? RATE[2] : RATE[3]]);
const SIZE = ["Under 2,000", "2,000 to 10,000", "10,000 to 30,000", "Over 30,000"];
const sizeBand = (n?: number) => (n === undefined ? [] : [n < 2000 ? SIZE[0] : n < 10000 ? SIZE[1] : n < 30000 ? SIZE[2] : SIZE[3]]);

const FACETS: FacetDef<School>[] = [
  { key: "type", label: "Type", values: (s) => [s.control === "public" ? "Public" : "Private non-profit"], order: ["Public", "Private non-profit"] },
  { key: "admit", label: "Admission rate", values: (s) => rateBand(s.admitRate), order: RATE },
  { key: "size", label: "Undergraduates", values: (s) => sizeBand(s.undergrads), order: SIZE },
  { key: "state", label: "State", values: (s) => [stateName(s.state)], collapse: 8, searchable: true },
];

const text = (s: School) => `${s.name} ${s.city} ${stateName(s.state)} ${s.state}`;

/** The price a school charged at the chosen income, or its overall average. */
const priceAt = (s: School, income: string) => (income === "all" ? s.net : s.byIncome[Number(income)] ?? undefined);

const ascBy = (get: (s: School) => number | undefined) => (a: School, b: School) => {
  const x = get(a);
  const y = get(b);
  if (x === undefined && y === undefined) return a.name.localeCompare(b.name);
  if (x === undefined) return 1;
  if (y === undefined) return -1;
  return x - y || a.name.localeCompare(b.name);
};

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

export default function AidView() {
  const meta = DISCOVERY_SURFACES.aid;
  const aid = useAidPath();

  const [data, setData] = useState<Aid | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    loadAid()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  // Campus photographs, matched to the federal rows by web domain. Only a
  // domain that belongs to exactly one school on each side counts: a state
  // system sharing one domain across ten campuses would otherwise put the
  // flagship's photograph on all ten.
  const [photos, setPhotos] = useState<Map<string, University> | null>(null);
  useEffect(() => {
    if (!data) return;
    let live = true;
    loadAtlas()
      .then((atlas) => {
        if (!live) return;
        const seen = new Map<string, number>();
        for (const s of data.rows) seen.set(s.domain, (seen.get(s.domain) ?? 0) + 1);
        const atlasBy = new Map<string, University | null>();
        for (const u of atlas.list) {
          if (u.countryCode !== "US" || !u.domain) continue;
          const d = u.domain.replace(/^www\./, "");
          atlasBy.set(d, atlasBy.has(d) ? null : u);
        }
        const out = new Map<string, University>();
        for (const s of data.rows) {
          const u = atlasBy.get(s.domain);
          if (u && seen.get(s.domain) === 1) out.set(s.id, u);
        }
        setPhotos(out);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [data]);

  const rows = data?.rows ?? null;

  // The income lives in the URL with the filters. The default order is the
  // Universities shelf's, best known first, because a list that opens on the
  // cheapest colleges in the country opens on schools almost nobody is
  // looking for; the price sort is one click away and is the next option.
  const incomeSorts = useCallback(
    (income: string, known: Map<string, University> | null): SortDef<School>[] => [
      {
        key: "known",
        label: "Best known first",
        compare: (a, b) =>
          (known?.get(b.id)?.reach ?? -1) - (known?.get(a.id)?.reach ?? -1) ||
          (b.undergrads ?? 0) - (a.undergrads ?? 0) ||
          a.name.localeCompare(b.name),
      },
      { key: "price", label: "Lowest price paid", compare: ascBy((s) => priceAt(s, income)) },
      { key: "sticker", label: "Lowest sticker price", compare: ascBy((s) => s.cost) },
      {
        key: "aid",
        label: "Biggest discount",
        compare: ascBy((s) => {
          const p = priceAt(s, income);
          return p === undefined ? undefined : -(s.cost - p);
        }),
      },
      { key: "selective", label: "Most selective", compare: ascBy((s) => s.admitRate) },
      { key: "name", label: "Name, A to Z", compare: (a, b) => a.name.localeCompare(b.name) },
    ],
    [],
  );
  const [params] = useSearchParams();
  const [income, setIncome] = useState(() => {
    const v = params.get("income");
    return v && INCOME.some((i) => i.key === v) ? v : "all";
  });
  const sorts = useMemo(() => incomeSorts(income, photos), [incomeSorts, income, photos]);
  const f = useFaceted({ items: rows, facets: FACETS, sorts, text });

  const pickIncome = (key: string) => {
    setIncome(key);
    f.update((n) => (key === "all" ? n.delete("income") : n.set("income", key)));
  };
  const inc = INCOME.find((i) => i.key === income) ?? INCOME[0];

  const stats = useMemo(() => {
    if (!rows) return null;
    const prices = rows.map((s) => priceAt(s, income)).filter((p): p is number => p !== undefined);
    return [
      { value: rows.length.toLocaleString("en-US"), label: "four-year colleges" },
      { value: usd(median(rows.map((s) => s.cost))), label: "typical sticker price a year" },
      { value: usd(median(prices)), label: `typical price paid, ${inc.short.toLowerCase()}` },
      { value: prices.filter((p) => p < 10000).length.toLocaleString("en-US"), label: `under $10,000, ${inc.short.toLowerCase()}` },
    ];
  }, [rows, income, inc.short]);

  const opened = useMemo(() => rows?.find((s) => s.id === f.open) ?? null, [rows, f.open]);
  const panel = rows ? <FacetPanel f={f} facets={FACETS} /> : <FilterSkeleton />;

  return (
    <>
      <ExploreHero
        surface={meta}
        lede="The sticker price is not the price. Pick your family's income and see what students like you actually paid at each college, after grants and scholarships."
        stats={stats}
      />
      <AidPathSection aid={aid} />
      <Toolbar f={f} sorts={sorts} placeholder="Search colleges or places" panel={panel} label="Search colleges">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <span id="income-label" className="shrink-0 text-[13px] font-medium text-foreground">
            Family income
          </span>
          <div
            role="radiogroup"
            aria-labelledby="income-label"
            className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:pb-0"
          >
            {INCOME.map((i) => {
              const on = i.key === income;
              return (
                <button
                  key={i.key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => pickIncome(i.key)}
                  className={cn(
                    "h-9 shrink-0 rounded-lg px-3.5 text-[13px] font-medium tabular-nums transition-colors active:scale-[0.98]",
                    on ? "bg-foreground text-background" : "border border-border bg-card text-foreground/80 hover:bg-muted",
                  )}
                >
                  {i.short}
                </button>
              );
            })}
          </div>
        </div>
      </Toolbar>
      <Body panel={panel}>
        <ResultsBar f={f} loaded={!!rows} one="college" many="colleges" />
        {failed ? (
          <LoadError retry={load} />
        ) : !rows ? (
          <Shelf>
            {Array.from({ length: 9 }, (_, i) => (
              <CardSkeleton key={i} tall />
            ))}
          </Shelf>
        ) : f.results.length === 0 ? (
          <Empty f={f} what="colleges" />
        ) : (
          <Shelf>
            {f.results.slice(0, f.shown).map((s, i) => (
              <Rise key={s.id} i={i}>
                <SchoolCard s={s} income={income} uni={photos?.get(s.id)} onOpen={() => f.setOpen(s.id)} />
              </Rise>
            ))}
          </Shelf>
        )}
        {rows && f.results.length > f.shown && <div ref={f.sentinel} className="h-px" aria-hidden />}
        {data && (
          <SourceNote>
            From the{" "}
            <a href={data.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-foreground">
              U.S. Department of Education College Scorecard
            </a>
            , most recent release. The price paid is the average net price: the full cost of attendance (tuition, fees,
            housing, food and books) minus grant and scholarship aid, for full-time first-year students who received
            federal financial aid. At public colleges it is for in-state students. Loans are not subtracted, because
            they are repaid. Your own price can differ, so run each college's net price calculator before you decide.
            Campus photographs from Wikimedia Commons.
          </SourceNote>
        )}
      </Body>

      <SchoolDetail s={opened} data={data} income={income} uni={opened ? photos?.get(opened.id) : undefined} aid={aid} onClose={() => f.setOpen(null)} />
    </>
  );
}

/* -------------------------------------------------------------------- card */

function SchoolCard({ s, income, uni, onOpen }: { s: School; income: string; uni?: University; onOpen: () => void }) {
  const price = priceAt(s, income);
  const share = price === undefined ? 0 : Math.max(0, Math.min(1, price / s.cost));
  return (
    <button type="button" onClick={onOpen} className={cn(CARD, "overflow-hidden p-0")}>
      <div className="relative isolate aspect-[16/8] w-full overflow-hidden bg-[#14203d]">
        {uni ? (
          <CampusPhoto
            uni={uni}
            sizes="(min-width: 1280px) 24vw, (min-width: 768px) 40vw, 100vw"
            className="transition-transform duration-700 ease-entrance group-hover:scale-[1.04]"
          />
        ) : (
          <img
            src={schoolStandIn(s.id).src}
            srcSet={schoolStandIn(s.id).srcSet}
            sizes="(min-width: 1280px) 24vw, (min-width: 768px) 40vw, 100vw"
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}
        <span className="absolute inset-0 bg-[rgba(5,11,26,0.42)]" aria-hidden />
        <span className="absolute left-3.5 top-3 text-[11px] font-medium uppercase tracking-[0.08em] text-white/90 [text-shadow:0_1px_3px_rgba(3,9,23,0.6)]">
          {s.control === "public" ? "Public" : "Private"}
        </span>
        <span className="absolute inset-x-0 bottom-0 p-3.5 [text-shadow:0_1px_3px_rgba(3,9,23,0.6)]">
          <span className="line-clamp-2 font-display text-[15.5px] font-semibold leading-[1.2] tracking-[-0.01em] text-white">{s.name}</span>
          <span className="mt-0.5 block truncate text-[12px] text-white/80">
            {s.city}, {stateName(s.state)}
          </span>
        </span>
      </div>

      <div className="flex flex-1 flex-col p-5 pt-4">
        <p className="text-[12px] text-muted-foreground">Average paid a year</p>
        <p className="mt-1 font-display text-[1.75rem] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground">
          {price === undefined ? <span className="text-[15px] font-medium text-muted-foreground">Not reported at this income</span> : usd(price)}
        </p>
        {price !== undefined && price < 0 && <p className="mt-1 text-[12px] text-primary">Aid exceeded the full cost</p>}

        <div className="mt-4">
          <span className="block h-1.5 overflow-hidden rounded-full bg-foreground/[0.08]" aria-hidden>
            <span className="block h-full rounded-full bg-primary" style={{ width: `${share * 100}%` }} />
          </span>
          <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[12px] text-muted-foreground">
            <span className="tabular-nums">{price !== undefined && price < s.cost ? `${pct(1 - Math.max(0, price) / s.cost)} off` : "\u00a0"}</span>
            <span className="tabular-nums">Sticker {usd(s.cost)}</span>
          </div>
        </div>

        <div className="mt-auto grid grid-cols-3 gap-2 border-t border-border pt-3.5 text-[12px]">
          <Mini label="admitted" value={s.admitRate !== undefined ? pct(s.admitRate) : "No data"} />
          <Mini label="get Pell" value={s.pell !== undefined ? pct(s.pell) : "No data"} />
          <Mini label="median debt" value={s.debt !== undefined ? usd(s.debt) : "No data"} />
        </div>
      </div>
    </button>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <span className="min-w-0">
      <span className="block truncate font-medium tabular-nums text-foreground/85">{value}</span>
      <span className="block truncate text-muted-foreground">{label}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ detail */

function SchoolDetail({
  s,
  data,
  income,
  uni,
  aid,
  onClose,
}: {
  s: School | null;
  data: Aid | null;
  income: string;
  uni?: University;
  aid: ReturnType<typeof useAidPath>;
  onClose: () => void;
}) {
  const [last, setLast] = useState<{ s: School; uni?: University } | null>(s ? { s, uni } : null);
  useEffect(() => {
    if (s) setLast({ s, uni });
  }, [s, uni]);
  const r = s ?? last?.s;
  const photo = s ? uni : last?.uni;
  if (!r || !data) return null;

  const scale = Math.max(r.cost, ...r.byIncome.map((v) => v ?? 0));

  return (
    <Detail
      open={!!s}
      onClose={onClose}
      eyebrow={
        <>
          {r.control === "public" ? "Public" : "Private non-profit"} <span aria-hidden>&middot;</span> {r.city}, {stateName(r.state)}
        </>
      }
      title={r.name}
      media={
        photo ? (
          <div className="relative aspect-[16/7] w-full overflow-hidden bg-[#14203d]">
            <CampusPhoto uni={photo} sizes="36rem" widths={[500, 960]} eager />
          </div>
        ) : undefined
      }
      actions={
        <>
          {r.calculator && (
            <ActionLink href={r.calculator} primary>
              Net price calculator
            </ActionLink>
          )}
          {photo && <ActionLink to={`/universities/${encodeURIComponent(photo.key)}`}>University profile</ActionLink>}
          <AskAdvisor prompt={`What would ${r.name} likely cost my family, and how do I improve my aid there?`} />
        </>
      }
    >
      <DetailSection title="What families paid, by income" aside={<span className="text-[11.5px] text-muted-foreground">a year</span>}>
        <div className="space-y-2.5">
          {data.brackets.map((label, i) => {
            const v = r.byIncome[i];
            const on = income === String(i);
            return (
              <div key={label} className="grid grid-cols-[7.5rem_minmax(0,1fr)_5.5rem] items-center gap-3 text-[13px]">
                <span className={cn("truncate tabular-nums", on ? "font-semibold text-foreground" : "text-muted-foreground")}>{INCOME[i + 1].short}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-foreground/[0.06]">
                  {v !== null && v !== undefined && (
                    <span
                      className={cn("block h-full rounded-full", on ? "bg-primary" : "bg-primary/45")}
                      style={{ width: `${(Math.max(0, v) / scale) * 100}%` }}
                    />
                  )}
                </span>
                <span className={cn("text-right tabular-nums", on ? "font-semibold text-foreground" : "text-foreground/80")}>
                  {v === null || v === undefined ? "None given" : usd(v)}
                </span>
              </div>
            );
          })}
          <div className="grid grid-cols-[7.5rem_minmax(0,1fr)_5.5rem] items-center gap-3 border-t border-border pt-2.5 text-[13px]">
            <span className="text-muted-foreground">Sticker price</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-foreground/[0.06]">
              <span className="block h-full rounded-full bg-foreground/25" style={{ width: `${(r.cost / scale) * 100}%` }} />
            </span>
            <span className="text-right tabular-nums text-foreground/80">{usd(r.cost)}</span>
          </div>
        </div>
        <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
          Average for first-year students on federal aid, after grants and scholarships.
          {r.control === "public" ? " In-state students." : ""} A negative figure means aid covered more than the full cost.
        </p>
      </DetailSection>

      <AidFormsSection aid={aid} school={r} />

      <Facts
        items={[
          { label: "Admitted", value: r.admitRate !== undefined ? pct(r.admitRate) : "Open or none given" },
          { label: "Undergraduates", value: r.undergrads !== undefined ? r.undergrads.toLocaleString("en-US") : "None given" },
          ...(r.control === "public" && r.tuitionIn !== undefined && r.tuitionOut !== undefined && r.tuitionIn !== r.tuitionOut
            ? [
                { label: "Tuition, in-state", value: usd(r.tuitionIn) },
                { label: "Tuition, out-of-state", value: usd(r.tuitionOut) },
              ]
            : r.tuitionIn !== undefined
              ? [{ label: "Tuition and fees", value: usd(r.tuitionIn) }]
              : []),
          { label: "Get a Pell Grant", value: r.pell !== undefined ? pct(r.pell) : "None given", hint: "a sign of how many low-income students attend" },
          { label: "Take federal loans", value: r.loans !== undefined ? pct(r.loans) : "None given" },
          { label: "Median debt", value: r.debt !== undefined ? usd(r.debt) : "None given", hint: "at graduation" },
          { label: "Finish in 6 years", value: r.completion !== undefined ? pct(r.completion) : "None given" },
          { label: "Median earnings", value: r.earnings !== undefined ? usd(r.earnings) : "None given", hint: "10 years after starting" },
        ]}
      />
    </Detail>
  );
}
