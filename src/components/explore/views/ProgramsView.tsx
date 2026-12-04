import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { majors, type Major } from "@/lib/majors";
import { DISCOVERY_SURFACES } from "@/lib/discovery/surfaces";
import { majorPhoto } from "@/lib/discovery/photos";
import { loadActivities, loadCareers, signed, usd, type ActivityRow, type Careers } from "@/lib/discovery/catalogue";
import { useFaceted, type FacetDef, type SortDef } from "../useFaceted";
import {
  ActionLink,
  AskAdvisor,
  Body,
  CARD,
  CardPhoto,
  Detail,
  DetailPhoto,
  DetailSection,
  Empty,
  Eyebrow,
  ExploreHero,
  FacetPanel,
  Facts,
  ResultsBar,
  Rise,
  Shelf,
  SourceNote,
  Toolbar,
} from "../kit";

/**
 * Programs: every field of study Pathforge knows, and where each one goes.
 *
 * A field on its own is a name and a sentence. What makes it worth opening is
 * what it connects to, so each one carries the careers it leads into (with
 * their pay, from the BLS) and the competitions and research a student can do
 * in it now (from the activity catalogue).
 */

const CATEGORIES: Major["category"][] = ["STEM", "Health", "Business", "Social Sciences", "Humanities", "Arts", "Interdisciplinary"];

const FACETS: FacetDef<Major>[] = [{ key: "area", label: "Area", values: (m) => [m.category], order: CATEGORIES }];

