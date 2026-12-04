// Inter with optical sizing: the page's face wherever the system one is not SF.
import "@fontsource-variable/inter/opsz.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Pin, PinOff, Save } from "lucide-react";
import { toast } from "sonner";
import { Seo } from "@/components/Seo";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useOutcomesData, type EvidenceState, type OutcomesProfile, type Project } from "@/hooks/useOutcomesData";
import {
  useGitHubRepos,
  repoDuration,
  repoOutcome,
  repoSummary,
  repoTitle,
} from "@/hooks/useGitHubRepos";
import { BannerDialog } from "@/components/outcomes/profile/BannerDialog";
import { useProfileBanner } from "@/hooks/useProfileBanner";
import { LogComposer, type ComposerResult } from "@/components/outcomes/log/LogComposer";
import { TopCard } from "@/components/outcomes/profile/TopCard";
import { Suggestions, type Suggestion } from "@/components/outcomes/profile/Suggestions";
import { CommonAppCard, SectionNav } from "@/components/outcomes/profile/RailCards";
import { ProfileSection } from "@/components/outcomes/profile/ProfileSection";
import { FeaturedCard } from "@/components/outcomes/profile/FeaturedCard";
import { TimelineCard } from "@/components/outcomes/profile/TimelineCard";
import { DetailsDialog } from "@/components/outcomes/profile/DetailsDialog";
import { CardHeading, EntryLogo, ProfileCard } from "@/components/outcomes/profile/parts";
import { KindMark } from "@/components/outcomes/record/KindMark";
import { avatarChoice } from "@/lib/avatars";
import { cn } from "@/lib/utils";
import { listEntries, num, str, type HostKey, type LoggedEntry, type RecordKind } from "@/lib/outcomesRecord";
import {
  commonAppOf,
  currentOf,
  entriesIn,
  factsOf,
  headlineOf,
  PROFILE_SECTIONS,
  sectionOf,
  timelineOf,
  type SectionId,
} from "@/lib/outcomesProfile";
import { ImportLinkedInModal } from "@/components/ImportLinkedInModal";
import { PageSkeleton } from "@/components/PageSkeletons";

/**
 * Outcomes: the student's record of everything they have done, set out as a
 * LinkedIn profile, because that is the page students already know how to
 * read and keep up.
 *
 * The top card (cover, picture, name, a headline from what they do now, their
 * details, the current organisation and school with logos, and the actions),
 * "Suggested for you" (private next steps, one at a time), Featured, then one
 * card per section with each organisation's logo found from its name, and the
 * timeline. Beside it, how the record fits the Common App's lists and the
 * sections on the page.
 *
 * Storage is unchanged: entries are the same jsonb lists on `outcomes_data`,
 * so the resume, the Advisor, the admissions estimate and the teacher views
 * read them exactly as before. `outcomesProfile` only arranges them; an entry
 * may also carry `orgDomain`, the website of an organisation picked from the
 * suggestions, which only the logo reads.
 */

