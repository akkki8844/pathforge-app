import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Globe, Mail, MapPin, Phone } from "lucide-react";
import { Seo } from "@/components/Seo";
import { CampusPhoto, UniCard, UniLogo } from "@/components/universities/UniVisuals";
import { Academics, Admissions, Alumni, CampusLife, Costs, Outcomes, Rankings, SectionHead, Students } from "@/components/universities/UniSections";
import { commonsPage, countryInText, formatCount, formatRate, placeLine, useAtlas, type University as Uni } from "@/lib/universityAtlas";
import { formatLargeMoney, formatMoney, formatRank, SOCIAL_LABELS, socialUrl, useUniversityDetails, type UniversityDetails, type UsDetails } from "@/lib/universityDetails";
import { useUniversityExtras, type Building } from "@/lib/universityExtras";
import { entryBaseline } from "@/lib/universityRequirements";
import { ApplyGuide } from "@/components/universities/UniApply";
import { daysUntil, feeLabel, nextDeadline, ROUND_SHORT } from "@/lib/universityApply";
import { nextOwnDeadline, ownApplyRoute } from "@/lib/universityOwnApply";
import { universityFees } from "@/lib/universityFees";
import { safeExternalUrl } from "@/lib/safeUrl";
import { cn } from "@/lib/utils";

