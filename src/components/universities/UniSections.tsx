import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpRight, Search } from "lucide-react";
import { BarList, Meter, RangeBar, RankChart, StackBar, Stat, StatGrid } from "@/components/universities/UniCharts";
import { formatCount, formatRate, type University } from "@/lib/universityAtlas";
import {
  ADMISSION_FACTORS,
  CALENDARS,
  CARNEGIE,
  CIP_FAMILIES,
  INCOME_BRACKETS,
  LOCALES,
  OPPORTUNITIES,
  RACE_LABELS,
  RANKINGS,
  RELIGIONS,
  formatMoney,
  formatRank,
  formatShare,
  testPolicy,
  type RaceKey,
  type RankingKey,
  type UniversityDetails,
  type UsDetails,
} from "@/lib/universityDetails";
import type { Person } from "@/lib/universityExtras";
import { safeExternalUrl } from "@/lib/safeUrl";
import { cn } from "@/lib/utils";

/**
 * The deep sections of a university's page. Each takes only the data it
 * shows and renders nothing when that data is missing, so the page is as
 * long as what is actually known about the school.
 *
 * US figures name their source and year under the section: students compare
 * schools on them, and a number without its year is half an answer.
 */

const SCORECARD = "U.S. Department of Education, College Scorecard (June 2026 release)";
const SCORECARD_URL = "https://collegescorecard.ed.gov/";
const IPEDS_ADM = "IPEDS Admissions survey, fall 2023 entering class";
const IPEDS_URL = "https://nces.ed.gov/ipeds/";

export function SectionHead({ id, children, note }: { id: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-3">
      <h2 id={id} className="font-display text-[1.5rem] font-semibold tracking-[-0.02em] text-foreground">
        {children}
      </h2>
      {note && <p className="text-[12.5px] text-muted-foreground">{note}</p>}
    </div>
  );
}

export function Sub({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{children}</h3>
      {aside}
    </div>
  );
}

export function Source({ children, href }: { children: ReactNode; href: string }) {
  return (
    <p className="mt-5 text-[12px] text-muted-foreground">
      Source:{" "}
      <a href={href} target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-foreground hover:underline">
        {children}
      </a>
    </p>
  );
}

/** A panel inside a section: a ruled card that holds one chart or list. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5", className)}>{children}</div>;
}

/* ----------------------------------------------------------------- rankings */

const RANK_ORDER: RankingKey[] = ["qs", "the", "arwu", "bcur"];

export function Rankings({ ranks }: { ranks: NonNullable<UniversityDetails["ranks"]> }) {
  const kinds = RANK_ORDER.filter((k) => ranks[k]?.length);
  // The chart only plots exact places; a band's first place drawn as a point would read as a rank it never had.
  const series = kinds
    .map((k) => ({ key: k, name: RANKINGS[k].short, points: ranks[k]!.filter(([, r]) => r <= RANKINGS[k].exactTo) }))
    .filter((s) => s.points.length >= 2);
  return (
    <section aria-labelledby="rankings" className="scroll-mt-32">
      <SectionHead id="rankings" note="Whole-university ranks, as recorded on Wikidata">
        Rankings
      </SectionHead>
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12.5rem),1fr))]">
        {kinds.map((k) => {
          const list = ranks[k]!;
          const [year, rank] = list[list.length - 1];
          const prev = list.length > 1 ? list[list.length - 2] : null;
          // A move is only meaningful between two exact places in consecutive editions.
          const exact = (r: number) => r <= RANKINGS[k].exactTo;
          const delta = prev && prev[0] === year - 1 && exact(rank) && exact(prev[1]) ? prev[1] - rank : 0;
          return (
            <a key={k} href={RANKINGS[k].site} target="_blank" rel="noreferrer" className="group rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40">
              <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{RANKINGS[k].short}</p>
              <p className="mt-1.5 flex items-baseline gap-2">
                <span className="font-display text-[2rem] font-semibold leading-none tabular-nums tracking-[-0.03em] text-foreground">{formatRank(k, rank)}</span>
                {delta !== 0 && (
                  <span className={cn("inline-flex items-center text-[12.5px] font-semibold tabular-nums", delta > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                    {delta > 0 ? <ArrowUp className="h-3.5 w-3.5" aria-hidden /> : <ArrowDown className="h-3.5 w-3.5" aria-hidden />}
                    {Math.abs(delta)}
                    <span className="sr-only">{delta > 0 ? "places up" : "places down"} on {year - 1}</span>
                  </span>
                )}
              </p>
              <p className="mt-1.5 text-[12.5px] text-muted-foreground">
                {year} edition{list.length > 1 ? ` \u00b7 ranked in ${list.length} editions` : ""}
              </p>
            </a>
          );
        })}
      </div>
      {series.length > 0 && (
        <Panel className="mt-4">
          <Sub>Rank over time</Sub>
          <RankChart series={series} />
          <p className="mt-2 text-[12px] text-muted-foreground">Higher on the chart is a better rank. Places reported only as a band are left off the chart.</p>
        </Panel>
      )}
    </section>
  );
}

