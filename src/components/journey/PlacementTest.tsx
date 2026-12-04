import { useState, useMemo, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AlertCircle, Gauge, X, ArrowRight, ArrowLeft, Check, GraduationCap, Rocket, Trophy, Users, Award, Loader2 } from "lucide-react";
import {
  PlacementAnswers, placeUserAtLevel, getLevelById,
  type LevelId, type Tier, type YesNoNA,
} from "@/lib/journeyLevels";
import { useUsage } from "@/contexts/UsageContext";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grade: string;
  overallScore: number;
  onPlace: (level: number) => void;
}

// ── Question schema ──────────────────────────────────────────────────────
type Opt<V extends string | number> = { value: V; label: string; helper?: string };

type Question =
  | { key: keyof PlacementAnswers; type: "select"; q: string; sub: string; options: Opt<string>[] }
  | { key: keyof PlacementAnswers; type: "number_select"; q: string; sub: string; options: Opt<number>[] };

interface Section {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  intro: string;
  questions: Question[];
}

// Tier options reused for several questions
const tierOpts: Opt<Tier>[] = [
  { value: "none",          label: "None / not yet" },
  { value: "school",        label: "School level" },
  { value: "district",      label: "District / city level" },
  { value: "state",         label: "State / regional level" },
  { value: "national",      label: "National level" },
  { value: "international", label: "International level" },
];

const yesNoNa: Opt<YesNoNA>[] = [
  { value: "yes", label: "Yes" },
  { value: "no",  label: "No" },
  { value: "na",  label: "Not applicable" },
];

