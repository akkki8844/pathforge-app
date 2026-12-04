import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Calculator, Check, FileText, Globe, Minus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Stat, StatGrid } from "@/components/universities/UniCharts";
import { Panel, SectionHead, Source, Sub } from "@/components/universities/UniSections";
import { countryInText, formatRate, type University } from "@/lib/universityAtlas";
import { COMMON_APP_GRID_URL, CRICOS_URL, formatMoney, type AuFees, type CommonAppEntry, type UsDetails } from "@/lib/universityDetails";
import { daysUntil, feeLabel, nextDeadline, roundsOf } from "@/lib/universityApply";
import { nextOwnDeadline, type OwnApplyRoute } from "@/lib/universityOwnApply";
import { TUITION_CHECKED, type EntryBaseline } from "@/lib/universityRequirements";
import { FEES_CHECKED, type UniversityFees } from "@/lib/universityFees";
import { cn } from "@/lib/utils";

/**
 * Everything a student needs at the moment of applying, in one place: the
 * deadline for each round, the fees, what goes in the application, the
 * testing policy, recommendations and English tests (from Common App's
 * first-year requirements grid, for the colleges on it), then the baseline the
 * country's system sets, and the links to act on it.
 *
 * Only what a source states is shown. A blank in the grid stays blank here; it
 * is never read as "not required".
 */

const TEST_POLICY: Record<string, { label: string; about: string }> = {
  A: { label: "Tests required", about: "SAT or ACT scores are required of every applicant." },
  F: { label: "Test flexible", about: "Scores are required, but other tests may be sent in place of the SAT or ACT." },
  I: { label: "Test blind", about: "SAT and ACT scores are not considered, even if you send them." },
  N: { label: "Test optional", about: "Scores are never required; you may choose whether to send them." },
  S: { label: "Sometimes required", about: "Scores are required of some applicants or for some programmes." },
};

const ENGLISH: Record<string, string> = {
  C: "Cambridge English",
  D: "Duolingo English Test",
  I: "IELTS",
  P: "PTE Academic",
  T: "TOEFL",
};

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtDate = (iso: string) => dateFmt.format(new Date(`${iso}T00:00:00Z`));

function englishTests(code: string | undefined): string[] | null {
  if (!code || /see website/i.test(code)) return null;
  return code
    .split(/\s+or\s+/i)
    .map((c) => ENGLISH[c.trim()])
    .filter(Boolean);
}

function cycleEntry(cycle: string | undefined): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(cycle ?? "");
  return m ? `fall ${Number(m[1]) + 1}` : null;
}

/* ------------------------------------------------------------------ pieces */

interface DeadlineRow {
  key: string;
  name: string;
  about: string;
  /** ISO date, or null for rolling admission. */
  date: string | null;
}

