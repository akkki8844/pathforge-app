import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { DISCOVERY_SURFACES } from "@/lib/discovery/surfaces";
import { LENGTH_BANDS, lengthBand, loadPrompts, type Prompt } from "@/lib/discovery/catalogue";
import { schoolStandIn } from "@/lib/discovery/photos";
import { loadAtlas, type University } from "@/lib/universityAtlas";
import { CampusPhoto } from "@/components/universities/UniVisuals";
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
  Eyebrow,
  ExploreHero,
  FacetPanel,
  Facts,
  FilterSkeleton,
  LoadError,
  ResultsBar,
  Rise,
  Shelf,
  SourceNote,
  SwitchRow,
  Toolbar,
} from "../kit";

/**
 * Essays: every supplement prompt Pathforge holds, school by school.
 *
 * Students read these two ways: everything one school asks, to plan a
 * supplement set, or every short prompt across their list, to reuse a draft.
 * The default view is the first, grouped by school; sorting by length gives
 * the second.
 */

const FACETS: FacetDef<Prompt>[] = [
  { key: "uni", label: "University", values: (p) => [p.uni], collapse: 10, searchable: true },
  { key: "length", label: "Length", values: (p) => [lengthBand(p.words)], order: LENGTH_BANDS },
];

const byUni = (a: Prompt, b: Prompt) => a.uni.localeCompare(b.uni);
const words = (p: Prompt) => p.words || Number.MAX_SAFE_INTEGER;
const SORTS: SortDef<Prompt>[] = [
  { key: "school", label: "Grouped by university", compare: byUni },
  { key: "short", label: "Shortest first", compare: (a, b) => words(a) - words(b) || byUni(a, b) },
  { key: "long", label: "Longest first", compare: (a, b) => (b.words || 0) - (a.words || 0) || byUni(a, b) },
];