const SECTIONS: Section[] = [
  {
    id: "academics",
    title: "Academics",
    icon: GraduationCap,
    intro: "Your coursework load, GPA, test progress, math rigor, and study habits. We use this to gauge how strong your academic foundation is right now — pick 'Not applicable' only when your curriculum genuinely doesn't map to the option (e.g. no GPA system, no SAT in your country).",
    questions: [
      {
        key: "apIbCount", type: "number_select",
        q: "How many AP / IB HL / A-Level / Honours-equivalent subjects are you currently enrolled in?",
        sub: "Count courses considered the most rigorous track at your school this academic year.",
        options: [
          { value: 0, label: "0" }, { value: 1, label: "1" }, { value: 2, label: "2" },
          { value: 3, label: "3" }, { value: 4, label: "4" }, { value: 5, label: "5+" },
        ],
      },
      {
        key: "gpaTier", type: "select",
        q: "Which GPA range best describes you on an unweighted 4.0 scale?",
        sub: "Convert percentages roughly: 90%+ ≈ 3.8+, 80–89% ≈ 3.5–3.8, 70–79% ≈ 3.0–3.5.",
        options: [
          { value: "below_3",     label: "Below 3.0 (under 75%)" },
          { value: "3_to_3_5",    label: "3.0 – 3.5 (75–84%)" },
          { value: "3_5_to_3_8",  label: "3.5 – 3.8 (85–89%)" },
          { value: "3_8_plus",    label: "3.8 + (90%+)" },
          { value: "na",          label: "Not applicable to my system" },
        ],
      },
      {
        key: "mathRigor", type: "select",
        q: "What's the highest math course you're currently in or have completed?",
        sub: "We weight math rigor heavily because every quantitative major (CS, engineering, econ, finance, sciences) screens on it first.",
        options: [
          { value: "none",          label: "Below the school standard" },
          { value: "standard",      label: "Standard / regular math track" },
          { value: "honors",        label: "Honours / accelerated math" },
          { value: "ap_ib_hl",      label: "AP Calc AB or IB HL Math or A-Level Maths" },
          { value: "beyond_calc",   label: "Beyond Calc BC / Further Maths / Multivariable" },
        ],
      },
      {
        key: "testReadiness", type: "select",
        q: "Where are you with standardised tests (SAT / ACT / equivalent)?",
        sub: "If your country/system doesn't use SAT/ACT, choose 'Not applicable'.",
        options: [
          { value: "none",              label: "Not taken / not started" },
          { value: "prep_started",      label: "Started preparing — no score yet" },
          { value: "mock_strong",       label: "Mock score is strong (SAT 1400+ / ACT 31+)" },
          { value: "official_strong",   label: "Official score is strong (SAT 1400+ / ACT 31+)" },
          { value: "na",                label: "Not applicable to my system" },
        ],
      },
      {
        key: "studyHoursWeek", type: "select",
        q: "Outside of school assignments, how many hours a week do you study or build skills for your intended major?",
        sub: "Honest self-reporting only — averaged across the past 4 weeks.",
        options: [
          { value: "lt2",      label: "Less than 2 hours" },
          { value: "2_5",      label: "2 – 5 hours" },
          { value: "5_10",     label: "5 – 10 hours" },
          { value: "10_plus",  label: "More than 10 hours" },
        ],
      },
      {
        key: "subjectMastery", type: "select",
        q: "Are you in the top 10% of your year in at least one subject relevant to your intended major?",
        sub: "Use class rank, teacher's verbal confirmation, or external test percentile.",
        options: yesNoNa as Opt<string>[],
      },
      {
        key: "selfStudyHabit", type: "select",
        q: "Do you regularly learn beyond the school syllabus on your own initiative?",
        sub: "Online courses (Coursera, MIT OCW), technical books, research papers, side projects.",
        options: yesNoNa as Opt<string>[],
      },
    ],
  },
  {
    id: "projects",
    title: "Activities & Projects",
    icon: Rocket,
    intro: "Self-initiated work that exists outside the classroom — apps, articles, performances, products, portfolios. We're measuring real shipped output, audience reach, and the sustained effort behind it.",
    questions: [
      {
        key: "shippedProjectTier", type: "select",
        q: "What's the highest level a personal project of yours has reached?",
        sub: "'Reach' = where the work was shown, used, distributed, or recognised — not just where it was made.",
        options: tierOpts as Opt<string>[],
      },
      {
        key: "projectAudience", type: "select",
        q: "How many real people have actually used, read, or interacted with your work?",
        sub: "Real users, readers, listeners, or viewers — not just classmates required to look.",
        options: [
          { value: "none",     label: "None yet" },
          { value: "lt10",     label: "Under 10" },
          { value: "10_100",   label: "10 – 100" },
          { value: "100_1k",   label: "100 – 1,000" },
          { value: "1k_plus",  label: "1,000 +" },
        ],
      },
      {
        key: "publicArtifact", type: "select",
        q: "Is there a public artefact a stranger could open right now?",
        sub: "Live GitHub repo, deployed website, app store listing, PDF on the web, portfolio site, published video.",
        options: yesNoNa as Opt<string>[],
      },
      {
        key: "consistencyMonths", type: "select",
        q: "What's the longest you've sustained one single project or activity continuously?",
        sub: "Continuous engagement — not one weekend hackathon, not a 2-week summer course.",
        options: [
          { value: "lt3",      label: "Less than 3 months" },
          { value: "3_6",      label: "3 – 6 months" },
          { value: "6_12",     label: "6 – 12 months" },
          { value: "12_plus",  label: "More than 12 months" },
        ],
      },
      {
        key: "portfolioDepth", type: "select",
        q: "How many distinct shipped projects / works are in your public portfolio today?",
        sub: "Each one finished enough that you'd link it on a CV.",
        options: [
          { value: "none",        label: "None" },
          { value: "one",         label: "1" },
          { value: "two_three",   label: "2 – 3" },
          { value: "four_plus",   label: "4 or more" },
        ],
      },
      {
        key: "certCount", type: "select",
        q: "How many structured online courses have you completed with a verifiable certificate?",
        sub: "Coursera, edX, Udacity Nanodegree, Google certs, CS50 — anything with a final assessment.",
        options: [
          { value: "none",        label: "None" },
          { value: "one",         label: "1" },
          { value: "two_three",   label: "2 – 3" },
          { value: "four_plus",   label: "4 or more" },
        ],
      },
      {
        key: "publishedExternally", type: "select",
        q: "Has any of your work been featured externally by someone other than you?",
        sub: "Press article, journal, app store feature, conference selection, magazine, podcast guest spot.",
        options: yesNoNa as Opt<string>[],
      },
    ],
  },
  {
    id: "competitions",
    title: "Competitions",
    icon: Trophy,
    intro: "Olympiads, debate, hackathons, robotics, MUN, business case competitions, sports, performing arts — anything externally judged. We weight competition depth + repeated participation, not just one-off entries.",
    questions: [
      {
        key: "competitionTier", type: "select",
        q: "What's the highest level competition you've entered?",
        sub: "School-only round through international final.",
        options: tierOpts as Opt<string>[],
      },
      {
        key: "competitionResult", type: "select",
        q: "What's your best result at any level you competed at?",
        sub: "Be precise: top-50% honourable mention is different from top-10 / finalist.",
        options: [
          { value: "none",          label: "Haven't competed yet" },
          { value: "participated",  label: "Participated, no placement" },
          { value: "top50",         label: "Top 50% / honourable mention" },
          { value: "top10",         label: "Top 10 / finalist" },
          { value: "winner",        label: "Winner / 1st – 3rd place" },
        ],
      },
      {
        key: "competitionFrequency", type: "select",
        q: "How often do you enter competitions?",
        sub: "Across your full high-school career.",
        options: [
          { value: "none",     label: "Never" },
          { value: "one",      label: "Once" },
          { value: "few",      label: "A few times total" },
          { value: "regular",  label: "Regularly (multiple per year)" },
        ],
      },
      {
        key: "yearsCompeting", type: "select",
        q: "Across how many years have you been competing in your strongest competition track?",
        sub: "Consistency over time signals real commitment to admissions.",
        options: [
          { value: "none",     label: "Not yet competing" },
          { value: "lt1",      label: "Less than 1 year" },
          { value: "1_2",      label: "1 – 2 years" },
          { value: "3_plus",   label: "3+ years" },
        ],
      },
      {
        key: "competitionDomain", type: "select",
        q: "Do your strongest competitions directly align with your intended major?",
        sub: "E.g. CS major + ICPC/hackathons. Pure debate without a CS link wouldn't count for CS.",
        options: yesNoNa as Opt<string>[],
      },
      {
        key: "teamCompetition", type: "select",
        q: "Have you competed as part of a team where roles were divided?",
        sub: "Robotics team, debate squad, business case team, Model UN delegation, sports team.",
        options: yesNoNa as Opt<string>[],
      },
      {
        key: "qualifiedForNext", type: "select",
        q: "Have you ever qualified from one round to a higher one?",
        sub: "Regional → national, national → international, qualifying selection → finals.",
        options: yesNoNa as Opt<string>[],
      },
    ],
  },
  {
    id: "leadership",
    title: "Leadership & Impact",
    icon: Users,
    intro: "Roles where other people depended on you and a measurable result came out of it. We separate titular roles from real leadership by measuring team size, tenure, and quantified outcomes.",
    questions: [
      {
        key: "leadershipTier", type: "select",
        q: "What's the highest level you've held a real leadership role at?",
        sub: "Class group through national-level organisation.",
        options: tierOpts as Opt<string>[],
      },
      {
        key: "teamSizeLed", type: "select",
        q: "What's the largest team you've actually led — where people reported to you?",
        sub: "Direct decision authority, not just being in a big group.",
        options: [
          { value: "none",     label: "Haven't led a team" },
          { value: "lt5",      label: "Under 5 people" },
          { value: "5_15",     label: "5 – 15 people" },
          { value: "15_50",    label: "15 – 50 people" },
          { value: "50_plus",  label: "50 + people" },
        ],
      },
      {
        key: "leadershipDurationMonths", type: "select",
        q: "How long have you held your most significant leadership role continuously?",
        sub: "Single continuous tenure in one role.",
        options: [
          { value: "lt3",      label: "Less than 3 months" },
          { value: "3_6",      label: "3 – 6 months" },
          { value: "6_12",     label: "6 – 12 months" },
          { value: "12_plus",  label: "More than 12 months" },
        ],
      },
      {
        key: "collaboratorsManaged", type: "select",
        q: "How many people do you currently work with on a recurring basis on your initiatives?",
        sub: "Active collaborators / direct reports / committee members who depend on your coordination.",
        options: [
          { value: "none",      label: "None — I work alone" },
          { value: "1_2",       label: "1 – 2 people" },
          { value: "3_5",       label: "3 – 5 people" },
          { value: "6_plus",    label: "6 or more" },
        ],
      },
      {
        key: "measurableOutcome", type: "select",
        q: "Did your leadership produce a documented outcome (event ran, members recruited, money raised)?",
        sub: "Anything you can prove with numbers, attendance, or photos.",
        options: yesNoNa as Opt<string>[],
      },
      {
        key: "numericOutcome", type: "select",
        q: "Can you state that outcome as a specific number (e.g. 'raised $4,200' or '230 attendees')?",
        sub: "Quantified outcomes are dramatically stronger admissions signal than qualitative ones.",
        options: yesNoNa as Opt<string>[],
      },
      {
        key: "startedSomething", type: "select",
        q: "Have you personally founded a club, project, or initiative from scratch?",
        sub: "You built it from zero — not just inherited an existing role.",
        options: yesNoNa as Opt<string>[],
      },
    ],
  },
  {
    id: "research",
    title: "Research, Internships & Recognition",
    icon: Award,
    intro: "Mentored research work, real internships, professional network, and external validation. These are the strongest single signals at the elite tier — even one of them dramatically raises placement.",
    questions: [
      {
        key: "researchTier", type: "select",
        q: "Have you done any research, mentored or independent?",
        sub: "Literature reviews count, but professor-mentored or published work weighs far more.",
        options: [
          { value: "none",                 label: "None" },
          { value: "self_study",           label: "Self-study / literature review only" },
          { value: "school_mentor",        label: "Mentored by a school teacher" },
          { value: "professor_mentored",   label: "Mentored by a professor / industry researcher" },
          { value: "published",            label: "Published a paper / poster / preprint" },
        ],
      },
      {
        key: "internshipTier", type: "select",
        q: "Have you held an internship in a field relevant to your major?",
        sub: "Even short ones count if they were structured with real deliverables.",
        options: [
          { value: "none",                  label: "None" },
          { value: "shadowing",             label: "Shadowing / observation only" },
          { value: "short",                 label: "Short (< 4 weeks, light deliverables)" },
          { value: "structured_4w_plus",    label: "Structured (4 + weeks with real deliverables)" },
          { value: "paid_or_competitive",   label: "Paid or competitive selection" },
        ],
      },
      {
        key: "recommenderStrength", type: "select",
        q: "Who would write your strongest letter of recommendation today?",
        sub: "Choose the strongest who actually knows your work — not the easiest ask.",
        options: [
          { value: "none",                    label: "No one yet" },
          { value: "teacher",                 label: "A school teacher who knows me well" },
          { value: "mentor_external",         label: "An external mentor or coach" },
          { value: "professor_or_industry",   label: "A university professor or industry leader" },
        ],
      },
      {
        key: "professionalNetwork", type: "select",
        q: "How many real professionals in your intended field are you actively connected with?",
        sub: "LinkedIn connections you've had a real conversation with — not just accepted requests.",
        options: [
          { value: "none",       label: "None" },
          { value: "1_5",        label: "1 – 5" },
          { value: "6_15",       label: "6 – 15" },
          { value: "16_plus",    label: "16 or more" },
        ],
      },
      {
        key: "publicAudience", type: "select",
        q: "Do you maintain a public following on any platform tied to your major (newsletter, LinkedIn, GitHub, YouTube)?",
        sub: "Followers / subscribers / readers tied to your professional work — not personal social media.",
        options: [
          { value: "none",       label: "None / not yet public" },
          { value: "lt100",      label: "Under 100 followers" },
          { value: "100_1k",     label: "100 – 1,000 followers" },
          { value: "1k_plus",    label: "1,000+ followers" },
        ],
      },
      {
        key: "externalRecognition", type: "select",
        q: "Have you received any external recognition?",
        sub: "Award, scholarship, press mention, professional certification, ranking, prize.",
        options: yesNoNa as Opt<string>[],
      },
      {
        key: "reachedNationalOrIntl", type: "select",
        q: "Has any work or activity of yours reached national or international level?",
        sub: "Across any pillar — competitions, leadership, research, projects, performance.",
        options: yesNoNa as Opt<string>[],
      },
    ],
  },
];