const byName = (a: Major, b: Major) => a.name.localeCompare(b.name);
const SORTS: SortDef<Major>[] = [
  { key: "area", label: "Grouped by area", compare: (a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || byName(a, b) },
  { key: "name", label: "Name, A to Z", compare: byName },
];

const text = (m: Major) => `${m.name} ${m.category} ${m.description} ${m.relatedMajors.join(" ")}`;

interface Links {
  careers: Map<string, Careers["rows"]>;
  activities: Map<string, ActivityRow[]>;
}

export default function ProgramsView() {
  const meta = DISCOVERY_SURFACES.programs;
  const { onboardingData } = useAuth();
  const mine = onboardingData?.intended_major?.trim() || "";

  const [careers, setCareers] = useState<Careers | null>(null);
  const [activities, setActivities] = useState<ActivityRow[] | null>(null);
  useEffect(() => {
    let live = true;
    loadCareers()
      .then((c) => live && setCareers(c))
      .catch(() => undefined);
    loadActivities()
      .then((a) => live && setActivities(a))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const links = useMemo<Links>(() => {
    const out: Links = { careers: new Map(), activities: new Map() };
    for (const c of careers?.rows ?? []) for (const m of c.majors) out.careers.set(m, [...(out.careers.get(m) ?? []), c]);
    for (const a of activities ?? []) {
      if (a.a.type !== "Competition" && a.a.type !== "Research") continue;
      for (const m of a.a.relevantMajors) out.activities.set(m, [...(out.activities.get(m) ?? []), a]);
    }
    return out;
  }, [careers, activities]);

  const f = useFaceted({ items: majors, facets: FACETS, sorts: SORTS, text, pageSize: 500 });

  const stats = useMemo(
    () => [
      { value: majors.length.toLocaleString("en-US"), label: "fields of study" },
      { value: String(new Set(majors.map((m) => m.category)).size), label: "areas" },
      careers ? { value: careers.rows.length.toLocaleString("en-US"), label: "careers linked to them" } : null,
      activities
        ? {
            value: activities.filter((a) => a.a.type === "Competition" || a.a.type === "Research").length.toLocaleString("en-US"),
            label: "competitions and research programs",
          }
        : null,
    ],
    [careers, activities],
  );

  const opened = useMemo(() => majors.find((m) => m.id === f.open) ?? null, [f.open]);
  const grouped = f.sort.key === "area" && !f.query.trim();

  const panel = <FacetPanel f={f} facets={FACETS} />;
  const card = (m: Major, i: number) => (
    <Rise key={m.id} i={i}>
      <ProgramCard m={m} links={links} loaded={!!careers && !!activities} isMine={m.name === mine} onOpen={() => f.setOpen(m.id)} />
    </Rise>
  );

  return (
    <>
      <ExploreHero
        surface={meta}
        lede="Every field you can read for, and where each one goes: the careers it leads into, what they pay, and what you can already do in it at school."
        stats={stats}
      />
      <Toolbar f={f} sorts={SORTS} placeholder="Search fields" panel={panel} label="Search fields of study" />
      <Body panel={panel}>
        <ResultsBar f={f} loaded one="field" many="fields" />
        {f.results.length === 0 ? (
          <Empty f={f} what="fields" />
        ) : grouped ? (
          <div className="space-y-10">
            {CATEGORIES.map((cat) => {
              const list = f.results.filter((m) => m.category === cat);
              if (!list.length) return null;
              return (
                <section key={cat} aria-labelledby={`area-${cat}`}>
                  <div className="mb-4 flex items-baseline gap-3">
                    <h2 id={`area-${cat}`} className="font-display text-[1.3rem] font-semibold tracking-[-0.02em] text-foreground">
                      {cat}
                    </h2>
                    <span className="text-[13px] tabular-nums text-muted-foreground">{list.length}</span>
                  </div>
                  <Shelf>{list.map((m, i) => card(m, i))}</Shelf>
                </section>
              );
            })}
          </div>
        ) : (
          <Shelf>{f.results.map((m, i) => card(m, i))}</Shelf>
        )}
        <SourceNote>
          Fields of study from Pathforge's majors table. Careers and pay from the U.S. Bureau of Labor Statistics; which
          careers each field leads into is Pathforge's reading. Universities name and group these fields in their own
          ways, so check the exact program at each school you apply to. Photographs are public domain, from NASA and
          museum open-access collections.
        </SourceNote>
      </Body>

      <ProgramDetail m={opened} links={links} careers={careers} onClose={() => f.setOpen(null)} onPick={(id) => f.setOpen(id)} />
    </>
  );
}

/* -------------------------------------------------------------------- card */

function ProgramCard({ m, links, loaded, isMine, onOpen }: { m: Major; links: Links; loaded: boolean; isMine: boolean; onOpen: () => void }) {
  const careers = links.careers.get(m.name) ?? [];
  const acts = links.activities.get(m.name) ?? [];
  const top = [...careers].sort((a, b) => (b.wage ?? 0) - (a.wage ?? 0))[0];
  return (
    <button type="button" onClick={onOpen} className={CARD}>
      <CardPhoto photo={majorPhoto(m.id)} />
      <div className="flex items-start justify-between gap-3">
        <Eyebrow>{m.category}</Eyebrow>
        {isMine && <span className="shrink-0 text-[11.5px] font-medium text-primary">Your major</span>}
      </div>
      <h3 className="mt-2.5 font-display text-[18px] font-semibold leading-[1.2] tracking-[-0.02em] text-foreground">{m.name}</h3>
      <p className="mt-2 line-clamp-2 text-[13.5px] leading-relaxed text-muted-foreground">{m.description}</p>

      <div className="mt-auto pt-4">
        {loaded ? (
          top ? (
            <p className="truncate text-[12.5px] text-muted-foreground">
              Leads to <span className="text-foreground/85">{top.title.toLowerCase()}</span>
            </p>
          ) : (
            <p className="text-[12.5px] text-muted-foreground">No careers linked yet</p>
          )
        ) : (
          <span className="block h-3.5 w-2/3 animate-pulse rounded bg-muted" />
        )}
        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3.5 text-[12px]">
          <span>
            <span className="block font-display text-[15px] font-semibold tabular-nums text-foreground">{loaded ? careers.length : "\u00a0"}</span>
            <span className="text-muted-foreground">careers</span>
          </span>
          <span>
            <span className="block font-display text-[15px] font-semibold tabular-nums text-foreground">{loaded ? acts.length : "\u00a0"}</span>
            <span className="text-muted-foreground">things to do now</span>
          </span>
        </div>
      </div>
    </button>
  );
}

/* ------------------------------------------------------------------ detail */

const byId = new Map(majors.map((m) => [m.name, m]));

function ProgramDetail({
  m,
  links,
  careers,
  onClose,
  onPick,
}: {
  m: Major | null;
  links: Links;
  careers: Careers | null;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const [last, setLast] = useState<Major | null>(m);
  useEffect(() => {
    if (m) setLast(m);
  }, [m]);
  const r = m ?? last;
  if (!r) return null;

  const jobs = [...(links.careers.get(r.name) ?? [])].sort((a, b) => (b.wage ?? 0) - (a.wage ?? 0));
  const acts = [...(links.activities.get(r.name) ?? [])]
    .sort((a, b) => b.a.priorityFactors.collegeImpact - a.a.priorityFactors.collegeImpact || a.a.name.localeCompare(b.a.name))
    .slice(0, 6);
  const wages = jobs.map((j) => j.wage).filter((w): w is number => w !== undefined).sort((a, b) => a - b);
  const mid = wages.length ? wages[Math.floor(wages.length / 2)] : undefined;
  const growing = careers ? jobs.filter((j) => (j.growth ?? -Infinity) > careers.all.growth).length : 0;

  return (
    <Detail
      open={!!m}
      onClose={onClose}
      eyebrow={r.category}
      title={r.name}
      description={r.description}
      media={<DetailPhoto photo={majorPhoto(r.id)} />}
      actions={
        <>
          <ActionLink to="/universities" primary>
            Browse universities
          </ActionLink>
          <AskAdvisor prompt={`Which universities are strongest for ${r.name}, given my profile?`} />
        </>
      }
    >
      <Facts
        items={[
          { label: "Careers linked", value: jobs.length },
          { label: "Their median pay", value: mid !== undefined ? usd(mid) : "None yet" },
          { label: "Growing faster than average", value: careers ? growing : "\u00a0" },
        ]}
      />

      {jobs.length > 0 && (
        <DetailSection title="Careers it leads into" aside={<span className="text-[11.5px] text-muted-foreground">median pay</span>}>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {jobs.slice(0, 8).map((j) => (
              <li key={j.id}>
                <Link
                  to={`/explore/careers?open=${encodeURIComponent(j.id)}`}
                  className="flex items-center justify-between gap-4 bg-card px-4 py-3 text-[13.5px] transition-colors hover:bg-muted"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-foreground">{j.title}</span>
                    {j.growth !== undefined && <span className="text-[12px] tabular-nums text-muted-foreground">{signed(j.growth)} to 2035</span>}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums text-foreground">{j.wage !== undefined ? usd(j.wage) : "Not published"}</span>
                </Link>
              </li>
            ))}
          </ul>
          {jobs.length > 8 && (
            <Link
              to={`/explore/careers?study=${encodeURIComponent(r.name)}`}
              className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline"
            >
              All {jobs.length} careers
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          )}
        </DetailSection>
      )}

      {acts.length > 0 && (
        <DetailSection title="What you can do in it now">
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {acts.map((a) => (
              <li key={a.id}>
                <Link
                  to={`/explore/${a.a.type === "Competition" ? "competitions" : "research"}?open=${encodeURIComponent(a.id)}`}
                  className="flex items-center justify-between gap-4 bg-card px-4 py-3 text-[13.5px] transition-colors hover:bg-muted"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-foreground">{a.a.name}</span>
                    <span className="text-[12px] text-muted-foreground">
                      {a.a.type === "Competition" ? "Competition" : "Research"} &middot; {a.a.difficulty}
                    </span>
                  </span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </DetailSection>
      )}

      {r.relatedMajors.length > 0 && (
        <DetailSection title="Related fields">
          <div className="flex flex-wrap gap-2">
            {r.relatedMajors.map((name) => {
              const other = byId.get(name);
              return other ? (
                <button
                  key={name}
                  type="button"
                  onClick={() => onPick(other.id)}
                  className="aq-btn aq-gloss aq-white inline-flex h-8 items-center rounded-full px-3 text-[13px] font-medium text-foreground"
                >
                  {name}
                </button>
              ) : (
                <span key={name} className="inline-flex h-8 items-center rounded-lg bg-muted px-3 text-[13px] text-foreground/75">
                  {name}
                </span>
              );
            })}
          </div>
        </DetailSection>
      )}
    </Detail>
  );
}