function Deadlines({ rounds, nextKey }: { rounds: DeadlineRow[]; nextKey?: string }) {
  if (!rounds.length) return null;
  return (
    <Panel>
      <Sub>Deadlines</Sub>
      <ol className="divide-y divide-border">
        {rounds.map((r) => {
          const days = r.date ? daysUntil(r.date) : null;
          const isNext = nextKey === r.key;
          return (
            <li key={r.key} className="grid gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold text-foreground">{r.name}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{r.about}</p>
              </div>
              <div className="flex items-center gap-2.5 sm:justify-end">
                <span className="font-display text-[1.05rem] font-semibold tabular-nums text-foreground">
                  {r.date ? fmtDate(r.date) : "Rolling"}
                </span>
                {days !== null &&
                  (days < 0 ? (
                    <Badge variant="outline" className="font-medium text-muted-foreground">
                      Passed
                    </Badge>
                  ) : (
                    <Badge
                      variant={isNext ? "default" : "outline"}
                      className={cn("font-medium tabular-nums", !isNext && "text-foreground")}
                    >
                      {days === 0 ? "Today" : `${days} ${days === 1 ? "day" : "days"} left`}
                    </Badge>
                  ))}
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

function Need({ label, need, detail }: { label: string; need: boolean; detail?: ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
      <span
        className={cn(
          "mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full",
          need ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
        )}
        aria-hidden
      >
        {need ? <Check className="h-3 w-3" strokeWidth={3} /> : <Minus className="h-3 w-3" strokeWidth={3} />}
      </span>
      <span className="min-w-0 text-[14px] leading-snug">
        <span className="font-medium text-foreground">{label}</span>
        <span className="text-muted-foreground">{need ? " \u00b7 required" : " \u00b7 not required"}</span>
        {detail ? <span className="mt-0.5 block text-[13px] text-muted-foreground">{detail}</span> : null}
      </span>
    </li>
  );
}

function WhatToSend({ ca }: { ca: CommonAppEntry }) {
  const items: ReactNode[] = [];
  if (ca.essay !== undefined) items.push(<Need key="essay" label="Common App personal essay" need={ca.essay} detail={ca.essay ? "One essay from the Common App prompts, 650 words at most." : undefined} />);
  if (ca.writing) items.push(<Need key="writing" label="Writing supplement" need detail="The college's own essay questions, answered in its section of the Common App." />);
  if (ca.coursesGrades) items.push(<Need key="cg" label="Self-reported courses and grades" need detail="You enter your high school courses and grades yourself in the application." />);
  if (ca.te) items.push(<Need key="te" label={`${ca.te} teacher ${ca.te === 1 ? "evaluation" : "evaluations"}`} need />);
  if (ca.oe) items.push(<Need key="oe" label={`${ca.oe} other ${ca.oe === 1 ? "evaluation" : "evaluations"}`} need detail="From a coach, employer, mentor or someone else who knows you." />);
  if (ca.cr !== undefined) items.push(<Need key="cr" label="Counselor recommendation" need={ca.cr} />);
  if (ca.mr !== undefined) items.push(<Need key="mr" label="Mid-year report" need={ca.mr} detail={ca.mr ? "Your counselor sends your first-semester senior grades when they are in." : undefined} />);
  items.push(<Need key="sr" label="School report and final report" need detail="Every Common App college asks your counselor for these." />);
  return (
    <Panel>
      <Sub>What to send</Sub>
      <ul className="divide-y divide-border">{items}</ul>
      {ca.portfolio && (
        <p className="mt-4 border-t border-border pt-3 text-[13px] leading-relaxed text-muted-foreground">
          {ca.portfolio === "SR"
            ? "Takes portfolios (art, music, writing and other work) through SlideRoom, linked from the Common App."
            : "Takes portfolios (art, music, writing and other work) through its own system."}
        </p>
      )}
    </Panel>
  );
}

function Testing({ ca }: { ca: CommonAppEntry }) {
  const policy = ca.testPolicy ? TEST_POLICY[ca.testPolicy] : undefined;
  const english = englishTests(ca.english);
  const usedKnown = ca.testsUsed && !/see website/i.test(ca.testsUsed) && ca.testsUsed !== "None";
  if (!policy && !ca.english) return null;
  return (
    <Panel>
      <Sub>Testing</Sub>
      {policy && (
        <div>
          <p className="font-display text-[1.25rem] font-semibold tracking-[-0.01em] text-foreground">{policy.label}</p>
          <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">{policy.about}</p>
          {usedKnown && (
            <p className="mt-2 text-[13.5px] leading-relaxed text-foreground">
              <span className="font-medium">Accepted:</span> {ca.testsUsed}
            </p>
          )}
          {ca.testsUsed && /see website/i.test(ca.testsUsed) && (
            <p className="mt-2 text-[13.5px] text-muted-foreground">Which tests count is set out on the college's website.</p>
          )}
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
            For US citizens and permanent residents applying straight from school. Policies can differ for international, transfer and home-schooled applicants.
          </p>
        </div>
      )}
      {ca.english && (
        <div className={cn(policy && "mt-4 border-t border-border pt-4")}>
          <p className="text-[13.5px] font-semibold text-foreground">English proficiency</p>
          <p className="mt-1 text-[13px] leading-snug text-muted-foreground">For international applicants whose first language is not English.</p>
          {english && english.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {english.map((t) => (
                <li key={t}>
                  <Badge variant="secondary" className="font-medium">
                    {t}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : english ? (
            <p className="mt-2 text-[13.5px] text-foreground">No English test to report.</p>
          ) : (
            <p className="mt-2 text-[13.5px] text-foreground">Accepted tests and minimum scores are on the college's website.</p>
          )}
        </div>
      )}
    </Panel>
  );
}

/** The application of a university that is not on Common App's grid, from its own admissions pages. */
function OwnRoute({ route }: { route: OwnApplyRoute }) {
  const feeUs = feeLabel(route.feeUs);
  const feeIntl = feeLabel(route.feeIntl);
  const sameFee = feeUs && feeUs === feeIntl;
  return (
    <>
      <p className="mb-4 max-w-[70ch] text-[14.5px] leading-relaxed text-foreground/85">{route.how}</p>

      {(feeUs || feeIntl) && (
        <div className="mb-4">
          <StatGrid min="10rem">
            {sameFee ? (
              <Stat label="Application fee" value={feeUs} />
            ) : (
              <>
                {feeUs && <Stat label="Fee, US applicants" value={feeUs} />}
                {feeIntl && <Stat label="Fee, international" value={feeIntl} />}
              </>
            )}
          </StatGrid>
        </div>
      )}
      {route.feeNote && <p className="mb-4 max-w-[70ch] text-[13.5px] leading-relaxed text-muted-foreground">{route.feeNote}</p>}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Deadlines rounds={route.rounds} nextKey={nextOwnDeadline(route, daysUntil)?.key} />
        <Panel>
          <Sub>What to send</Sub>
          <ul className="divide-y divide-border">
            {route.send.map((n) => (
              <Need key={n.label} label={n.label} need detail={n.detail} />
            ))}
          </ul>
        </Panel>
        <div className="xl:col-span-2">
          <Panel>
            <Sub>Testing</Sub>
            <p className="font-display text-[1.25rem] font-semibold tracking-[-0.01em] text-foreground">{route.testing.label}</p>
            <p className="mt-1 text-[13.5px] leading-relaxed text-muted-foreground">{route.testing.about}</p>
            {route.english && (
              <div className="mt-4 border-t border-border pt-4">
                <p className="text-[13.5px] font-semibold text-foreground">English proficiency</p>
                <p className="mt-1 text-[13.5px] leading-relaxed text-foreground/85">{route.english}</p>
              </div>
            )}
          </Panel>
        </div>
        {!!(route.requirements?.length || route.notes?.length) && (
          <div className="xl:col-span-2">
            <Panel>
              {route.requirements?.length ? (
                <>
                  <Sub>Minimum requirements</Sub>
                  <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-foreground/85">
                    {route.requirements.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {route.notes?.length ? (
                <div className={cn(route.requirements?.length && "mt-4 border-t border-border pt-4")}>
                  <Sub>Good to know</Sub>
                  <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-foreground/85">
                    {route.notes.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Panel>
          </div>
        )}
      </div>

      <p className="mt-5 text-[12px] leading-relaxed text-muted-foreground">
        {"Source: "}
        {route.sources.map((src, i) => (
          <span key={src.href}>
            {i > 0 && "; "}
            <a href={src.href} target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-foreground hover:underline">
              {src.label}
            </a>
          </span>
        ))}
        {`, checked ${fmtDate(route.checked)}. Dates and fees can change during the cycle; confirm them with the university.`}
      </p>
    </>
  );
}

/* -------------------------------------------------------------------- page */

export function ApplyGuide({
  uni,
  site,
  ca,
  us,
  baseline,
  fedRate,
  route,
  auFees,
  fees,
}: {
  uni: University;
  site: string | null;
  ca?: CommonAppEntry;
  us?: UsDetails;
  baseline: EntryBaseline | null;
  fedRate?: number;
  /** The university's own application, for the ones not on Common App's grid. */
  route?: OwnApplyRoute | null;
  auFees?: AuFees;
  /** Tuition read from the university's own fees pages (ranked UK and Canadian universities). */
  fees?: UniversityFees | null;
}) {
  const own = ca ? null : route ?? null;
  const entry = cycleEntry(ca?.cycle);
  const feeUs = feeLabel(ca?.feeUs);
  const feeIntl = feeLabel(ca?.feeIntl);
  const waiver =
    ca?.feeWaiver === "Accepted"
      ? "Accepted"
      : ca?.feeWaiver === "U.S. only"
        ? "US applicants only"
        : ca?.feeWaiver === "Not Accepted"
          ? "Not accepted"
          : null;

  const rows: { label: string; value: ReactNode }[] = [];
  if (baseline) {
    // A university with its own application details above has already said how to apply and test.
    if (!own) rows.push({ label: "How to apply", value: baseline.apply });
    rows.push({ label: "Qualification", value: baseline.qualification });
    if (baseline.tests && !own) rows.push({ label: "Tests", value: baseline.tests });
    rows.push({ label: "Language", value: baseline.language });
    for (const m of baseline.more ?? []) rows.push({ label: "Also", value: m });
    if (auFees)
      rows.push({
        label: "Tuition here",
        value: (
          <>
            {`${auFees.successor ? `${uni.name} merged into ${auFees.successor} in 2026, which now registers its courses. ` : ""}International students pay about ${formatMoney(auFees.median, "AUD")} a year for a bachelor's degree at ${auFees.successor ?? uni.name}: the middle of its ${auFees.courses} bachelor's courses, half of which cost between ${formatMoney(auFees.low, "AUD")} and ${formatMoney(auFees.high, "AUD")} a year. Each course's own fee is on the university's course page.`}
            <span className="mt-1 block text-[12.5px] text-muted-foreground">
              {"Source: "}
              <a href={CRICOS_URL} target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-foreground hover:underline">
                CRICOS register of courses for overseas students (data.gov.au)
              </a>
              {", course tuition divided by course length."}
            </span>
          </>
        ),
      });
    if (fees && !auFees)
      rows.push({
        label: "Tuition here",
        value: (
          <>
            <span className="block">
              <span className="font-medium text-foreground">International students: </span>
              {fees.intl}
            </span>
            {fees.home && (
              <span className="mt-1 block">
                <span className="font-medium text-foreground">Home (UK) students: </span>
                {`${fees.home} a year.`}
              </span>
            )}
            <span className="mt-1 block text-[12.5px] text-muted-foreground">
              {"Source: "}
              <a href={fees.source.href} target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-foreground hover:underline">
                {fees.source.label}
              </a>
              {`, checked ${fmtDate(FEES_CHECKED)}. Fees change each year; confirm the figure for your course with the university.`}
            </span>
          </>
        ),
      });
    if (baseline.tuition)
      rows.push({
        label: "Tuition",
        value: (
          <>
            {baseline.tuition}
            {baseline.tuitionSource && (
              <span className="mt-1 block text-[12.5px] text-muted-foreground">
                {"Source: "}
                <a href={baseline.tuitionSource.href} target="_blank" rel="noreferrer" className="underline-offset-2 hover:text-foreground hover:underline">
                  {baseline.tuitionSource.label}
                </a>
                {`, checked ${fmtDate(TUITION_CHECKED)}.`}
              </span>
            )}
          </>
        ),
      });
  }
  if (fedRate !== undefined) rows.push({ label: "Acceptance rate", value: `${formatRate(fedRate)} of first-year applicants admitted for fall 2023, as reported to the US Department of Education.` });
  else if (uni.admitRate !== undefined) rows.push({ label: "Admission rate", value: `${formatRate(uni.admitRate)} of applicants admitted, the most recent figure on Wikidata.` });

  const requirementsHref = `/requirements?college=${encodeURIComponent(uni.name)}`;
  const npc = us?.netPriceCalculator ? us.netPriceCalculator : null;

  return (
    <section aria-labelledby="apply" className="scroll-mt-32">
      <SectionHead id="apply" note={ca ? `${entry ? `For ${entry} entry, ` : ""}${ca.cycle ?? ""} Common App cycle` : own ? `For ${cycleEntry(own.cycle) ?? ""} entry, ${own.cycle} cycle` : baseline ? `The baseline in ${countryInText(uni.country)}` : undefined}>
        How to apply
      </SectionHead>

      {ca && (
        <>
          <p className="mb-4 max-w-[70ch] text-[14.5px] leading-relaxed text-foreground/85">
            {uni.name} takes the Common App{ca.name !== uni.name ? <> (listed as {ca.name})</> : null}. Here is what it asks of first-year applicants this cycle.
          </p>

          {(feeUs || feeIntl || waiver) && (
            <div className="mb-4">
              <StatGrid min="10rem">
                {feeUs && <Stat label="Fee, US applicants" value={feeUs} />}
                {feeIntl && <Stat label="Fee, international" value={feeIntl} />}
                {waiver && <Stat label="Common App fee waiver" value={waiver} />}
              </StatGrid>
            </div>
          )}

          <div className="grid items-start gap-4 xl:grid-cols-2">
            <Deadlines rounds={roundsOf(ca)} nextKey={nextDeadline(ca)?.key} />
            <WhatToSend ca={ca} />
            <div className="xl:col-span-2">
              <Testing ca={ca} />
            </div>
          </div>

          <Source href={COMMON_APP_GRID_URL}>
            {`Common App first-year requirements grid, ${ca.cycle ?? ""}${ca.updated ? `, updated ${fmtDate(ca.updated)}` : ""}. Dates and fees can change during the cycle; confirm them with the college.`}
          </Source>
        </>
      )}

      {own && <OwnRoute route={own} />}

      {rows.length > 0 && (
        <div className={cn((ca || own) && "mt-8")}>
          <Sub>{`Applying in ${countryInText(uni.country)}`}</Sub>
          <dl className="divide-y divide-border border-y border-border">
            {rows.map((r, i) => (
              <div key={i} className="grid gap-1 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6">
                <dt className="text-[13px] font-semibold text-foreground">{r.label}</dt>
                <dd className="max-w-[70ch] text-[14.5px] leading-relaxed text-foreground/85">{r.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 max-w-[70ch] text-[13.5px] leading-relaxed text-muted-foreground">
            {baseline
              ? `These are the minimums of the system in ${countryInText(uni.country)}. ${uni.name} sets its own grades, subjects and deadlines for each programme on top of them.`
              : `${uni.name} sets its own entry requirements for each programme.`}
          </p>
        </div>
      )}

      <div className="mt-6 flex flex-wrap gap-2.5">
        {site && (
          <a href={site} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-[14px] font-medium text-foreground transition-colors hover:bg-muted">
            <Globe className="h-4 w-4 text-primary" aria-hidden />
            {uni.domain}
            <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          </a>
        )}
        {npc && (
          <a href={npc} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-[14px] font-medium text-foreground transition-colors hover:bg-muted">
            <Calculator className="h-4 w-4 text-primary" aria-hidden />
            Net price calculator
            <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          </a>
        )}
        <Link to={requirementsHref} className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-[14px] font-medium text-foreground transition-colors hover:bg-muted">
          <FileText className="h-4 w-4 text-primary" aria-hidden />
          Full requirements report
        </Link>
      </div>
    </section>
  );
}