// A type-complete base for scoring only. The test cannot be submitted until
// every question has a real answer, so none of these is ever used as one -
// they used to pre-select an answer on every question, which let a student
// click straight through without reading anything.
const DEFAULTS: PlacementAnswers = {
  apIbCount: 0,
  gpaTier: "na",
  testReadiness: "none",
  subjectMastery: "no",
  selfStudyHabit: "no",
  mathRigor: "standard",
  studyHoursWeek: "lt2",
  shippedProjectTier: "none",
  projectAudience: "none",
  publicArtifact: "no",
  consistencyMonths: "lt3",
  publishedExternally: "no",
  portfolioDepth: "none",
  certCount: "none",
  competitionTier: "none",
  competitionResult: "none",
  competitionFrequency: "none",
  teamCompetition: "no",
  qualifiedForNext: "no",
  competitionDomain: "no",
  yearsCompeting: "none",
  leadershipTier: "none",
  teamSizeLed: "none",
  leadershipDurationMonths: "lt3",
  measurableOutcome: "no",
  startedSomething: "no",
  numericOutcome: "no",
  collaboratorsManaged: "none",
  researchTier: "none",
  internshipTier: "none",
  recommenderStrength: "none",
  externalRecognition: "no",
  reachedNationalOrIntl: "no",
  professionalNetwork: "none",
  publicAudience: "none",
};

