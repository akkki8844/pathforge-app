import { useCallback, useEffect, useMemo, useState } from "react";
import { Globe2, MapPin } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { majors } from "@/lib/majors";
import { DISCOVERY_SURFACES } from "@/lib/discovery/surfaces";
import { activityPhoto } from "@/lib/discovery/photos";
import { activityMatches, loadActivities, type ActivityRow, type ActivitySurface } from "@/lib/discovery/catalogue";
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
  Segments,
  Shelf,
  SourceNote,
  Steps,
  SwitchRow,
  Toolbar,
} from "../kit";

/**
 * Competitions, research, summer programs and internships.
 *
 * Four pages over one catalogue, so they share a card. What the card leads
 * with is what a student filters these by in real life: the subject, how hard
 * it is, whether it costs anything and whether they are old enough.
 */

const COPY: Record<ActivitySurface, { one: string; many: string; search: string; lede?: string }> = {
  competitions: { one: "competition", many: "competitions", search: "Search competitions" },
  research: { one: "research program", many: "research programs", search: "Search research programs" },
  summer: { one: "summer program", many: "summer programs", search: "Search summer programs" },
  internships: { one: "internship", many: "internships", search: "Search internships" },
};

const LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;
const COSTS = ["Free", "Scholarships Available", "Paid"];
const GRADES = ["Grade 8 and below", "Grade 9", "Grade 10", "Grade 11", "Grade 12"];

const gradeLabels = (grades: number[]) => {
  const out = new Set<string>();
  for (const g of grades) out.add(g <= 8 ? GRADES[0] : `Grade ${Math.min(g, 12)}`);
  return [...out];
};

const gradeRange = (grades: number[]) => {
  if (grades.length === 0) return "Any grade";
  const lo = Math.min(...grades);
  const hi = Math.max(...grades);
  return lo === hi ? `Grade ${lo}` : `Grades ${lo} to ${hi}`;
};

const costLabel = (cost: string) => (cost === "Scholarships Available" ? "Aid available" : cost);

const FACETS: FacetDef<ActivityRow>[] = [
  { key: "subject", label: "Subject", values: (r) => [r.a.category], collapse: 8, searchable: true },
  { key: "field", label: "Fits the field", values: (r) => r.a.relevantMajors, collapse: 6, searchable: true },
  { key: "level", label: "Level", values: (r) => [r.a.difficulty], order: [...LEVELS] },
  { key: "cost", label: "Cost", values: (r) => [r.a.cost], order: COSTS },
  { key: "grade", label: "Open to", values: (r) => gradeLabels(r.grades), order: GRADES },
  { key: "where", label: "Where", values: (r) => [r.where], collapse: 6 },
];

const byName = (a: ActivityRow, b: ActivityRow) => a.a.name.localeCompare(b.a.name);
const impact = (r: ActivityRow) => r.a.priorityFactors.collegeImpact * 10 + r.a.priorityFactors.uniqueness;

const SORTS: SortDef<ActivityRow>[] = [
  { key: "impact", label: "Most weight first", compare: (a, b) => impact(b) - impact(a) || byName(a, b) },
  { key: "name", label: "Name, A to Z", compare: byName },
  {
    key: "easy",
    label: "Easiest first",
    compare: (a, b) => LEVELS.indexOf(a.a.difficulty) - LEVELS.indexOf(b.a.difficulty) || impact(b) - impact(a),
  },
  {
    key: "hard",
    label: "Hardest first",
    compare: (a, b) => LEVELS.indexOf(b.a.difficulty) - LEVELS.indexOf(a.a.difficulty) || impact(b) - impact(a),
  },
];

const text = (r: ActivityRow) => `${r.a.name} ${r.a.category} ${r.a.description} ${r.a.relevantMajors.join(" ")}`;

