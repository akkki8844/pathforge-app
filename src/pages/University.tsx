import { useEffect, useMemo, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Globe, MapPin } from "lucide-react";
import { Seo } from "@/components/Seo";
import { CampusPhoto, UniCard, UniLogo } from "@/components/universities/UniVisuals";
import { commonsPage, countryInText, formatCount, formatRate, placeLine, useAtlas, type University as Uni } from "@/lib/universityAtlas";
import { useUniversityExtras, type Building } from "@/lib/universityExtras";
import { entryBaseline } from "@/lib/universityRequirements";
import { safeExternalUrl } from "@/lib/safeUrl";
import { cn } from "@/lib/utils";

/**
 * One university, everything we hold about it on one page.
 *
 * The top is the campus with the name set on it, the way the landing hero is
 * built. Under it, the figures in a single row, then the reading: what the
 * school is (its Wikipedia opening), where it is and what it looks like, and
 * the baseline its country sets for getting in. A section with nothing behind
 * it is left out entirely; the page never pads a gap with a guess.
 */

export default function University() {
  const { key = "" } = useParams();
  const state = useAtlas();
  const navigate = useNavigate();
  const uni = state.status === "ready" ? state.atlas.byKey.get(decodeURIComponent(key)) : undefined;

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [key]);

  if (state.status === "loading") return <DetailSkeleton />;
  if (state.status === "error") {
    return (
      <Missing title="This page did not load." body="Check your connection and try again.">
        <button type="button" onClick={state.retry} className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-[14px] font-semibold text-primary-foreground active:scale-[0.98]">
          Try again
        </button>
      </Missing>
    );
  }
  if (!uni) {
    return (
      <Missing title="No university at this address." body="The link may be out of date.">
        <button type="button" onClick={() => navigate("/universities")} className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-[14px] font-semibold text-primary-foreground active:scale-[0.98]">
          Browse universities
        </button>
      </Missing>
    );
  }
  return <Detail uni={uni} all={state.atlas.list} />;
}