const TOTAL_QUESTIONS = SECTIONS.reduce((n, s) => n + s.questions.length, 0);

/** Red asterisk on a required question; screen readers hear "required" instead. */
function RequiredMark() {
  return (
    <>
      {/* The word joiner keeps the asterisk on the line of the word before it. */}
      <span aria-hidden className="ml-1 text-red-600 dark:text-red-400">&#8288;*</span>
      <span className="sr-only"> (required)</span>
    </>
  );
}

export function PlacementTest({ open, onOpenChange, grade, overallScore, onPlace }: Props) {
  const { consumeUsage } = useUsage();
  const [sectionIdx, setSectionIdx] = useState(0);
  const [answers, setAnswers] = useState<Partial<PlacementAnswers>>({});
  // Errors stay hidden until the student tries to leave a section with gaps.
  const [showErrors, setShowErrors] = useState(false);
  const [result, setResult] = useState<LevelId | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const totalSections = SECTIONS.length;
  const section = SECTIONS[sectionIdx];
  const isAnswered = (key: keyof PlacementAnswers) => answers[key] !== undefined;
  const sectionMissing = (i: number) => SECTIONS[i].questions.filter((q) => !isAnswered(q.key));
  const missingHere = section ? sectionMissing(sectionIdx) : [];
  const answeredCount = useMemo(
    () => SECTIONS.reduce((n, s) => n + s.questions.filter((q) => answers[q.key] !== undefined).length, 0),
    [answers],
  );
  const isLastSection = sectionIdx === totalSections - 1;
  const allAnswered = answeredCount === TOTAL_QUESTIONS;

  // Each section starts at its top, not wherever the last one was scrolled to.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [sectionIdx, result]);

  const setAnswer = (key: keyof PlacementAnswers, value: string | number) => {
    setAnswers((prev) => ({ ...prev, [key]: value }));
  };

  const goToSection = (i: number) => {
    setShowErrors(false);
    setSectionIdx(i);
  };

  const reset = () => {
    setSectionIdx(0);
    setAnswers({});
    setShowErrors(false);
    setResult(null);
  };

  const handleClose = (o: boolean) => {
    onOpenChange(o);
    if (!o) setTimeout(reset, 300);
  };

  /** Bring the first unanswered question into view and put focus on its first option. */
  const revealMissing = (key: string) => {
    setShowErrors(true);
    requestAnimationFrame(() => {
      const el = document.getElementById(`placement-q-${key}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.querySelector<HTMLElement>('button[role="radio"]')?.focus({ preventScroll: true });
    });
  };

  const handleSubmit = async () => {
    // Every section, not just this one: nothing is scored on a guess.
    const gap = SECTIONS.findIndex((_, i) => sectionMissing(i).length > 0);
    if (gap !== -1) {
      setSectionIdx(gap);
      setShowErrors(true);
      toast.error(`Answer every question in "${SECTIONS[gap].title}" first.`);
      return;
    }
    setSubmitting(true);
    const ok = await consumeUsage();
    if (!ok) {
      setSubmitting(false);
      toast.error("You have used 100% of your allowance - the placement test needs some left.");
      return;
    }
    const lvl = placeUserAtLevel({ ...DEFAULTS, ...answers }, grade, overallScore);
    setResult(lvl);
    setSubmitting(false);
  };

  const next = () => {
    if (missingHere.length > 0) {
      revealMissing(missingHere[0].key);
      return;
    }
    if (!isLastSection) goToSection(sectionIdx + 1);
    else handleSubmit();
  };

  const prev = () => {
    if (sectionIdx > 0) goToSection(sectionIdx - 1);
  };

  const confirm = () => {
    if (result) {
      onPlace(result);
      handleClose(false);
    }
  };

  const Icon = section?.icon;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      {/* `sm:p-0` as well: the base dialog sets `sm:p-7`, which a plain `p-0`
          does not override, and that padding inset the sticky header and footer.
          The built-in close button is hidden because it sits under the sticky
          header and scrolls away with the questions; the header carries its own. */}
      <DialogContent
        ref={scrollRef}
        className="max-w-3xl max-h-[92dvh] gap-0 overflow-y-auto p-0 sm:p-0 [&>button:last-child]:hidden"
      >
        {/* Sticky header */}
        <div className="sticky top-0 z-10 border-b border-border bg-background/95 px-6 pb-4 pt-6 backdrop-blur sm:px-8">
          <DialogClose className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
            <X className="h-4 w-4" />
            <span className="sr-only">Close</span>
          </DialogClose>
          <DialogHeader className="space-y-1.5 pr-6 text-left">
            <DialogTitle className="flex items-center gap-2 text-xl">
              <Gauge className="h-5 w-5 text-primary" />
              Place me on the journey
            </DialogTitle>
            <DialogDescription>
              {TOTAL_QUESTIONS} questions in {totalSections} sections, about 4 minutes. Counts toward your usage when you submit.
            </DialogDescription>
          </DialogHeader>

          {/* Section tabs: finished ones can be revisited, later ones open in order */}
          {result === null && (
            <ol className="mt-4 grid grid-cols-5 gap-2" aria-label="Sections">
              {SECTIONS.map((s, i) => {
                const done = sectionMissing(i).length === 0;
                const active = i === sectionIdx;
                const reachable = i < sectionIdx;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => reachable && goToSection(i)}
                      disabled={!reachable}
                      aria-current={active ? "step" : undefined}
                      className={`w-full text-left ${reachable ? "cursor-pointer" : "cursor-default"}`}
                    >
                      <span
                        className={`block h-1.5 rounded-full transition-colors ${
                          active ? "bg-primary" : done ? "bg-primary/60" : "bg-muted"
                        }`}
                      />
                      <span
                        className={`mt-1.5 hidden items-center gap-1 truncate text-[10px] font-semibold uppercase tracking-wider sm:flex ${
                          active ? "text-primary" : "text-muted-foreground"
                        }`}
                      >
                        {done && !active && <Check className="h-3 w-3 shrink-0" />}
                        {/* First word of the section title, e.g. "Research" from
                            "Research, Internships & Recognition", with any trailing
                            punctuation dropped. */}
                        {s.title.split(" ")[0].replace(/[,.:;]+$/, "")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <div className="px-6 py-6 sm:px-8">
          <AnimatePresence mode="wait">
            {result === null ? (
              <motion.div
                key={section.id}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.2 }}
                className="space-y-5"
              >
                {/* Section intro */}
                <div className="flex items-start gap-3">
                  {Icon && (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Section {sectionIdx + 1} of {totalSections}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        <span aria-hidden className="text-red-600 dark:text-red-400">*</span> Required
                      </div>
                    </div>
                    <h3 className="text-lg font-bold text-foreground">{section.title}</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{section.intro}</p>
                  </div>
                </div>

                {/* Questions */}
                <div className="space-y-4">
                  {section.questions.map((qq, idx) => {
                    const answered = isAnswered(qq.key);
                    const value = answered ? String(answers[qq.key]) : "";
                    const invalid = showErrors && !answered;
                    const labelId = `placement-q-${qq.key}-label`;
                    return (
                      <div
                        key={qq.key}
                        id={`placement-q-${qq.key}`}
                        className={`scroll-mt-40 rounded-xl border bg-card p-4 transition-colors sm:p-5 ${
                          invalid ? "border-red-400 dark:border-red-500/60" : "border-border"
                        }`}
                      >
                        <p id={labelId} className="text-sm font-semibold leading-snug text-foreground">
                          <span className="mr-1 tabular-nums text-muted-foreground">{idx + 1}.</span>
                          {qq.q}
                          <RequiredMark />
                        </p>
                        {qq.sub && <p className="mt-1 text-xs text-muted-foreground">{qq.sub}</p>}
                        <RadioGroup
                          value={value}
                          onValueChange={(v) =>
                            setAnswer(qq.key, qq.type === "number_select" ? Number(v) : v)
                          }
                          aria-labelledby={labelId}
                          aria-required
                          className="mt-3 grid gap-2 sm:grid-cols-2"
                        >
                          {qq.options.map((opt) => {
                            const id = `${qq.key}-${opt.value}`;
                            const checked = value === String(opt.value);
                            return (
                              <label
                                key={id}
                                htmlFor={id}
                                className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-sm transition-colors ${
                                  checked
                                    ? "border-primary bg-primary/5"
                                    : "border-border hover:border-primary/40 hover:bg-muted/30"
                                }`}
                              >
                                <RadioGroupItem value={String(opt.value)} id={id} className="mt-0.5" />
                                <span className="leading-snug">{opt.label}</span>
                              </label>
                            );
                          })}
                        </RadioGroup>
                        <AnimatePresence initial={false}>
                          {invalid && (
                            <motion.p
                              key="error"
                              role="alert"
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.15 }}
                              className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                            >
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                              Pick an answer to continue.
                            </motion.p>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="result"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="space-y-5 py-6 text-center"
              >
                <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-primary shadow-xl">
                  <span className="text-4xl font-bold text-primary-foreground">{result}</span>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Your placement
                  </div>
                  <h3 className="mt-1 text-2xl font-bold text-foreground sm:text-3xl">
                    Level {result}: {getLevelById(result).name}
                  </h3>
                  <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                    {getLevelById(result).tagline}. We've unlocked everything below. Start where you are, skip what you've already proven.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Sticky footer */}
        <div className="sticky bottom-0 z-10 border-t border-border bg-background/95 px-6 py-4 backdrop-blur sm:px-8">
          {result === null ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-muted-foreground" aria-live="polite">
                {missingHere.length === 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    <Check className="h-3.5 w-3.5 text-primary" />
                    Section complete
                  </span>
                ) : (
                  <span>
                    <span className="tabular-nums">{section.questions.length - missingHere.length}/{section.questions.length}</span> answered in this section
                  </span>
                )}
                <span className="ml-2 tabular-nums text-muted-foreground/80">({answeredCount}/{TOTAL_QUESTIONS} overall)</span>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <Button variant="outline" onClick={prev} disabled={sectionIdx === 0 || submitting} className="gap-2">
                  <ArrowLeft className="h-4 w-4" /> Back
                </Button>
                {/* Never `disabled` for a gap: pressing it early points at the
                    first unanswered question instead of moving on. */}
                <Button
                  onClick={next}
                  disabled={submitting}
                  aria-disabled={missingHere.length > 0 || (isLastSection && !allAnswered) || undefined}
                  className={`gap-2 ${missingHere.length > 0 ? "opacity-60" : ""}`}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isLastSection ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <ArrowRight className="h-4 w-4" />
                  )}
                  {isLastSection ? "Calculate level" : "Next section"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={reset}>Re-take</Button>
              <Button onClick={confirm} className="gap-2">
                Skip ahead to Level {result} <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