/**
 * One university, everything we hold about it on one page.
 *
 * The top is the campus with the name set on it, the way the landing hero is
 * built. Under it, the headline figures in a single row and a bar that jumps
 * to each section. Then the reading, in the order a student researching a
 * school asks: what it is, how it ranks, how hard it is to get in, what it
 * costs, what can be studied there, who studies there, how they do after,
 * what the campus is like, who went there, and the baseline its country sets
 * for entry. Schools everywhere get rankings, faculties and alumni from
 * Wikidata; schools in the United States also get the federal figures.
 *
 * A section with nothing behind it is left out entirely; the page never pads
 * a gap with a guess.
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
  const detailState = useUniversityDetails(uni);
  const details = detailState.status === "ready" ? detailState.details : null;
  const us = details?.us;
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

  // US schools: the federal acceptance rate is newer and better sourced than Wikidata's, so it wins.
  const adm = us?.admissions;
  const fedRate = adm?.applicants && adm.admitted !== undefined ? adm.admitted / adm.applicants : undefined;
  const qs = details?.ranks?.qs;
  const qsLatest = qs?.length && qs[qs.length - 1][0] >= new Date().getFullYear() - 3 ? qs[qs.length - 1] : null;
  const ugrads = us?.students?.undergraduates;
  const students = uni.students ?? (ugrads !== undefined ? ugrads + (us?.students?.graduates ?? 0) : undefined);

  const facts: { label: string; value: string }[] = [];
  if (uni.founded) facts.push({ label: "Founded", value: String(uni.founded) });
  if (students) facts.push({ label: "Students", value: formatCount(students) });
  if (fedRate !== undefined) facts.push({ label: "Acceptance rate", value: formatRate(fedRate) });
  else if (uni.admitRate !== undefined) facts.push({ label: "Admission rate", value: formatRate(uni.admitRate) });
  if (qsLatest) facts.push({ label: `QS World ${qsLatest[0]}`, value: formatRank("qs", qsLatest[1]) });
  const ca = details?.commonApp;
  // Universities off Common App's grid (MIT, the UC campuses, Yale, CUNY) carry their own application details.
  const route = ca ? null : ownApplyRoute(uni.domain);
  const shortDate = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const upcoming = ca ? nextDeadline(ca) : null;
  const ownUpcoming = route ? nextOwnDeadline(route, daysUntil) : null;
  if (upcoming?.date) facts.push({ label: `Next deadline (${ROUND_SHORT[upcoming.key]})`, value: shortDate(upcoming.date) });
  else if (ownUpcoming) facts.push({ label: "Next deadline", value: shortDate(ownUpcoming.date) });
  const fee = feeLabel(ca ? ca.feeUs : route?.feeUs);
  if (fee) facts.push({ label: "Application fee", value: fee });
  if (us?.cost?.netPrice !== undefined) facts.push({ label: "Average net price", value: formatMoney(us.cost.netPrice) });
  if (us?.outcomes?.graduation !== undefined) facts.push({ label: "Graduation rate", value: formatRate(us.outcomes.graduation) });
  if (uni.staff && facts.length < 6) facts.push({ label: "Academic staff", value: formatCount(uni.staff) });
  if (uni.control) facts.push({ label: "Type", value: uni.control === "public" ? "Public" : "Private" });
  if (facts.length < 8) facts.push({ label: "Country", value: uni.country });

  const hasOverview = !!uni.wiki && (!extras.done || !!extras.intro);
  const hasCampus = !!uni.coords || !!us || (!!uni.qid && (!extras.done || !!extras.buildings));
  const hasAlumni = !!uni.qid && (!extras.done || !!extras.alumni);
  const hasAcademics = !!(us?.academics || us?.calendar !== undefined || details?.units?.length);
  const sections = [
    hasOverview && { id: "overview", label: "Overview" },
    { id: "apply", label: "How to apply" },
    details?.ranks && { id: "rankings", label: "Rankings" },
    us?.admissions && { id: "admissions", label: "Admissions" },
    us?.cost && { id: "cost", label: "Cost and aid" },
    hasAcademics && { id: "academics", label: "Academics" },
    us?.students && { id: "students", label: "Students" },
    us?.outcomes && { id: "outcomes", label: "Outcomes" },
    hasCampus && { id: "campus", label: "Campus" },
    hasAlumni && { id: "alumni", label: "Alumni" },
  ].filter(Boolean) as { id: string; label: string }[];

  // Back goes to the shelf the student came from, filters and scroll intact, when there is one.
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/universities"));

  return (
    <>
      <Seo title={uni.name} description={`${uni.name}, ${placeLine(uni)}: rankings, admissions, costs, majors, campus and entry requirements.`} path={`/universities/${uni.key}`} noindex />

      {/* Hero: the campus, with the name on it. */}
      {/* Without a photograph there is nothing to look at up here, so the band is only as tall as the name needs. */}
      <section className={cn("relative isolate flex items-end overflow-hidden bg-[#14203d]", uni.image ? "min-h-[min(62svh,36rem)]" : "min-h-[19rem]")}>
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
                <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[14.5px] text-white/90 [text-shadow:0_1px_3px_rgba(3,9,23,0.6)]">
                  <MapPin className="h-4 w-4 shrink-0" aria-hidden />
                  {placeLine(uni)}
                  {uni.region ? <span className="text-white/70">&middot; {uni.region}</span> : null}
                  {details?.shortName ? <span className="text-white/70">&middot; {details.shortName}</span> : null}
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
        <dl className="-mb-px -mr-px grid [grid-template-columns:repeat(auto-fit,minmax(min(50%,10.5rem),1fr))]">
          {facts.map((f) => (
            <div key={f.label} className="border-b border-r border-border px-4 py-4 sm:px-6 xl:px-8">
              <dt className="text-[11.5px] font-semibold uppercase leading-snug tracking-[0.1em] text-muted-foreground">{f.label}</dt>
              <dd className="mt-1.5 break-words font-display text-[1.45rem] font-semibold leading-tight tabular-nums tracking-[-0.02em] text-foreground">{f.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <SectionNav sections={sections} />

      <div className="grid gap-10 px-4 pb-20 pt-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[minmax(0,1fr)_21rem] xl:gap-12 xl:px-8 2xl:px-10">
        <div className="min-w-0 space-y-16">
          <Overview uni={uni} intro={extras.intro} loading={!extras.done} />
          {detailState.status === "loading" ? (
            <DetailsSkeleton />
          ) : (
            <ApplyGuide uni={uni} site={site} ca={ca} us={us} baseline={baseline} fedRate={fedRate} route={route} auFees={details?.auFees} fees={universityFees(uni.domain)} />
          )}
          {details?.ranks && <Rankings ranks={details.ranks} />}
          {us && <Admissions us={us} />}
          {us && <Costs us={us} uni={uni} />}
          {hasAcademics && <Academics us={us} units={details?.units} />}
          {us && <Students us={us} />}
          {us && <Outcomes us={us} />}
          <Campus uni={uni} buildings={extras.buildings} loading={!extras.done} us={us} />
          <Alumni people={extras.alumni} loading={!!uni.qid && !extras.done} />
        </div>

        <aside className="min-w-0">
          <div className="space-y-7 lg:sticky lg:top-[7.5rem]">
            <div>
              <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">At a glance</h2>
              <dl className="mt-3 divide-y divide-border border-y border-border text-[14px]">
                <Glance label="Location">{placeLine(uni)}</Glance>
                {uni.region && <Glance label="Region">{uni.region}</Glance>}
                {uni.control && <Glance label="Type">{uni.control === "public" ? "Public" : "Private"}</Glance>}
                {details?.head && <Glance label="Led by">{details.head}</Glance>}
                {details?.endowment && (
                  <Glance label="Endowment">
                    {formatLargeMoney(details.endowment.amount, details.endowment.currency)}
                    {details.endowment.year ? <span className="text-muted-foreground"> ({details.endowment.year})</span> : null}
                  </Glance>
                )}
                {details?.parent && <Glance label="Part of">{details.parent}</Glance>}
                {details?.religion && <Glance label="Religion">{details.religion}</Glance>}
                {details?.mascot && <Glance label="Mascot">{details.mascot}</Glance>}
                {details?.colors && <Glance label="Colours">{details.colors.map((c) => c.replace(/^./, (x) => x.toUpperCase())).join(", ")}</Glance>}
                {uni.motto && (
                  <Glance label="Motto">
                    <span className="italic">{uni.motto}</span>
                  </Glance>
                )}
              </dl>
            </div>

            <Contact uni={uni} site={site} details={details} />

            {uni.groups.length > 0 && (
              <div>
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
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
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
              {us && (
                <a href={`https://collegescorecard.ed.gov/school/?${us.unitId}`} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
                  College Scorecard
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

/**
 * Jump links to each section, pinned under the app header. The one being read
 * is marked, so on a long page the bar also says where you are.
 */
function SectionNav({ sections }: { sections: { id: string; label: string }[] }) {
  const [active, setActive] = useState(sections[0]?.id);
  const ids = sections.map((s) => s.id).join(",");
  useEffect(() => {
    const els = ids
      .split(",")
      .map((id) => document.getElementById(id))
      .filter(Boolean) as HTMLElement[];
    if (!els.length) return;
    // The current section is the last heading that has passed under the pinned bars.
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = els[0].id;
      for (const el of els) if (el.getBoundingClientRect().top <= 150) current = el.id;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ids]);

  // On a narrow screen the bar scrolls sideways; keep the current section in view.
  const bar = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const ul = bar.current;
    const link = ul?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!ul || !link) return;
    const left = link.offsetLeft - ul.offsetLeft;
    if (left < ul.scrollLeft || left + link.offsetWidth > ul.scrollLeft + ul.clientWidth) ul.scrollTo({ left: left - 12, behavior: "smooth" });
  }, [active]);

  if (sections.length < 3) return null;
  return (
    <nav aria-label="Sections" className="sticky top-16 z-30 border-b border-border bg-background/90 backdrop-blur-md">
      <ul ref={bar} className="flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] sm:px-5 xl:px-7 2xl:px-9 [&::-webkit-scrollbar]:hidden">
        {sections.map((s) => (
          <li key={s.id} className="shrink-0">
            <a
              href={`#${s.id}`}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                setActive(s.id);
              }}
              aria-current={active === s.id ? "true" : undefined}
              className={cn(
                "inline-flex h-8 items-center rounded-md px-3 text-[13px] font-medium transition-colors",
                active === s.id ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Contact({ uni, site, details }: { uni: Uni; site: string | null; details: UniversityDetails | null }) {
  const social = Object.entries(details?.social ?? {}).filter(([, v]) => v) as [keyof typeof SOCIAL_LABELS, string][];
  const phone = details?.phone;
  const email = details?.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email) ? details.email : undefined;
  if (!site && !details?.address && !phone && !email && !social.length) return null;
  return (
    <div>
      <h2 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Contact</h2>
      <ul className="mt-3 space-y-2.5 text-[14px]">
        {details?.address && (
          <li className="flex gap-2.5 text-foreground">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span>{details.address}</span>
          </li>
        )}
        {site && (
          <li className="flex gap-2.5">
            <Globe className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <a href={site} target="_blank" rel="noreferrer" className="min-w-0 break-words text-primary hover:underline">
              {uni.domain}
            </a>
          </li>
        )}
        {phone && (
          <li className="flex gap-2.5">
            <Phone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="text-foreground hover:text-primary hover:underline">
              {phone}
            </a>
          </li>
        )}
        {email && (
          <li className="flex gap-2.5">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <a href={`mailto:${email}`} className="min-w-0 break-all text-foreground hover:text-primary hover:underline">
              {email}
            </a>
          </li>
        )}
      </ul>
      {social.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {social.map(([k, v]) => (
            <li key={k}>
              <a
                href={socialUrl(k, v)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
              >
                {SOCIAL_LABELS[k]}
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- sections */

function Overview({ uni, intro, loading }: { uni: Uni; intro: string[] | null; loading: boolean }) {
  if (!uni.wiki) return null;
  if (!loading && !intro) return null;
  return (
    <section aria-labelledby="overview" className="scroll-mt-32">
      <SectionHead
        id="overview"
        note={
          <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(uni.wiki.replace(/ /g, "_"))}`} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
            From Wikipedia
          </a>
        }
      >
        Overview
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

function Campus({ uni, buildings, loading, us }: { uni: Uni; buildings: Building[] | null; loading: boolean; us?: UsDetails }) {
  const map = uni.coords && mapUrl(uni.coords);
  const waiting = loading && !!uni.qid;
  if (!map && !waiting && !buildings && !us) return null;
  return (
    <section aria-labelledby="campus" className="scroll-mt-32">
      <SectionHead id="campus" note={buildings ? `${buildings.length} ${buildings.length === 1 ? "building" : "buildings"}, photographs from Wikimedia Commons` : undefined}>
        Campus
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
      {waiting && (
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
                  className="absolute inset-0 -z-10 h-full w-full object-cover transition-transform duration-700 ease-entrance group-hover:scale-[1.04]"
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
      {us && <CampusLife us={us} />}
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

function DetailsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading figures">
      <div className="h-7 w-48 animate-pulse rounded bg-muted" />
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))]">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="h-[min(62svh,36rem)] animate-pulse bg-muted" />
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