function Detail({ uni, all }: { uni: Uni; all: Uni[] }) {
  const navigate = useNavigate();
  const extras = useUniversityExtras(uni);
  const baseline = entryBaseline(uni.country);
  const site = uni.domain ? safeExternalUrl(`https://${uni.domain}`) : null;

  const neighbours = useMemo(
    () =>
      all
        .filter((u) => u.country === uni.country && u.key !== uni.key)
        .sort((a, b) => b.reach - a.reach || Number(!!b.image) - Number(!!a.image) || a.name.localeCompare(b.name))
        .slice(0, 12),
    [all, uni],
  );

  const facts: { label: string; value: string }[] = [];
  if (uni.founded) facts.push({ label: "Founded", value: String(uni.founded) });
  if (uni.students) facts.push({ label: "Students", value: formatCount(uni.students) });
  if (uni.staff) facts.push({ label: "Academic staff", value: formatCount(uni.staff) });
  if (uni.admitRate !== undefined) facts.push({ label: "Admission rate", value: formatRate(uni.admitRate) });
  if (uni.control) facts.push({ label: "Type", value: uni.control === "public" ? "Public" : "Private" });
  facts.push({ label: "Country", value: uni.country });

  // Back goes to the shelf the student came from, filters and scroll intact, when there is one.
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/universities"));

  return (
    <>
      <Seo title={uni.name} description={`${uni.name}, ${placeLine(uni)}: campus, figures and entry requirements.`} path={`/universities/${uni.key}`} noindex />

      {/* Hero: the campus, with the name on it. */}
      {/* Without a photograph there is nothing to look at up here, so the band is only as tall as the name needs. */}
      <section className={cn("relative isolate flex items-end overflow-hidden bg-[#14203d]", uni.image ? "min-h-[min(68svh,40rem)]" : "min-h-[19rem]")}>
        <CampusPhoto uni={uni} eager widths={[960, 1280, 1920]} sizes="100vw" />
        <span className="absolute inset-0 bg-[rgba(5,11,26,0.5)]" aria-hidden />
        <div className="relative w-full px-4 pb-8 pt-20 sm:px-6 sm:pb-10 xl:px-8 2xl:px-10">
          <button
            type="button"
            onClick={back}
            className="absolute left-4 top-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[rgba(5,11,26,0.45)] px-3 text-[13px] font-medium text-white backdrop-blur-md transition-colors hover:bg-[rgba(5,11,26,0.65)] sm:left-6 xl:left-8 2xl:left-10"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            All universities
          </button>
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="flex min-w-0 items-end gap-4 sm:gap-5">
              <UniLogo uni={uni} size={76} className="rounded-xl shadow-[0_8px_24px_rgba(3,9,23,0.4)] max-sm:h-14 max-sm:w-14" />
              <div className="min-w-0">
                <h1 className="font-display text-[2rem] font-semibold leading-[1.04] tracking-[-0.03em] text-white [text-shadow:0_2px_20px_rgba(3,9,23,0.45)] sm:text-[2.6rem] lg:text-[3.4rem]">
                  {uni.name}
                </h1>
                <p className="mt-2 flex items-center gap-1.5 text-[14.5px] text-white/90 [text-shadow:0_1px_3px_rgba(3,9,23,0.6)]">
                  <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                  {placeLine(uni)}
                  {uni.region ? <span className="text-white/70">&nbsp;&middot; {uni.region}</span> : null}
                </p>
              </div>
            </div>
            {site && (
              <a
                href={site}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 shrink-0 items-center gap-2 self-start rounded-lg bg-white px-4 text-[14px] font-semibold text-[#0b1530] transition-transform hover:-translate-y-px active:translate-y-0 md:self-auto"
              >
                <Globe className="h-4 w-4" aria-hidden />
                {uni.domain}
                <ArrowUpRight className="h-4 w-4" aria-hidden />
              </a>
            )}
          </div>
        </div>
        {uni.image && (
          <a
            href={commonsPage(uni.image)}
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-2 right-3 text-[11px] text-white/60 hover:text-white/90"
          >
            Photo: Wikimedia Commons
          </a>
        )}
      </section>

      {/* The figures, in one row. */}
      {/* Cells stretch to share the full width however many figures there are; the
          negative margins tuck the last row's and column's rules under the edge. */}
      <div className="overflow-hidden border-b border-border bg-card">
        <dl className="-mb-px -mr-px grid [grid-template-columns:repeat(auto-fit,minmax(min(50%,11rem),1fr))]">
          {facts.map((f) => (
            <div key={f.label} className="border-b border-r border-border px-4 py-4 sm:px-6 xl:px-8">
              <dt className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{f.label}</dt>
              <dd className="mt-1.5 truncate font-display text-[1.45rem] font-semibold tabular-nums tracking-[-0.02em] text-foreground">{f.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid gap-10 px-4 pb-20 pt-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem] xl:gap-14 xl:px-8 2xl:px-10">
        <div className="min-w-0 space-y-14">
          <Overview uni={uni} intro={extras.intro} loading={!extras.done} />
          <Campus uni={uni} buildings={extras.buildings} loading={!extras.done} />
          <Requirements uni={uni} site={site} baseline={baseline} />
        </div>

        <aside className="min-w-0">
          <div className="lg:sticky lg:top-20">
            <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">At a glance</h2>
            <dl className="mt-3 divide-y divide-border border-y border-border text-[14px]">
              <Glance label="Location">{placeLine(uni)}</Glance>
              {uni.region && <Glance label="Region">{uni.region}</Glance>}
              {uni.control && <Glance label="Type">{uni.control === "public" ? "Public" : "Private"}</Glance>}
              {site && (
                <Glance label="Website">
                  <a href={site} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    {uni.domain}
                  </a>
                </Glance>
              )}
              {uni.motto && (
                <Glance label="Motto">
                  <span className="italic">{uni.motto}</span>
                </Glance>
              )}
              {uni.coords && (
                <Glance label="Coordinates">
                  <span className="tabular-nums">
                    {Math.abs(uni.coords[0]).toFixed(3)}&deg;{uni.coords[0] >= 0 ? "N" : "S"}, {Math.abs(uni.coords[1]).toFixed(3)}&deg;
                    {uni.coords[1] >= 0 ? "E" : "W"}
                  </span>
                </Glance>
              )}
            </dl>
            {uni.groups.length > 0 && (
              <div className="mt-6">
                <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Member of</h2>
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {uni.groups.map((g) => (
                    <li key={g} className="rounded-md border border-border bg-card px-2.5 py-1 text-[12.5px] text-foreground">
                      {g}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
              {uni.wiki && (
                <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(uni.wiki.replace(/ /g, "_"))}`} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
                  Wikipedia
                </a>
              )}
              {uni.qid && (
                <a href={`https://www.wikidata.org/wiki/${uni.qid}`} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
                  Wikidata
                </a>
              )}
            </div>
          </div>
        </aside>
      </div>

      {neighbours.length > 0 && (
        <section className="border-t border-border px-4 py-12 sm:px-6 xl:px-8 2xl:px-10">
          <div className="mb-5 flex items-end justify-between gap-4">
            <h2 className="font-display text-[1.5rem] font-semibold tracking-[-0.02em] text-foreground">More in {countryInText(uni.country)}</h2>
            <Link
              to={`/universities?country=${encodeURIComponent(uni.country)}`}
              className="inline-flex shrink-0 items-center gap-1 text-[14px] font-medium text-primary hover:underline"
            >
              See all
              <ArrowUpRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          {/* One full row, however wide the screen: rows after the first collapse to nothing. */}
          <div className="grid grid-rows-[auto] gap-x-3 overflow-hidden [grid-auto-rows:0] [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))] sm:gap-x-4">
            {neighbours.map((u) => (
              <UniCard key={u.key} uni={u} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/* ---------------------------------------------------------------- sections */

function SectionHead({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-3">
      <h2 className="font-display text-[1.5rem] font-semibold tracking-[-0.02em] text-foreground">{children}</h2>
      {note && <p className="text-[12.5px] text-muted-foreground">{note}</p>}
    </div>
  );
}

function Overview({ uni, intro, loading }: { uni: Uni; intro: string[] | null; loading: boolean }) {
  if (!uni.wiki) return null;
  if (!loading && !intro) return null;
  return (
    <section aria-labelledby="overview">
      <SectionHead
        note={
          <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(uni.wiki.replace(/ /g, "_"))}`} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
            From Wikipedia
          </a>
        }
      >
        <span id="overview">Overview</span>
      </SectionHead>
      {loading ? (
        <div className="space-y-2.5 xl:columns-2 xl:gap-12" aria-hidden>
          {[100, 96, 98, 62, 0, 100, 91, 70].map((w, i) => (w ? <div key={i} className="h-4 animate-pulse rounded bg-muted" style={{ width: `${w}%` }} /> : <div key={i} className="h-2" />))}
        </div>
      ) : (
        // Two columns on wide screens: the text fills the width without running to unreadable line lengths.
        <div className="max-w-[72ch] text-[15.5px] leading-[1.7] text-foreground/90 xl:max-w-none xl:columns-2 xl:gap-12">
          {intro!.map((p, i) => (
            <p key={i} className="mb-4 last:mb-0">
              {p}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

function Campus({ uni, buildings, loading }: { uni: Uni; buildings: Building[] | null; loading: boolean }) {
  const map = uni.coords && mapUrl(uni.coords);
  if (!map && !loading && !buildings) return null;
  return (
    <section aria-labelledby="campus">
      <SectionHead note={buildings ? `${buildings.length} ${buildings.length === 1 ? "building" : "buildings"}, photographs from Wikimedia Commons` : undefined}>
        <span id="campus">Campus</span>
      </SectionHead>
      {map && (
        <div className="overflow-hidden rounded-xl border border-border">
          <iframe
            title={`Map of ${uni.name}`}
            src={map.embed}
            loading="lazy"
            className="block h-[22rem] w-full border-0 bg-muted"
            referrerPolicy="no-referrer"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-card px-4 py-2.5 text-[13px]">
            <span className="flex items-center gap-1.5 text-foreground">
              <MapPin className="h-4 w-4 text-muted-foreground" aria-hidden />
              {placeLine(uni)}
            </span>
            <a href={map.open} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              Open in OpenStreetMap
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
            </a>
          </div>
        </div>
      )}
      {loading && uni.qid && (
        <div className={cn("grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr))]", map && "mt-4")} aria-hidden>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="aspect-[4/3] animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      )}
      {buildings && (
        <ul className={cn("grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr))]", map && "mt-4")}>
          {buildings.map((b) => (
            <li key={b.qid}>
              <a
                href={b.page}
                target="_blank"
                rel="noreferrer"
                className="group relative isolate block aspect-[4/3] overflow-hidden rounded-lg bg-[#14203d] outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <img
                  src={b.thumb}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 -z-10 h-full w-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.04]"
                />
                <span className="absolute inset-0 -z-10 bg-[rgba(5,11,26,0.34)] transition-colors group-hover:bg-[rgba(5,11,26,0.24)]" aria-hidden />
                <span className="absolute inset-x-0 bottom-0 p-3 font-display text-[14px] font-semibold leading-tight text-white [text-shadow:0_1px_3px_rgba(3,9,23,0.7),0_2px_12px_rgba(3,9,23,0.45)]">
                  <span className="line-clamp-2">{b.name}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Requirements({ uni, site, baseline }: { uni: Uni; site: string | null; baseline: ReturnType<typeof entryBaseline> }) {
  const rows: { label: string; value: ReactNode }[] = [];
  if (baseline) {
    rows.push({ label: "How to apply", value: baseline.apply });
    rows.push({ label: "Qualification", value: baseline.qualification });
    if (baseline.tests) rows.push({ label: "Tests", value: baseline.tests });
    rows.push({ label: "Language", value: baseline.language });
    for (const m of baseline.more ?? []) rows.push({ label: "Also", value: m });
  }
  if (uni.admitRate !== undefined) rows.push({ label: "Admission rate", value: `${formatRate(uni.admitRate)} of applicants admitted, the most recent figure on Wikidata.` });

  return (
    <section aria-labelledby="requirements">
      <SectionHead note={baseline ? `The baseline in ${countryInText(uni.country)}` : undefined}>
        <span id="requirements">Entry requirements</span>
      </SectionHead>
      {rows.length > 0 && (
        <dl className="divide-y divide-border border-b border-border">
          {rows.map((r, i) => (
            <div key={i} className="grid gap-1 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6">
              <dt className="text-[13px] font-semibold text-foreground">{r.label}</dt>
              <dd className="max-w-[70ch] text-[14.5px] leading-relaxed text-foreground/85">{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className={cn("max-w-[70ch] text-[14px] leading-relaxed text-muted-foreground", rows.length > 0 && "mt-4")}>
        {baseline
          ? `These are the minimums of the system in ${countryInText(uni.country)}. ${uni.name} sets its own grades, subjects and deadlines for each programme on top of them.`
          : `${uni.name} sets its own entry requirements for each programme.`}{" "}
        {site ? (
          <>
            The full requirements are on{" "}
            <a href={site} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
              {uni.domain}
            </a>
            .
          </>
        ) : null}
      </p>
    </section>
  );
}

/* ----------------------------------------------------------------- helpers */

function mapUrl([lat, lon]: [number, number]) {
  const dLat = 0.012;
  const dLon = 0.02;
  const bbox = [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((n) => n.toFixed(5)).join(",");
  return {
    embed: `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lon}`,
    open: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}`,
  };
}

function Glance({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-foreground">{children}</dd>
    </div>
  );
}

function Missing({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <div className="px-4 py-20 sm:px-6 xl:px-8">
      <p className="font-display text-2xl font-semibold text-foreground">{title}</p>
      <p className="mt-1 text-[14.5px] text-muted-foreground">{body}</p>
      <div className="mt-5">{children}</div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="h-[min(68svh,40rem)] animate-pulse bg-muted" />
      <div className="grid grid-cols-2 border-b border-border sm:grid-cols-3 [@media(min-width:1100px)]:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="space-y-2 border-r border-border px-6 py-4">
            <div className="h-3 w-16 animate-pulse rounded bg-muted" />
            <div className="h-6 w-24 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