const text = (p: Prompt) => `${p.uni} ${p.uniName} ${p.label} ${p.prompt}`;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export default function EssaysView() {
  const meta = DISCOVERY_SURFACES.essays;
  const { onboardingData } = useAuth();

  const [rows, setRows] = useState<Prompt[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Campus photographs, found through the curated id the atlas keeps for each school.
  const [campus, setCampus] = useState<Map<string, University>>(new Map());
  useEffect(() => {
    let live = true;
    loadAtlas()
      .then((a) => {
        if (!live) return;
        const m = new Map<string, University>();
        for (const u of a.list) if (u.curatedId && u.image) m.set(u.curatedId, u);
        setCampus(m);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const load = useCallback(() => {
    setFailed(false);
    loadPrompts()
      .then(setRows)
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  // The schools on the student's list, matched by full or short name.
  const targets = useMemo(() => (onboardingData?.target_universities ?? []).map(norm).filter(Boolean), [onboardingData]);
  const onList = useCallback((p: Prompt) => targets.includes(norm(p.uni)) || targets.includes(norm(p.uniName)), [targets]);
  const listCount = useMemo(() => (rows ? new Set(rows.filter(onList).map((p) => p.uniId)).size : 0), [rows, onList]);
  const [mine, setMine] = useState(false);

  const f = useFaceted({
    items: rows,
    facets: FACETS,
    sorts: SORTS,
    text,
    pageSize: 400,
    extraFilter: mine && listCount > 0 ? onList : undefined,
  });

  const stats = useMemo(() => {
    if (!rows) return null;
    const limits = rows.map((p) => p.words).filter(Boolean).sort((a, b) => a - b);
    const mid = limits[Math.floor(limits.length / 2)] ?? 0;
    return [
      { value: rows.length.toLocaleString("en-US"), label: "supplement prompts" },
      { value: new Set(rows.map((p) => p.uniId)).size.toLocaleString("en-US"), label: "universities" },
      { value: `${mid}`, label: "median word limit" },
      { value: rows.filter((p) => p.words > 0 && p.words < 100).length.toLocaleString("en-US"), label: "under 100 words" },
    ];
  }, [rows]);

  const groups = useMemo(() => {
    if (f.sort.key !== "school") return null;
    const out = new Map<string, Prompt[]>();
    for (const p of f.results) out.set(p.uniId, [...(out.get(p.uniId) ?? []), p]);
    return [...out.values()];
  }, [f.results, f.sort.key]);

  const opened = useMemo(() => rows?.find((p) => p.id === f.open) ?? null, [rows, f.open]);
  const siblings = useMemo(() => (opened && rows ? rows.filter((p) => p.uniId === opened.uniId) : []), [opened, rows]);

  const panel = rows ? (
    <FacetPanel
      f={f}
      facets={FACETS}
      top={
        listCount > 0 ? (
          <SwitchRow on={mine} onChange={setMine}>
            <span className="min-w-0">
              Only schools on my list
              <span className="block truncate text-[12px] font-normal text-muted-foreground">
                {listCount} {listCount === 1 ? "school" : "schools"} with prompts here
              </span>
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
        lede="Every supplement prompt Pathforge holds, with its word limit, school by school. Open one to read it in full and start a draft."
        stats={stats}
      />
      <Toolbar f={f} sorts={SORTS} placeholder="Search prompts or schools" panel={panel} label="Search essay prompts" />
      <Body panel={panel}>
        <ResultsBar f={f} loaded={!!rows} one="prompt" many="prompts" />
        {failed ? (
          <LoadError retry={load} />
        ) : !rows ? (
          <Shelf min="22rem">
            {Array.from({ length: 6 }, (_, i) => (
              <CardSkeleton key={i} tall />
            ))}
          </Shelf>
        ) : f.results.length === 0 ? (
          <Empty f={f} what="prompts" />
        ) : groups ? (
          <div className="grid items-start gap-4 xl:grid-cols-2">
            {groups.map((list, i) => (
              <Rise key={list[0].uniId} i={i}>
                <School list={list} uni={campus.get(list[0].uniId)} onOpen={(id) => f.setOpen(id)} />
              </Rise>
            ))}
          </div>
        ) : (
          <Shelf min="20rem">
            {f.results.slice(0, f.shown).map((p, i) => (
              <Rise key={p.id} i={i}>
                <button type="button" onClick={() => f.setOpen(p.id)} className={CARD}>
                  <div className="relative -mx-5 -mt-5 mb-4 aspect-[2/1] overflow-hidden rounded-t-2xl bg-muted" aria-hidden>
                    <SchoolPhoto uni={campus.get(p.uniId)} id={p.uniId} sizes="(min-width: 1280px) 22rem, 92vw" />
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <Eyebrow>{p.uni}</Eyebrow>
                    <Limit words={p.words} />
                  </div>
                  <h3 className="mt-2 font-display text-[15.5px] font-semibold leading-snug tracking-[-0.01em] text-foreground">{p.label}</h3>
                  <p className="mt-2 line-clamp-4 text-[14px] leading-relaxed text-foreground/75">{p.prompt}</p>
                </button>
              </Rise>
            ))}
          </Shelf>
        )}
        {rows && !groups && f.results.length > f.shown && <div ref={f.sentinel} className="h-px" aria-hidden />}
        {rows && f.results.length > 0 && (
          <SourceNote>
            Prompts as each university published them for the current cycle, checked by Pathforge against the schools'
            own admissions pages where they could be reached. Schools change prompts every year: confirm the wording in
            your application portal before you submit.
          </SourceNote>
        )}
      </Body>

      <PromptDetail p={opened} siblings={siblings} uni={opened ? campus.get(opened.uniId) : undefined} onClose={() => f.setOpen(null)} onPick={(id) => f.setOpen(id)} />
    </>
  );
}

/* ------------------------------------------------------------------- parts */

/** A word limit, as a figure and a short bar on a log scale up to 650. */
function Limit({ words }: { words: number }) {
  if (!words) return <span className="shrink-0 text-[12px] text-muted-foreground">No limit</span>;
  const w = Math.max(8, Math.min(100, (Math.log(words) / Math.log(650)) * 100));
  return (
    <span className="flex shrink-0 flex-col items-end gap-1">
      <span className="text-[12px] tabular-nums text-muted-foreground">
        <span className="font-display text-[13.5px] font-semibold text-foreground">{words}</span> words
      </span>
      <span className="h-1 w-14 overflow-hidden rounded-full bg-foreground/[0.08]" aria-hidden>
        <span className="block h-full rounded-full bg-primary/70" style={{ width: `${w}%` }} />
      </span>
    </span>
  );
}

/** The school's campus when the atlas has one, otherwise a stand-in, so no card is the odd one out. */
function SchoolPhoto({ uni, id, sizes, eager = false }: { uni?: University; id: string; sizes: string; eager?: boolean }) {
  if (uni) return <CampusPhoto uni={uni} sizes={sizes} widths={[500, 960]} eager={eager} />;
  const p = schoolStandIn(id);
  return (
    <img
      src={p.src}
      srcSet={p.srcSet}
      sizes={sizes}
      alt=""
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className="absolute inset-0 h-full w-full object-cover"
    />
  );
}

function School({ list, uni, onOpen }: { list: Prompt[]; uni?: University; onOpen: (id: string) => void }) {
  const total = list.reduce((n, p) => n + (p.words || 0), 0);
  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="relative aspect-[3/1] overflow-hidden bg-muted" aria-hidden>
        <SchoolPhoto uni={uni} id={list[0].uniId} sizes="(min-width: 1280px) 40vw, 92vw" />
      </div>
      <header className="flex items-baseline justify-between gap-4 border-b border-border px-5 py-4">
        <h2 className="min-w-0 truncate font-display text-[1.15rem] font-semibold tracking-[-0.02em] text-foreground">{list[0].uniName}</h2>
        <span className="shrink-0 text-[12.5px] tabular-nums text-muted-foreground">
          {list.length} {list.length === 1 ? "prompt" : "prompts"}
          {total > 0 && <> &middot; {total.toLocaleString("en-US")} words</>}
        </span>
      </header>
      <ul className="divide-y divide-border">
        {list.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => onOpen(p.id)}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-5 px-5 py-4 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
            >
              <span className="min-w-0">
                <span className="block text-[13.5px] font-semibold text-foreground">{p.label}</span>
                <span className="mt-1 line-clamp-3 text-[14px] leading-relaxed text-foreground/75">{p.prompt}</span>
              </span>
              <Limit words={p.words} />
            </button>
          </li>
        ))}
      </ul>
    </article>
  );
}

function PromptDetail({
  p,
  siblings,
  uni,
  onClose,
  onPick,
}: {
  p: Prompt | null;
  siblings: Prompt[];
  uni?: University;
  onClose: () => void;
  onPick: (id: string) => void;
}) {
  const [last, setLast] = useState<Prompt | null>(p);
  useEffect(() => {
    if (p) setLast(p);
  }, [p]);
  const r = p ?? last;
  if (!r) return null;
  const others = siblings.filter((s) => s.id !== r.id);

  return (
    <Detail
      open={!!p}
      onClose={onClose}
      eyebrow={r.uniName}
      title={r.label}
      media={
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted" aria-hidden>
          <SchoolPhoto uni={uni} id={r.uniId} sizes="36rem" eager />
        </div>
      }
      actions={
        <>
          <ActionLink to="/essays" primary>
            Start a draft
          </ActionLink>
          <AskAdvisor
            prompt={`Help me brainstorm for ${r.uniName}'s "${r.label}" prompt${r.words ? ` (${r.words} words)` : ""}: ${r.prompt}`}
          />
        </>
      }
    >
      <blockquote className="border-l-2 border-primary pl-5 text-[17px] leading-[1.7] text-foreground">{r.prompt}</blockquote>

      <Facts
        items={[
          { label: "Word limit", value: r.words ? r.words : "None given" },
          { label: "Length", value: lengthBand(r.words).replace(" words", "") },
          { label: `All ${r.uni} prompts`, value: siblings.length },
        ]}
      />

      {others.length > 0 && (
        <DetailSection title={`Also asked by ${r.uni}`}>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {others.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => onPick(o.id)}
                  className="flex w-full items-center justify-between gap-4 bg-card px-4 py-3 text-left text-[13.5px] transition-colors hover:bg-muted"
                >
                  <span className="min-w-0 truncate text-foreground">{o.label}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">{o.words ? `${o.words} words` : "No limit"}</span>
                </button>
              </li>
            ))}
          </ul>
        </DetailSection>
      )}

      {r.note && (
        <DetailSection title="Notes on these prompts">
          <p className="text-[13.5px] leading-[1.7] text-muted-foreground">{r.note}</p>
        </DetailSection>
      )}
    </Detail>
  );
}