/* --------------------------------------------------------------- admissions */

export function Admissions({ us }: { us: UsDetails }) {
  const a = us.admissions;
  if (!a) return null;
  const rate = a.applicants && a.admitted !== undefined ? a.admitted / a.applicants : undefined;
  const yieldRate = a.admitted && a.enrolled !== undefined ? a.enrolled / a.admitted : undefined;
  const policy = testPolicy(a.factors?.[6]);
  const menRate = a.applicantsMen && a.admittedMen !== undefined ? a.admittedMen / a.applicantsMen : undefined;
  const womenRate = a.applicantsWomen && a.admittedWomen !== undefined ? a.admittedWomen / a.applicantsWomen : undefined;
  const groups: { title: string; use: number; items: string[] }[] = [
    { title: "Required", use: 1, items: [] },
    { title: "Considered if submitted", use: 5, items: [] },
    { title: "Not considered", use: 3, items: [] },
  ];
  a.factors?.forEach((use, i) => groups.find((g) => g.use === use)?.items.push(ADMISSION_FACTORS[i]));
  const scores = [a.satReading && { label: "SAT reading and writing", range: a.satReading, scale: [200, 800] as [number, number] }, a.satMath && { label: "SAT math", range: a.satMath, scale: [200, 800] as [number, number] }, a.act && { label: "ACT composite", range: a.act, scale: [1, 36] as [number, number] }].filter(Boolean) as {
    label: string;
    range: [number, number | null, number];
    scale: [number, number];
  }[];

  return (
    <section aria-labelledby="admissions" className="scroll-mt-32">
      <SectionHead id="admissions" note="First-year applicants, fall 2023">
        Admissions
      </SectionHead>
      <StatGrid>
        {a.applicants !== undefined && <Stat label="Applicants" value={formatCount(a.applicants)} />}
        {a.admitted !== undefined && <Stat label="Admitted" value={formatCount(a.admitted)} />}
        {rate !== undefined && <Stat label="Acceptance rate" value={formatRate(rate)} />}
        {a.enrolled !== undefined && <Stat label="Enrolled" value={formatCount(a.enrolled)} />}
        {yieldRate !== undefined && <Stat label="Yield" value={formatRate(yieldRate)} sub="of admitted students enrolled" />}
        {policy && <Stat label="Testing" value={policy} sub="for fall 2023 entry; policies change" />}
      </StatGrid>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {a.applicants !== undefined && a.admitted !== undefined && (
          <Panel>
            <Sub>From application to enrolment</Sub>
            <BarList
              max={a.applicants}
              format={formatCount}
              items={[
                { label: "Applied", value: a.applicants },
                { label: "Admitted", value: a.admitted, note: rate !== undefined ? formatRate(rate) : undefined },
                ...(a.enrolled !== undefined ? [{ label: "Enrolled", value: a.enrolled, note: yieldRate !== undefined ? `${formatRate(yieldRate)} of admits` : undefined }] : []),
              ]}
            />
            {(menRate !== undefined || womenRate !== undefined) && (
              <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4">
                {menRate !== undefined && <Stat label="Men admitted" value={formatRate(menRate)} sub={`of ${formatCount(a.applicantsMen!)} applicants`} />}
                {womenRate !== undefined && <Stat label="Women admitted" value={formatRate(womenRate)} sub={`of ${formatCount(a.applicantsWomen!)} applicants`} />}
              </dl>
            )}
          </Panel>
        )}
        {scores.length > 0 && (
          <Panel>
            <Sub>Test scores of enrolled students</Sub>
            <div className="space-y-5">
              {scores.map((s) => (
                <RangeBar key={s.label} label={s.label} range={s.range} scale={s.scale} />
              ))}
            </div>
            <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
              The bar spans the middle half of enrolled students: a quarter scored below it, a quarter above.
              {a.satShare !== undefined || a.actShare !== undefined
                ? ` ${[a.satShare !== undefined ? `${formatShare(a.satShare)} sent SAT scores` : "", a.actShare !== undefined ? `${formatShare(a.actShare)} sent ACT scores` : ""].filter(Boolean).join(", ")}.`
                : ""}
            </p>
          </Panel>
        )}
      </div>

      {groups.some((g) => g.items.length) && (
        <Panel className="mt-4">
          <Sub>What the admissions office looks at</Sub>
          <div className="grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))]">
            {groups.filter((g) => g.items.length).map((g) => (
              <div key={g.title} className="min-w-0">
                <p className="flex items-center gap-2 text-[13.5px] font-semibold text-foreground">
                  <span className={cn("h-2 w-2 rounded-full", g.use === 1 ? "bg-primary" : g.use === 5 ? "bg-primary/45" : "bg-muted-foreground/30")} aria-hidden />
                  {g.title}
                </p>
                <ul className="mt-2 space-y-1.5 text-[13.5px] text-foreground/85">
                  {g.items.map((it) => (
                    <li key={it}>{it}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Panel>
      )}
      <Source href={IPEDS_URL}>{IPEDS_ADM}</Source>
    </section>
  );
}

/* ------------------------------------------------------------------- costs */

export function Costs({ us, uni }: { us: UsDetails; uni: University }) {
  const c = us.cost;
  if (!c) return null;
  const differs = c.tuitionInState !== undefined && c.tuitionOutOfState !== undefined && c.tuitionInState !== c.tuitionOutOfState;
  const parts = [
    c.tuitionInState !== undefined && { label: differs ? "Tuition and fees (in-state)" : "Tuition and fees", value: c.tuitionInState },
    c.roomBoard !== undefined && { label: "Housing and food", value: c.roomBoard },
    c.books !== undefined && { label: "Books and supplies", value: c.books },
    c.other !== undefined && { label: "Other expenses", value: c.other },
  ].filter(Boolean) as { label: string; value: number }[];
  const brackets = (c.netByIncome ?? []).map((v, i) => (v === null ? null : { label: INCOME_BRACKETS[i], value: v })).filter(Boolean) as { label: string; value: number }[];
  const calc = us.netPriceCalculator ? safeExternalUrl(us.netPriceCalculator) : null;
  if (!parts.length && c.netPrice === undefined && !brackets.length) return null;

  return (
    <section aria-labelledby="cost" className="scroll-mt-32">
      <SectionHead id="cost" note="Per year, for first-time, full-time undergraduates">
        Cost and financial aid
      </SectionHead>
      <StatGrid>
        {c.total !== undefined && <Stat label="Cost of attendance" value={formatMoney(c.total)} sub="before any aid" />}
        {c.netPrice !== undefined && <Stat label="Average net price" value={formatMoney(c.netPrice)} sub="after grants and scholarships" />}
        {c.tuitionInState !== undefined && <Stat label={differs ? "In-state tuition" : "Tuition and fees"} value={formatMoney(c.tuitionInState)} />}
        {differs && <Stat label="Out-of-state tuition" value={formatMoney(c.tuitionOutOfState!)} />}
        {c.medianDebt !== undefined && <Stat label="Median debt" value={formatMoney(c.medianDebt)} sub="federal loans, at graduation" />}
      </StatGrid>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {parts.length > 0 && (
          <Panel>
            <Sub>What a year costs</Sub>
            <StackBar parts={parts} format={(v) => formatMoney(v)} />
            {c.total !== undefined && (
              <p className="mt-4 flex items-baseline justify-between border-t border-border pt-3 text-[14px]">
                <span className="font-semibold text-foreground">Total cost of attendance</span>
                <span className="font-semibold tabular-nums text-foreground">{formatMoney(c.total)}</span>
              </p>
            )}
            {c.roomBoardOnCampus && <p className="mt-1 text-[12px] text-muted-foreground">Housing and food at the on-campus rate.</p>}
            {(c.pell !== undefined || c.federalLoan !== undefined) && (
              <div className="mt-5 space-y-4 border-t border-border pt-4">
                {c.pell !== undefined && <Meter label="Undergraduates with a Pell Grant" value={c.pell} detail="Federal grants for students from lower-income families" />}
                {c.federalLoan !== undefined && <Meter label="Undergraduates with a federal loan" value={c.federalLoan} />}
              </div>
            )}
          </Panel>
        )}
        {brackets.length > 0 && (
          <Panel>
            <Sub>Average net price by family income</Sub>
            <BarList items={brackets} format={(v) => formatMoney(v)} />
            <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
              What students who received federal aid paid on average, after grants and scholarships, grouped by their family&apos;s yearly income.
            </p>
          </Panel>
        )}
      </div>

      {calc && (
        <Panel className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-[60ch] text-[13.5px] leading-relaxed text-foreground/85">
              US colleges that take federal aid must offer a net price calculator: enter a family&apos;s finances and it estimates what that student would pay after aid.
            </p>
            <a
              href={calc}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-4 text-[13.5px] font-semibold text-foreground transition-colors hover:border-primary/50 hover:text-primary"
            >
              {uni.name.length > 28 ? "Net price calculator" : `${uni.name} net price calculator`}
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </a>
          </div>
        </Panel>
      )}
      <Source href={SCORECARD_URL}>{SCORECARD}</Source>
    </section>
  );
}

/* --------------------------------------------------------------- academics */

type MajorSort = "grads" | "earnings" | "name";

export function Academics({ us, units }: { us?: UsDetails; units?: string[] }) {
  const ac = us?.academics;
  const programmes = useMemo(() => ac?.programmes ?? [], [ac]);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<MajorSort>("grads");
  const [all, setAll] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? programmes.filter((p) => p[0].toLowerCase().includes(q) || (CIP_FAMILIES[p[4]] ?? "").toLowerCase().includes(q)) : programmes;
    const sorted = [...list].sort((a, b) =>
      sort === "name" ? a[0].localeCompare(b[0]) : sort === "earnings" ? (b[2] ?? -1) - (a[2] ?? -1) || b[1] - a[1] : b[1] - a[1],
    );
    return sorted;
  }, [programmes, query, sort]);
  const LIMIT = 12;
  const visible = all || query ? shown : shown.slice(0, LIMIT);
  const hasEarnings = programmes.some((p) => p[2] !== null);
  const hasDebt = programmes.some((p) => p[3] !== null);
  const fields = (ac?.fields ?? []).filter(([code]) => CIP_FAMILIES[code]).slice(0, 8);
  const stats = [
    ac?.studentFaculty !== undefined && <Stat key="sfr" label="Students per teacher" value={`${ac.studentFaculty} to 1`} />,
    ac?.fullTimeFaculty !== undefined && <Stat key="ft" label="Full-time faculty" value={formatShare(ac.fullTimeFaculty)} />,
    us?.calendar !== undefined && CALENDARS[us.calendar] && <Stat key="cal" label="Academic calendar" value={CALENDARS[us.calendar]} />,
    programmes.length > 0 && <Stat key="maj" label="Bachelor's majors" value={formatCount(programmes.length)} sub="with graduates last year" />,
  ].filter(Boolean);
  const carnegie = us?.carnegie !== undefined ? CARNEGIE[us.carnegie] : undefined;

  if (!stats.length && !fields.length && !programmes.length && !units?.length) return null;
  return (
    <section aria-labelledby="academics" className="scroll-mt-32">
      <SectionHead id="academics" note={carnegie ? `Carnegie classification: ${carnegie}` : undefined}>
        Academics
      </SectionHead>
      {stats.length > 0 && <StatGrid>{stats}</StatGrid>}

      {fields.length > 0 && (
        <Panel className="mt-4">
          <Sub>Most popular fields</Sub>
          <div className="grid gap-x-10 xl:grid-cols-2">
            <BarList items={fields.slice(0, Math.ceil(fields.length / 2)).map(([code, v]) => ({ label: CIP_FAMILIES[code], value: v }))} format={formatShare} max={fields[0][1]} />
            <div className="mt-2.5 xl:mt-0">
              <BarList items={fields.slice(Math.ceil(fields.length / 2)).map(([code, v]) => ({ label: CIP_FAMILIES[code], value: v }))} format={formatShare} max={fields[0][1]} />
            </div>
          </div>
          <p className="mt-4 text-[12.5px] text-muted-foreground">Share of bachelor&apos;s degrees awarded in each field.</p>
        </Panel>
      )}

      {programmes.length > 0 && (
        <Panel className="mt-4 p-0 sm:p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4 sm:px-5">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Every bachelor&apos;s major</h3>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative">
                <span className="sr-only">Search majors</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search majors"
                  className="h-9 w-[13rem] rounded-lg border border-border bg-background pl-8 pr-3 text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary/40"
                />
              </label>
              <div className="inline-flex h-9 rounded-lg border border-border bg-background p-0.5 text-[12.5px]" role="group" aria-label="Sort majors">
                {(["grads", ...(hasEarnings ? ["earnings"] : []), "name"] as MajorSort[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSort(k)}
                    aria-pressed={sort === k}
                    className={cn("rounded-md px-2.5 font-medium transition-colors", sort === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
                  >
                    {k === "grads" ? "Most graduates" : k === "earnings" ? "Highest earnings" : "A to Z"}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-[13.5px]">
              <thead>
                <tr className="border-b border-border text-left text-[11.5px] uppercase tracking-[0.08em] text-muted-foreground">
                  <th scope="col" className="px-4 py-2.5 font-semibold sm:px-5">Major</th>
                  <th scope="col" className="px-3 py-2.5 text-right font-semibold">Graduates</th>
                  {hasEarnings && <th scope="col" className="px-3 py-2.5 text-right font-semibold">Earnings, 4 yrs on</th>}
                  {hasDebt && <th scope="col" className="px-4 py-2.5 text-right font-semibold sm:px-5">Median debt</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visible.map((p) => (
                  <tr key={p[0]} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5 sm:px-5">
                      <span className="text-foreground">{p[0]}</span>
                      {CIP_FAMILIES[p[4]] && <span className="block text-[12px] text-muted-foreground">{CIP_FAMILIES[p[4]]}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-foreground">{formatCount(p[1])}</td>
                    {hasEarnings && <td className="px-3 py-2.5 text-right tabular-nums text-foreground">{p[2] !== null ? formatMoney(p[2]) : <span className="text-muted-foreground">Not published</span>}</td>}
                    {hasDebt && <td className="px-4 py-2.5 text-right tabular-nums text-foreground sm:px-5">{p[3] !== null ? formatMoney(p[3]) : <span className="text-muted-foreground">Not published</span>}</td>}
                  </tr>
                ))}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-5 py-8 text-center text-muted-foreground">
                      No major matches &ldquo;{query}&rdquo;.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-[12.5px] text-muted-foreground sm:px-5">
            <span>
              Graduates in 2022-23. Earnings are the median for graduates working four years after finishing; the government does not publish them for small programmes.
            </span>
            {!query && shown.length > LIMIT && (
              <button type="button" onClick={() => setAll((v) => !v)} className="shrink-0 font-semibold text-primary hover:underline">
                {all ? "Show fewer" : `Show all ${shown.length}`}
              </button>
            )}
          </div>
        </Panel>
      )}

      {units && units.length > 0 && (
        <div className="mt-6">
          <Sub>Faculties, schools and colleges</Sub>
          <ul className="grid gap-x-6 gap-y-2 text-[14px] text-foreground/90 [grid-template-columns:repeat(auto-fill,minmax(min(100%,17rem),1fr))]">
            {units.map((u) => (
              <li key={u} className="border-b border-border pb-2">
                {u}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-muted-foreground">As recorded on Wikidata, which may not list every one.</p>
        </div>
      )}
      {us && (ac || us.calendar !== undefined) && <Source href={SCORECARD_URL}>{SCORECARD}; IPEDS Institutional Characteristics 2024-25</Source>}
    </section>
  );
}

/* ---------------------------------------------------------------- students */

const RACE_ORDER: RaceKey[] = ["white", "hispanic", "asian", "black", "multiracial", "international", "nativeAmerican", "pacificIslander", "unknown"];

export function Students({ us }: { us: UsDetails }) {
  const s = us.students;
  if (!s) return null;
  const race = RACE_ORDER.map((k) => ({ label: RACE_LABELS[k], value: s.race?.[k] ?? 0 })).filter((p) => p.value > 0);
  return (
    <section aria-labelledby="students" className="scroll-mt-32">
      <SectionHead id="students" note="Degree-seeking undergraduates">
        Students
      </SectionHead>
      <StatGrid>
        {s.undergraduates !== undefined && <Stat label="Undergraduates" value={formatCount(s.undergraduates)} />}
        {s.graduates !== undefined && <Stat label="Graduate students" value={formatCount(s.graduates)} />}
        {s.race?.international !== undefined && <Stat label="International" value={formatShare(s.race.international)} sub="of undergraduates" />}
        {s.firstGeneration !== undefined && <Stat label="First generation" value={formatShare(s.firstGeneration)} sub="first in family at college" />}
        {s.partTime !== undefined && <Stat label="Part-time" value={formatShare(s.partTime)} />}
        {s.ageAtEntry !== undefined && <Stat label="Average age at entry" value={String(s.ageAtEntry)} />}
      </StatGrid>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        {s.men !== undefined && s.women !== undefined && (
          <Panel>
            <Sub>Men and women</Sub>
            <StackBar
              parts={[
                { label: "Women", value: s.women },
                { label: "Men", value: s.men },
              ]}
              format={formatShare}
            />
          </Panel>
        )}
        {race.length > 0 && (
          <Panel>
            <Sub>Race and ethnicity</Sub>
            <StackBar parts={race} format={formatShare} />
          </Panel>
        )}
      </div>
      <Source href={SCORECARD_URL}>{SCORECARD}</Source>
    </section>
  );
}

/* ---------------------------------------------------------------- outcomes */

export function Outcomes({ us }: { us: UsDetails }) {
  const o = us.outcomes;
  if (!o || (o.graduation === undefined && o.retention === undefined && o.earnings10 === undefined)) return null;
  return (
    <section aria-labelledby="outcomes" className="scroll-mt-32">
      <SectionHead id="outcomes" note="First-time, full-time students">
        Graduation and earnings
      </SectionHead>
      <div className="grid gap-4 xl:grid-cols-2">
        {(o.graduation !== undefined || o.retention !== undefined || o.aboveHighSchool !== undefined) && (
          <Panel>
            <div className="space-y-5">
              {o.retention !== undefined && <Meter label="Return for a second year" value={o.retention} />}
              {o.graduation !== undefined && <Meter label="Graduate within six years" value={o.graduation} />}
              {o.aboveHighSchool !== undefined && <Meter label="Earn more than a high school graduate" value={o.aboveHighSchool} detail="Six years after starting" />}
            </div>
          </Panel>
        )}
        {(o.earnings10 !== undefined || o.earnings6 !== undefined) && (
          <Panel>
            <dl className="grid gap-5 sm:grid-cols-2">
              {o.earnings10 !== undefined && <Stat label="Median earnings" value={formatMoney(o.earnings10)} sub="10 years after starting" />}
              {o.earnings6 !== undefined && <Stat label="Median earnings" value={formatMoney(o.earnings6)} sub="6 years after starting" />}
            </dl>
            <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
              For students who received federal aid and are working, whether or not they graduated. Earnings by major are in the table under Academics.
            </p>
          </Panel>
        )}
      </div>
      <Source href={SCORECARD_URL}>{SCORECARD}</Source>
    </section>
  );
}

/* --------------------------------------------------------------- campus life */

export function CampusLife({ us }: { us: UsDetails }) {
  const rows: { label: string; value: ReactNode }[] = [];
  if (us.locale !== undefined && LOCALES[us.locale]) rows.push({ label: "Setting", value: LOCALES[us.locale] });
  const kinds = [us.hbcu && "Historically Black college or university", us.womenOnly && "Women's college", us.menOnly && "Men's college"].filter(Boolean) as string[];
  if (kinds.length) rows.push({ label: "Type", value: kinds.join(", ") });
  if (us.religion !== undefined && RELIGIONS[us.religion]) rows.push({ label: "Religious affiliation", value: RELIGIONS[us.religion] });
  const ath = us.athletics;
  if (ath) {
    const assoc = [ath.ncaa && "NCAA", ath.naia && "NAIA"].filter(Boolean).join(" and ");
    const confs = new Map<string, string[]>();
    for (const [sport, conf] of [
      ["Football", ath.football],
      ["Basketball", ath.basketball],
      ["Baseball", ath.baseball],
      ["Track and cross country", ath.track],
    ] as const) {
      if (conf) confs.set(conf, [...(confs.get(conf) ?? []), sport]);
    }
    if (assoc || confs.size) {
      rows.push({
        label: "Athletics",
        value: (
          <>
            {assoc && <span>Member of the {assoc}</span>}
            {[...confs].map(([conf, sports]) => (
              <span key={conf} className="block">
                {conf}
                <span className="text-muted-foreground"> &middot; {sports.join(", ").toLowerCase().replace(/^./, (c) => c.toUpperCase())}</span>
              </span>
            ))}
          </>
        ),
      });
    }
  }
  const offered = Object.entries(us.opportunities ?? {})
    .filter(([, v]) => v)
    .map(([k]) => OPPORTUNITIES[k as keyof typeof OPPORTUNITIES]);
  if (!rows.length && !offered.length) return null;
  return (
    <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {rows.length > 0 && (
        <dl className="divide-y divide-border border-y border-border">
          {rows.map((r) => (
            <div key={r.label} className="grid gap-1 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-6">
              <dt className="text-[13px] font-semibold text-foreground">{r.label}</dt>
              <dd className="text-[14px] leading-relaxed text-foreground/85">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {offered.length > 0 && (
        <div>
          <Sub>On offer</Sub>
          <ul className="flex flex-wrap gap-1.5">
            {offered.map((o) => (
              <li key={o} className="rounded-md border border-border bg-card px-2.5 py-1 text-[13px] text-foreground">
                {o}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------- alumni */

export function Alumni({ people, loading }: { people: Person[] | null; loading: boolean }) {
  // A portrait that fails to load falls back to the initials, not an empty tile.
  const [broken, setBroken] = useState<ReadonlySet<string>>(() => new Set());
  if (!loading && !people) return null;
  return (
    <section aria-labelledby="alumni" className="scroll-mt-32">
      <SectionHead id="alumni" note="Best known first, from sourced Wikidata records">
        Notable alumni
      </SectionHead>
      {/* Column counts that divide twelve, so the grid never ends on a part-empty row. */}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
        {loading
          ? Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="aspect-[4/5] animate-pulse rounded-lg bg-muted" aria-hidden />
            ))
          : people!.map((p) => (
              <li key={p.qid} className="min-w-0">
                <a href={p.page} target="_blank" rel="noreferrer" className="group block outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <span className="relative isolate block aspect-[4/5] overflow-hidden rounded-lg bg-[#14203d]">
                    {p.thumb && !broken.has(p.qid) ? (
                      <img
                        src={p.thumb}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => setBroken((s) => new Set(s).add(p.qid))}
                        className="absolute inset-0 -z-10 h-full w-full object-cover object-top transition-transform duration-700 ease-entrance group-hover:scale-[1.04]"
                      />
                    ) : (
                      <span className="absolute inset-0 -z-10 flex items-center justify-center font-display text-[2.4rem] font-semibold text-white/25" aria-hidden>
                        {p.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((w) => w[0])
                          .join("")}
                      </span>
                    )}
                    <span className="absolute inset-0 -z-10 bg-[rgba(5,11,26,0.28)]" aria-hidden />
                    <span className="absolute inset-x-0 bottom-0 p-2.5 font-display text-[14.5px] font-semibold leading-tight text-white [text-shadow:0_1px_3px_rgba(3,9,23,0.75),0_2px_12px_rgba(3,9,23,0.5)]">
                      {p.name}
                    </span>
                  </span>
                  {p.about && <span className="mt-1.5 line-clamp-2 block text-[12.5px] leading-snug text-muted-foreground">{p.about}</span>}
                </a>
              </li>
            ))}
      </ul>
    </section>
  );
}