export default function Outcomes() {
  const reduced = useReducedMotion();
  const navigate = useNavigate();
  const { user, profile: account, onboardingData } = useAuth();
  const { profile, loading, saving, updateProfile, reload } = useOutcomesData();
  const { banner, setBanner } = useProfileBanner();
  const [bannerOpen, setBannerOpen] = useState(false);

  /*
   * Repositories from a GitHub account connected in the Pathforge desktop app,
   * merged in silently as project entries. Connecting is exclusive to the
   * desktop app, so reading what it already stored is all this page does.
   */
  const { repos: githubRepos, connected: githubConnected, loading: githubLoading } = useGitHubRepos();
  const [githubMerged, setGithubMerged] = useState(false);

  const [linkedinOpen, setLinkedinOpen] = useState(false);
  const [linkedinLoading, setLinkedinLoading] = useState(false);

  const [composer, setComposer] = useState<{
    open: boolean;
    entry: LoggedEntry | null;
    startKind: RecordKind;
  }>({ open: false, entry: null, startKind: "activity" });
  const [pendingDelete, setPendingDelete] = useState<LoggedEntry | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [featureOpen, setFeatureOpen] = useState(false);

  const update = useCallback(
    (updater: (prev: OutcomesProfile) => OutcomesProfile) => updateProfile(updater),
    [updateProfile]
  );

  const importGithubRepos = useCallback(
    (list: typeof githubRepos) => {
      if (!list.length) return;
      update((prev) => {
        const existing = new Set(
          prev.projects.map((p) => (p.link || "").trim().toLowerCase()).filter(Boolean)
        );
        const fresh = list
          .filter((r) => !existing.has(r.url.toLowerCase()))
          .map<Project>((r) => ({
            id: `gh-${r.id}`,
            title: repoTitle(r),
            description: repoSummary(r),
            duration: repoDuration(r),
            outcome: repoOutcome(r),
            link: r.url,
            evidenceState: "evidence_submitted" as EvidenceState,
          }));
        if (!fresh.length) return prev;
        return { ...prev, projects: [...prev.projects, ...fresh] };
      });
    },
    [update]
  );

  useEffect(() => {
    if (githubMerged || loading || githubLoading || !githubConnected || !githubRepos.length) return;
    setGithubMerged(true);
    importGithubRepos(githubRepos);
  }, [githubMerged, loading, githubLoading, githubConnected, githubRepos, importGithubRepos]);

  /*
   * `linkedin-extract` writes into `outcomes_data` itself under the service
   * role, so there is nothing to merge client-side: re-read the row when the
   * modal reports it finished. The spinner runs across that re-read.
   */
  const onLinkedInImported = useCallback(async () => {
    setLinkedinLoading(true);
    try {
      await reload();
      toast.success("Imported from LinkedIn");
    } finally {
      setLinkedinLoading(false);
    }
  }, [reload]);

  // -- What the record shows ----------------------------------------------
  const entries = useMemo(() => listEntries(profile), [profile]);

  const sections = useMemo(
    () =>
      PROFILE_SECTIONS.map((section) => ({ section, entries: entriesIn(section, entries) })).filter(
        (s) => s.entries.length > 0
      ),
    [entries]
  );

  const counts = useMemo(
    () =>
      Object.fromEntries(
        PROFILE_SECTIONS.map((s) => [s.id, entriesIn(s, entries).length])
      ) as Record<SectionId, number>,
    [entries]
  );

  const timeline = useMemo(() => timelineOf(entries), [entries]);

  const stats = useMemo(() => {
    const starts = entries
      .map((e) => /^(\d{4})-/.exec(str(e.row, "startDate"))?.[1])
      .filter(Boolean)
      .map(Number);
    const years = [...entries.map((e) => e.year).filter((y): y is number => y !== null), ...starts];
    return {
      entries: entries.length,
      since: years.length ? Math.min(...years) : null,
      hours: entries.reduce((n, e) => n + (e.spec.id === "service" ? num(e.row, "hours") : 0), 0),
      verified: entries.filter((e) => str(e.row, "evidenceState") === "verified").length,
    };
  }, [entries]);

  const featured = useMemo(() => entries.filter((e) => e.row.featured === true), [entries]);
  const [current] = useMemo(() => currentOf(entries, 1), [entries]);
  const slots = useMemo(() => commonAppOf(entries), [entries]);
  const headline = useMemo(() => headlineOf(entries), [entries]);

  const name = account?.full_name?.trim() || user?.email?.split("@")[0] || "Your record";
  const seed = user?.id ?? "guest";

  // -- Writing --------------------------------------------------------------
  const openNew = useCallback((startKind: RecordKind = "activity") => {
    setComposer({ open: true, entry: null, startKind });
  }, []);

  const openEdit = useCallback((entry: LoggedEntry) => {
    setComposer({ open: true, entry, startKind: entry.spec.id });
  }, []);

  const closeComposer = useCallback(() => {
    setComposer((c) => ({ ...c, open: false }));
  }, []);

  const flash = useCallback((id: string) => {
    setFreshId(id);
    window.setTimeout(() => setFreshId((cur) => (cur === id ? null : cur)), 2600);
  }, []);

  /** Bring an entry into view and light it up; a folded section opens for it. */
  const jumpTo = useCallback((entry: LoggedEntry) => flash(entry.id), [flash]);

  const jumpToId = useCallback(
    (id: string) => {
      const entry = entries.find((e) => e.id === id);
      if (entry) jumpTo(entry);
    },
    [entries, jumpTo]
  );

  /** Scroll to a section's card. */
  const openSection = useCallback((id: SectionId) => {
    const el = document.getElementById(`section-${id}`);
    if (!el) return;
    const reducedNow = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "start", behavior: reducedNow ? "auto" : "smooth" });
  }, []);

  /*
   * The record's lists are seven different interfaces and the kind table
   * handles them by spec, so rows are written through one indexable shape. The
   * casts are that seam and nothing else.
   */
  const patchEntry = useCallback(
    (host: HostKey, id: string, patch: Record<string, unknown>) =>
      update((p) => ({
        ...p,
        [host]: ((p[host] as unknown as { id: string }[]) ?? []).map((i) =>
          i.id === id ? { ...i, ...patch } : i
        ),
      })),
    [update]
  );

  const save = useCallback(
    ({ spec, id, row, isNew }: ComposerResult) => {
      if (isNew) {
        update((p) => ({ ...p, [spec.host]: [...((p[spec.host] as unknown[]) ?? []), row] }));
        toast.success(`Added to ${sectionOf(spec.id).title}`);
      } else {
        patchEntry(spec.host, id, row);
        toast.success("Saved");
      }
      closeComposer();
      // The sheet locks page scroll until it has slid away, so the jump to the
      // saved entry waits for it to finish.
      window.setTimeout(() => flash(id), 520);
    },
    [update, patchEntry, flash, closeComposer]
  );

  const toggleFeatured = useCallback(
    (entry: LoggedEntry) => {
      const on = entry.row.featured !== true;
      patchEntry(entry.host, entry.id, { featured: on });
      toast.success(on ? "Added to Featured" : "Removed from Featured");
    },
    [patchEntry]
  );

  const confirmDelete = useCallback(() => {
    const target = pendingDelete;
    if (!target) return;
    update((p) => ({
      ...p,
      [target.host]: ((p[target.host] as unknown as { id: string }[]) ?? []).filter(
        (i) => i.id !== target.id
      ),
    }));
    setPendingDelete(null);
    toast.success("Removed from your record");
  }, [pendingDelete, update]);

  if (loading) {
    return <PageSkeleton kind="profile" label="Loading your record" />;
  }

  const empty = entries.length === 0;
  const picked = avatarChoice(account?.avatar_url, seed);
  const facts = factsOf(profile);
  const school = onboardingData?.high_school_name?.trim() || null;

  const steps: Suggestion[] = [
    {
      id: "experience",
      title: counts.experience ? "Add 3 activities or roles" : "Add your first activity or role",
      body: `${Math.min(counts.experience, 3)} of 3 so far. Clubs, teams, jobs: anything you show up for. Each one gets its organisation's logo.`,
      action: "Add activity",
      done: counts.experience >= 3,
      onDo: () => openNew("activity"),
    },
    {
      id: "details",
      title: "Add your grade and goals",
      body: "Your grade, the colleges you are aiming for and any test score, shown under your name.",
      action: "Add details",
      done: facts.length > 0,
      onDo: () => setDetailsOpen(true),
    },
    {
      id: "project",
      title: "Add a project",
      body: "Something you made or ran on your own: an app, a fundraiser, a website, a study.",
      action: "Add project",
      done: counts.projects > 0,
      onDo: () => openNew("project"),
    },
    {
      id: "honor",
      title: "Add an honor or award",
      body: "A prize, a scholarship or a competition result, at any level.",
      action: "Add award",
      done: counts.honors > 0,
      onDo: () => openNew("award"),
    },
    {
      id: "hours",
      title: "Log volunteer hours",
      body: "Time you gave to a cause, with the hours. Colleges ask for them.",
      action: "Add volunteering",
      done: stats.hours > 0,
      onDo: () => openNew("service"),
    },
    {
      id: "feature",
      title: "Feature your best work",
      body: "Pin the entries you are proudest of near the top of your profile.",
      action: "Choose entries",
      done: featured.length > 0 || empty,
      onDo: () => setFeatureOpen(true),
    },
    {
      id: "picture",
      title: "Add a profile picture",
      body: "A photo or an avatar, so people you chat with know it is you. It is set in Settings.",
      action: "Open Settings",
      done: picked.kind !== "letters",
      onDo: () => navigate("/profile"),
    },
  ];

  return (
    <>
      <Seo
        title="Outcomes"
        description="Your record of everything you have done: experience, projects, awards, volunteering and more."
        path="/outcomes"
      />

      {/* `data-record` scopes this page's type; see index.css. */}
      <div data-record className="min-h-svh bg-background text-foreground">
        <AnimatePresence>
          {saving && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="fixed right-4 top-20 z-50 flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 shadow-sm"
            >
              <Save className="h-3.5 w-3.5" />
              <span className="text-[13px] font-medium text-muted-foreground">Saving</span>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="pad-safe-x pad-safe-bottom mx-auto grid w-full max-w-[1128px] items-start gap-2 pb-28 sm:gap-4 sm:px-6 sm:pt-6 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-6">
          <main className="flex min-w-0 flex-col gap-2 sm:gap-4">
            <TopCard
              name={name}
              avatarStored={account?.avatar_url}
              seed={seed}
              headline={headline}
              facts={facts}
              school={school}
              current={current ?? null}
              entries={stats.entries}
              since={stats.since}
              banner={banner}
              onEditBanner={() => setBannerOpen(true)}
              onEditDetails={() => setDetailsOpen(true)}
              onAdd={openNew}
              onImportLinkedIn={() => setLinkedinOpen(true)}
              linkedinLoading={linkedinLoading}
              onJump={jumpTo}
            />

            <Suggestions steps={steps} />

            {empty ? (
              <EmptyRecord onAdd={openNew} />
            ) : (
              <>
                {featured.length > 0 && <FeaturedCard entries={featured} onJump={jumpToId} />}
                {sections.map(({ section, entries: list }) => (
                  <ProfileSection
                    key={section.id}
                    section={section}
                    entries={list}
                    freshId={freshId}
                    onAdd={openNew}
                    onEdit={openEdit}
                    onDelete={setPendingDelete}
                    onToggleFeatured={toggleFeatured}
                  />
                ))}
                {timeline && <TimelineCard timeline={timeline} onJump={jumpToId} />}
              </>
            )}
          </main>

          <aside className="flex flex-col gap-2 sm:gap-4" aria-label="About this profile">
            <CommonAppCard activities={slots.activities} honors={slots.honors} />
            <SectionNav counts={counts} onOpen={openSection} />
          </aside>
        </div>
      </div>

      <BannerDialog
        open={bannerOpen}
        onOpenChange={setBannerOpen}
        value={banner}
        onChange={setBanner}
        userId={seed}
      />

      <DetailsDialog
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        profile={profile}
        onChange={(patch) => update((p) => ({ ...p, ...patch }))}
      />

      <Sheet open={composer.open} onOpenChange={(o) => !o && closeComposer()}>
        <SheetContent side="right" className="rec-scope flex w-full flex-col gap-0 p-0 sm:max-w-lg">
          {composer.open && (
            <LogComposer
              entry={composer.entry}
              startKind={composer.startKind}
              onSave={save}
              onCancel={closeComposer}
              onDelete={
                composer.entry
                  ? () => {
                      const target = composer.entry;
                      closeComposer();
                      setPendingDelete(target);
                    }
                  : undefined
              }
            />
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <AlertDialogContent className="rec-scope">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[22px] font-semibold leading-tight tracking-[-0.02em]">
              Delete this entry?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-[15px]">
              {pendingDelete
                ? `"${str(pendingDelete.row, pendingDelete.spec.titleKey) || pendingDelete.spec.label}" will be removed from your record. This cannot be undone.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={featureOpen} onOpenChange={setFeatureOpen}>
        <DialogContent className="rec-scope gap-0 p-0 sm:max-w-md">
          <DialogHeader className="space-y-1 px-6 pb-3 pt-6 text-left">
            <DialogTitle className="text-[20px] font-semibold">Feature your best work</DialogTitle>
            <DialogDescription className="text-[14px]">
              Featured entries sit near the top of your profile. Pin as many as you like.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[min(60vh,28rem)] border-t border-border">
            <ul className="px-3 py-2">
              {entries.map((entry) => {
                const on = entry.row.featured === true;
                const title = str(entry.row, entry.spec.titleKey).trim() || entry.spec.label;
                return (
                  <li key={entry.id} className="flex items-center gap-3 rounded-md px-3 py-2.5">
                    <EntryLogo entry={entry} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{title}</span>
                      <span className="block truncate text-[13px] text-muted-foreground">{entry.spec.label}</span>
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => toggleFeatured(entry)}
                      aria-pressed={on}
                      className={cn(
                        "h-8 shrink-0 gap-1.5 rounded-full px-3 text-[13px] font-semibold shadow-none",
                        on
                          ? "border-primary bg-primary/[0.08] text-primary hover:bg-primary/[0.12] hover:text-primary"
                          : "border-foreground/40 text-foreground/80",
                      )}
                    >
                      {on ? <PinOff className="!size-3.5" /> : <Pin className="!size-3.5" />}
                      {on ? "Featured" : "Feature"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </ScrollArea>
        </DialogContent>
      </Dialog>

      <ImportLinkedInModal
        open={linkedinOpen}
        onOpenChange={setLinkedinOpen}
        onImported={onLinkedInImported}
      />
    </>
  );
}

/** A profile with nothing on it yet: the sections it will be filed into, each one a way in. */
function EmptyRecord({ onAdd }: { onAdd: (kind: RecordKind) => void }) {
  const reduced = useReducedMotion();
  return (
    <ProfileCard labelledBy="record-empty" className="px-4 py-5 sm:px-6">
      <CardHeading
        id="record-empty"
        title="Build your profile"
        sub="Pick where your first entry goes. You can add more any time."
      />
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {PROFILE_SECTIONS.map((section, i) => (
          <motion.li
            key={section.id}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 30, delay: 0.1 + i * 0.03 }}
          >
            <button
              type="button"
              onClick={() => onAdd(section.kinds[0])}
              className="flex h-full w-full items-start gap-3 rounded-lg border border-border p-3.5 text-left transition-[background-color,border-color] duration-200 hover:border-foreground/25 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <KindMark kind={section.kinds[0]} />
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold leading-tight">{section.title}</span>
                <span className="mt-1 block text-[13px] leading-snug text-muted-foreground">{section.blurb}</span>
              </span>
            </button>
          </motion.li>
        ))}
      </ul>
    </ProfileCard>
  );
}