export default function ActivitiesView({ surface }: { surface: ActivitySurface }) {
  const meta = DISCOVERY_SURFACES[surface];
  const copy = COPY[surface];
  const { onboardingData } = useAuth();
  const major = onboardingData?.intended_major?.trim() || "";

  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    setFailed(false);
    loadActivities()
      .then((all) => setRows(all.filter((r) => activityMatches(surface, r.a))))
      .catch(() => setFailed(true));
  }, [surface]);
  useEffect(() => {
    setRows(null);
    load();
  }, [load]);

  const [mine, setMine] = useState(false);
  const fitsMajor = useCallback((r: ActivityRow) => r.a.relevantMajors.includes(major), [major]);
  const canFilterMine = !!major && !!rows?.some(fitsMajor);

  const f = useFaceted({
    items: rows,
    facets: FACETS,
    sorts: SORTS,
    text,
    extraFilter: mine && canFilterMine ? fitsMajor : undefined,
  });

  const stats = useMemo(() => {
    if (!rows) return null;
    const free = rows.filter((r) => r.a.cost === "Free").length;
    const open = rows.filter((r) => r.a.countries.length === 0).length;
    const subjects = new Set(rows.map((r) => r.a.category)).size;
    return [
      { value: rows.length.toLocaleString("en-US"), label: `${copy.many} listed` },
      { value: free.toLocaleString("en-US"), label: "free to enter" },
      { value: open.toLocaleString("en-US"), label: "open online or worldwide" },
      { value: subjects.toLocaleString("en-US"), label: "subjects" },
    ];
  }, [rows, copy.many]);

  const opened = useMemo(() => rows?.find((r) => r.id === f.open) ?? null, [rows, f.open]);

  const panel = rows ? (
    <FacetPanel
      f={f}
      facets={FACETS}
      top={
        canFilterMine ? (
          <SwitchRow on={mine} onChange={setMine}>
            <span className="min-w-0">
              Fits my major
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
      <ExploreHero surface={meta} stats={stats} />
      <Toolbar f={f} sorts={SORTS} placeholder={copy.search} panel={panel} label={`Search ${copy.many}`} />
      <Body panel={panel}>
        <ResultsBar f={f} loaded={!!rows} one={copy.one} many={copy.many} />
        {failed ? (
          <LoadError retry={load} />
        ) : !rows ? (
          <Shelf>
            {Array.from({ length: 9 }, (_, i) => (
              <CardSkeleton key={i} photo />
            ))}
          </Shelf>
        ) : f.results.length === 0 ? (
          <Empty f={f} what={copy.many} />
        ) : (
          <Shelf>
            {f.results.slice(0, f.shown).map((r, i) => (
              <Rise key={r.id} i={i}>
                <ActivityCard row={r} fits={!!major && fitsMajor(r)} surface={surface} onOpen={() => f.setOpen(r.id)} />
              </Rise>
            ))}
          </Shelf>
        )}
        {rows && f.results.length > f.shown && <div ref={f.sentinel} className="h-px" aria-hidden />}
        {rows && f.results.length > 0 && (
          <SourceNote>
            From the Pathforge activity catalogue.{" "}
            {surface === "summer" || surface === "internships"
              ? `This list is read from the catalogue by what each entry says it is, so treat it as a strong starting point rather than every ${copy.one} that exists. `
              : ""}
            Always confirm dates, eligibility and cost on the organiser's own site before you plan around them. Photographs
            are public domain, from NASA and museum open-access collections.
          </SourceNote>
        )}
      </Body>

      <ActivityDetail row={opened} surface={surface} onClose={() => f.setOpen(null)} />
    </>
  );
}

/* -------------------------------------------------------------------- card */

function ActivityCard({ row, fits, surface, onOpen }: { row: ActivityRow; fits: boolean; surface: ActivitySurface; onOpen: () => void }) {
  const a = row.a;
  const level = LEVELS.indexOf(a.difficulty) + 1;
  return (
    <button type="button" onClick={onOpen} className={CARD}>
      <CardPhoto photo={activityPhoto(a, surface)} />
      <div className="flex items-start justify-between gap-3">
        <Eyebrow>{a.category}</Eyebrow>
        <Pill tone={a.cost === "Free" ? "accent" : "neutral"}>{costLabel(a.cost)}</Pill>
      </div>
      <h3 className="mt-2.5 line-clamp-2 font-display text-[16.5px] font-semibold leading-[1.25] tracking-[-0.015em] text-foreground">
        {a.name}
      </h3>
      <p className="mt-2 line-clamp-3 text-[13.5px] leading-relaxed text-muted-foreground">{a.description}</p>
      {fits && <p className="mt-3 text-[12px] font-medium text-primary">Fits your major</p>}

      <div className="mt-auto grid grid-cols-3 gap-3 border-t border-border pt-3.5 text-[12px] text-muted-foreground [&>*]:min-w-0">
        <span className="flex items-center gap-2">
          <Steps value={level} label={`Level: ${a.difficulty}`} />
          <span className="truncate text-foreground/85">{a.difficulty}</span>
        </span>
        <span className="truncate tabular-nums">{gradeRange(row.grades)}</span>
        <span className="flex items-center gap-1.5 truncate">
          {a.countries.length === 0 ? <Globe2 className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          <span className="truncate">{a.countries.length === 0 ? "Worldwide" : row.where}</span>
        </span>
      </div>
    </button>
  );
}

/* ------------------------------------------------------------------ detail */

const majorId = new Map(majors.map((m) => [m.name, m.id]));

function ActivityDetail({ row, surface, onClose }: { row: ActivityRow | null; surface: ActivitySurface; onClose: () => void }) {
  // Keep the last row while the sheet animates out, so it does not empty mid-slide.
  const [last, setLast] = useState<ActivityRow | null>(row);
  useEffect(() => {
    if (row) setLast(row);
  }, [row]);
  const r = row ?? last;
  if (!r) return null;
  const a = r.a;

  return (
    <Detail
      open={!!row}
      onClose={onClose}
      eyebrow={
        <>
          {a.type} <span aria-hidden>&middot;</span> {a.category}
        </>
      }
      title={a.name}
      description={a.description}
      media={<DetailPhoto photo={activityPhoto(a, surface)} />}
      actions={
        <>
          {a.applyUrl && (
            <ActionLink href={a.applyUrl} primary>
              Apply or register
            </ActionLink>
          )}
          {a.learnMoreUrl && <ActionLink href={a.learnMoreUrl}>Official site</ActionLink>}
          <AskAdvisor prompt={`Is ${a.name} a good fit for me, and how should I prepare for it?`} />
        </>
      }
    >
      <Facts
        items={[
          { label: "Level", value: a.difficulty },
          { label: "Cost", value: costLabel(a.cost) },
          { label: "Open to", value: gradeRange(r.grades) },
          { label: "Where", value: a.countries.length === 0 ? "Worldwide" : a.countries.join(", ") },
          ...(a.deadline ? [{ label: "Deadline", value: a.deadline }] : []),
        ]}
      />

      {a.detailedDescription && a.detailedDescription !== a.description && (
        <DetailSection title="What it involves">
          <p className="text-[14.5px] leading-[1.7] text-foreground/85">{a.detailedDescription}</p>
        </DetailSection>
      )}

      {a.whyRelevant && (
        <DetailSection title="Why it counts">
          <p className="text-[14.5px] leading-[1.7] text-foreground/85">{a.whyRelevant}</p>
        </DetailSection>
      )}

      <DetailSection title="Pathforge's read" aside={<span className="text-[11.5px] text-muted-foreground">out of 10</span>}>
        <div className="space-y-3.5">
          {[
            { label: "Weight with admissions", value: a.priorityFactors.collegeImpact },
            { label: "How distinctive it is", value: a.priorityFactors.uniqueness },
          ].map((m) => (
            <div key={m.label}>
              <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                <span className="text-foreground/85">{m.label}</span>
                <span className="font-display font-semibold tabular-nums text-foreground">{m.value}</span>
              </div>
              <Segments value={m.value} label={m.label} />
            </div>
          ))}
        </div>
      </DetailSection>

      {a.relevantMajors.length > 0 && (
        <DetailSection title="Fields it fits">
          <div className="flex flex-wrap gap-2">
            {a.relevantMajors.map((m) =>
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
      )}
    </Detail>
  );
}
