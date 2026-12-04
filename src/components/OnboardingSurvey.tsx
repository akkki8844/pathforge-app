import { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, Loader2, GraduationCap, Clock, Compass,
  Heart, X, Search, LogOut, BookOpen, Plus, UserRound, Globe2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDraftPersistence } from '@/hooks/useDraftPersistence';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { majors } from '@/lib/data';
import { collegeMatchesQuery } from '@/lib/colleges';
import { universityNamesFor, useWorldUniversities } from '@/lib/worldUniversities';
import { searchSchools, type School as SchoolType } from '@/lib/schools';
import {
  GPA_SYSTEMS, defaultGpaSystem, type GpaSystem,
  CURRICULA, CURRICULUM_ORDER, curriculaForGrade, getCurriculumConfig,
} from '@/lib/curriculumSubjects';
import { COUNTRIES_TOP_FIRST, COUNTRY_NAMES_TOP_FIRST, canonicalCountry } from '@/lib/countries';
import { searchWorldSchools, useWorldSchools } from '@/lib/worldSchools';
import { CountryCombobox } from '@/components/CountryCombobox';
import { useStepBackNavigation } from '@/hooks/useStepBackNavigation';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import pathforgeLogo from '@/assets/pathforge-logo.webp';
import { AuroraBackdrop } from '@/components/visual/AuroraBackdrop';
import { InviteFriendsPanel } from '@/components/onboarding/InviteFriendsPanel';
import { SubjectSelector, type SelectedSubject } from '@/components/onboarding/SubjectSelector';
import { fadeUp, staggerParent, staggerStep, transition } from '@/lib/motion';

import { CollegeLogo } from "@/components/CollegeLogo";
const grades = ['9th Grade', '10th Grade', '11th Grade', '12th Grade'];
// Every country, the thirty most common first.
const countries = COUNTRY_NAMES_TOP_FIRST;
/** Before the student searches, only the common destinations are shown, not all 250. */
const POPULAR_STUDY_COUNTRIES = 12;
/** Likewise for universities: a short suggested list, then search for the rest. */
const SUGGESTED_UNIVERSITIES = 12;
const weeklyHoursOptions = ['Less than 5 hours', '5-10 hours', '10-15 hours', '15-20 hours', '20+ hours'];
const workTypes = [
  { id: 'long-term', label: 'Long-term projects', description: 'Research, startups, multi-month initiatives' },
  { id: 'competitions', label: 'Competitions', description: 'Olympiads, hackathons, debate tournaments' },
  { id: 'independent', label: 'Independent work', description: 'Self-directed learning and personal projects' },
  { id: 'team-based', label: 'Team-based work', description: 'Clubs, group projects, collaborative efforts' },
];
const constraints = [
  { id: 'time', label: 'Time', description: 'Too many commitments already' },
  { id: 'guidance', label: 'Guidance', description: "Don't know where to start" },
  { id: 'confidence', label: 'Confidence', description: 'Unsure if I can compete' },
  { id: 'resources', label: 'Resources', description: 'Limited access to opportunities' },
];
const majorReasons = [
  { id: 'passion', label: 'Genuine passion for the subject' },
  { id: 'career', label: 'Strong career prospects' },
  { id: 'family', label: 'Family influence or expectations' },
  { id: 'aptitude', label: "I'm naturally good at it" },
  { id: 'exploring', label: 'Still exploring, not fully decided' },
];
const motivations = [
  { id: 'prestige', label: 'Prestige and reputation' },
  { id: 'opportunities', label: 'Better career opportunities' },
  { id: 'education', label: 'Quality of education' },
  { id: 'network', label: 'Alumni network and connections' },
  { id: 'location', label: 'Location and campus life' },
  { id: 'financial', label: 'Financial aid and scholarships' },
];
const fears = [
  { id: 'rejection', label: 'Getting rejected from top choices' },
  { id: 'essays', label: 'Writing compelling essays' },
  { id: 'standing-out', label: 'Not standing out enough' },
  { id: 'time', label: 'Running out of time to prepare' },
  { id: 'competition', label: 'Intense competition from others' },
  { id: 'uncertainty', label: 'Uncertainty about the process' },
];

/**
 * Seven short steps rather than six uneven ones. The old first step asked
 * seven required questions, two of them long scrolling lists, which is what
 * made the survey feel cluttered; each step now holds one topic.
 */
const STEPS = [
  { icon: UserRound, title: 'About you', description: 'Your name, school and year' },
  { icon: GraduationCap, title: 'Academics', description: 'Your programme and grades so far' },
  { icon: BookOpen, title: 'Subjects', description: 'What you study this year' },
  { icon: Globe2, title: "Where you'll apply", description: 'Countries and universities you are aiming for' },
  { icon: Clock, title: 'Work style', description: 'Your time and how you like to work' },
  { icon: Compass, title: 'Direction', description: 'The major you are leaning towards' },
  { icon: Heart, title: 'Mindset', description: 'What drives you and what worries you' },
] as const;

const TOTAL_STEPS = STEPS.length;

/**
 * Bumped whenever the steps are reordered. A saved draft from the six-step
 * survey stored a step index that now points somewhere else, so it is mapped
 * across: foundation, academic context and subjects keep their place, work
 * style, direction and mindset each move down one.
 */
const DRAFT_VERSION = 2;
const V1_STEP_TO_V2 = [0, 1, 2, 4, 5, 6];

interface FormData {
  // Step 0 - About you
  fullName: string;
  highSchoolName: string;
  country: string;             // Country of Residence
  grade: string;
  applicationYear: string;
  // Step 1 - Academics
  curriculum: string;          // a CurriculumKey, e.g. "IB-MYP"
  gpaSystem: GpaSystem;
  gpaValue: string;
  // Step 2 - Subjects
  subjects: SelectedSubject[];
  // Step 3 - Where you'll apply
  studyDestinations: string[]; // Countries student wants to study in (1-3)
  targetUniversities: string[];
  // Step 4 - Work style
  weeklyHoursAvailable: string;
  preferredWorkTypes: string[];
  biggestConstraint: string;
  // Step 5 - Direction
  intendedMajor: string;
  majorConfidence: number;
  openToAdjacentMajors: boolean;
  majorReason: string;
  // Step 6 - Mindset
  primaryMotivation: string;
  biggestFear: string;
}

const gpaSystemOf = (d: FormData) => GPA_SYSTEMS.find((s) => s.value === d.gpaSystem) ?? GPA_SYSTEMS[0];

function gpaError(d: FormData): string | null {
  const s = gpaSystemOf(d);
  if (!d.gpaValue) return 'Enter your current score.';
  const v = parseFloat(d.gpaValue);
  return !isNaN(v) && v >= s.min && v <= s.max ? null : `Enter a score between ${s.min} and ${s.max}.`;
}

/**
 * Every required question, in the order it appears on screen.
 *
 * This list is the single gate: the red asterisks, the "x of y answered"
 * count, the inline errors and the Continue button all read from it, so they
 * can never disagree about what is still missing. `check` returns the message
 * to show under the question, or null once it is answered.
 */
interface Requirement {
  id: string;
  step: number;
  check: (d: FormData) => string | null;
}

const REQUIREMENTS: Requirement[] = [
  { id: 'fullName', step: 0, check: (d) => (d.fullName.trim().length >= 2 ? null : 'Enter your full name.') },
  { id: 'highSchoolName', step: 0, check: (d) => (d.highSchoolName.trim().length >= 2 ? null : 'Enter your high school.') },
  { id: 'country', step: 0, check: (d) => (d.country ? null : 'Pick the country you live in.') },
  { id: 'grade', step: 0, check: (d) => (d.grade ? null : 'Pick your current grade.') },
  { id: 'applicationYear', step: 0, check: (d) => (d.applicationYear ? null : 'Pick the year you will apply.') },
  { id: 'curriculum', step: 1, check: (d) => (d.curriculum ? null : 'Pick your programme.') },
  { id: 'gpa', step: 1, check: gpaError },
  {
    id: 'subjects', step: 2,
    check: (d) => (d.subjects.length >= 2 ? null : `Pick at least 2 subjects (${2 - d.subjects.length} more).`),
  },
  { id: 'studyDestinations', step: 3, check: (d) => (d.studyDestinations.length > 0 ? null : 'Pick at least one country.') },
  { id: 'targetUniversities', step: 3, check: (d) => (d.targetUniversities.length > 0 ? null : 'Pick at least one university.') },
  { id: 'weeklyHoursAvailable', step: 4, check: (d) => (d.weeklyHoursAvailable ? null : 'Pick how much time you have.') },
  { id: 'preferredWorkTypes', step: 4, check: (d) => (d.preferredWorkTypes.length > 0 ? null : 'Pick at least one.') },
  { id: 'biggestConstraint', step: 4, check: (d) => (d.biggestConstraint ? null : 'Pick one.') },
  { id: 'intendedMajor', step: 5, check: (d) => (d.intendedMajor ? null : 'Pick a major.') },
  { id: 'majorReason', step: 5, check: (d) => (d.majorReason ? null : 'Pick one.') },
  { id: 'primaryMotivation', step: 6, check: (d) => (d.primaryMotivation ? null : 'Pick one.') },
  { id: 'biggestFear', step: 6, check: (d) => (d.biggestFear ? null : 'Pick one.') },
];

type Missing = { id: string; message: string };

const missingIn = (step: number, d: FormData): Missing[] =>
  REQUIREMENTS.filter((r) => r.step === step)
    .map((r) => ({ id: r.id, message: r.check(d) }))
    .filter((r): r is Missing => r.message !== null);

const requiredCountIn = (step: number) => REQUIREMENTS.filter((r) => r.step === step).length;

/** The first step with an unanswered required question, or -1 once every one is answered. */
const firstIncompleteStep = (d: FormData) => STEPS.findIndex((_, i) => missingIn(i, d).length > 0);

/**
 * The autumn a student in this grade sends applications: this year for a
 * senior once the school year has started (August on), a year later for each
 * grade below. Only a hint beside the options; the student still picks.
 */
function likelyApplicationYear(grade: string, now = new Date()): string | null {
  const g = parseInt(grade, 10);
  if (!g) return null;
  const schoolYearStart = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  return String(schoolYearStart + (12 - g));
}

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

/**
 * One question: label, a one-line hint, the control, and the error once the
 * student has tried to move on without answering it. Questions are stacked
 * with dividers between them so every step reads as the same simple list.
 */
function Question({
  id, label, hint, required = false, error, aside, htmlFor, children,
}: {
  id: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  required?: boolean;
  error?: string | null;
  aside?: React.ReactNode;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  const labelId = `q-${id}-label`;
  return (
    <section
      id={`q-${id}`}
      aria-labelledby={labelId}
      data-invalid={error ? '' : undefined}
      className="scroll-mt-24 py-7 first:pt-0 last:pb-0"
    >
      <div className="mb-3 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Label id={labelId} htmlFor={htmlFor} className="font-display text-[15px] font-semibold leading-snug text-foreground">
            {label}
            {required ? (
              <RequiredMark />
            ) : (
              <span className="ml-2 text-xs font-normal text-muted-foreground">Optional</span>
            )}
          </Label>
          {hint && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>}
        </div>
        {aside && <div className="shrink-0 pt-0.5 text-xs tabular-nums text-muted-foreground">{aside}</div>}
      </div>
      {children}
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            key="error"
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={transition.fast}
            className="mt-2.5 flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </section>
  );
}

/** The one option button every choice in the survey uses. */
function Choice({
  selected, onSelect, label, description, tag, disabled = false, invalid = false,
}: {
  selected: boolean;
  onSelect: () => void;
  label: React.ReactNode;
  description?: React.ReactNode;
  tag?: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={`aq-row flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
        selected
          ? 'border-accent bg-accent/10 text-foreground'
          : disabled
            ? 'cursor-not-allowed border-border bg-muted/40 text-muted-foreground'
            : invalid
              ? 'border-red-300 bg-card text-foreground/80 hover:border-accent/50 dark:border-red-500/40'
              : 'border-border bg-card text-foreground/80 hover:border-accent/50 hover:text-foreground'
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-snug">{label}</span>
        {tag && (
          <span className="mt-1 block font-display text-[10px] font-bold uppercase tracking-wider text-accent">{tag}</span>
        )}
        {description && <span className="mt-1 block text-xs leading-snug text-muted-foreground">{description}</span>}
      </span>
      {selected && <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" />}
    </button>
  );
}

const invalidInput = 'border-red-400 focus-visible:ring-red-400 dark:border-red-500/60';

export function OnboardingSurvey() {
  const [step, setStep] = useState(0);
  // Errors stay hidden until the student tries to move on, then stay up (and
  // clear one by one as each question is answered) until they leave the step.
  const [showErrors, setShowErrors] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [step]);
  const [loading, setLoading] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const { toast } = useToast();
  const { user, refreshOnboardingData, signOut } = useAuth();
  const navigate = useNavigate();

  const requestExit = () => setExitOpen(true);

  const confirmExit = async () => {
    setExitOpen(false);
    try {
      await signOut();
    } catch (e) {
      console.error('Sign out failed', e);
    } finally {
      navigate('/', { replace: true });
    }
  };

  const goToStep = (i: number) => {
    setShowErrors(false);
    setStep(Math.max(0, Math.min(TOTAL_STEPS - 1, i)));
  };

  // Wire the browser Back button: previous step OR confirm exit on step 0.
  useStepBackNavigation({
    step,
    onBack: () => goToStep(step - 1),
    onExitRequest: requestExit,
  });

  const currentYear = new Date().getFullYear();
  const applicationYears = Array.from({ length: 5 }, (_, i) => String(currentYear + i));

  const [formData, setFormData] = useState<FormData>({
    fullName: '',
    highSchoolName: '',
    country: '',
    grade: '',
    // Left empty on purpose: a default year would count as answered, and for
    // anyone below 11th grade it would be the wrong one.
    applicationYear: '',
    curriculum: '',
    gpaSystem: 'gpa-4',
    gpaValue: '',
    subjects: [],
    studyDestinations: [],
    targetUniversities: [],
    weeklyHoursAvailable: '',
    preferredWorkTypes: [],
    biggestConstraint: '',
    intendedMajor: '',
    majorConfidence: 50,
    openToAdjacentMajors: true,
    majorReason: '',
    primaryMotivation: '',
    biggestFear: '',
  });

  // Persist in-progress onboarding (step + answers) so reloads/sign-outs don't wipe progress.
  const { clear: clearOnboardingDraft } = useDraftPersistence(
    'onboarding-survey',
    { v: DRAFT_VERSION, step, formData },
    (saved) => {
      const restored: FormData = saved?.formData ? { ...formData, ...saved.formData } : formData;
      setFormData(restored);
      if (typeof saved?.step !== 'number') return;
      const savedStep = saved.v === DRAFT_VERSION ? saved.step : (V1_STEP_TO_V2[saved.step] ?? 0);
      // Never resume past a step that still has an unanswered required
      // question, whatever the draft says.
      const gap = firstIncompleteStep(restored);
      setStep(Math.max(0, Math.min(TOTAL_STEPS - 1, gap === -1 ? savedStep : Math.min(savedStep, gap))));
    },
  );

  const gpaConfig = gpaSystemOf(formData);
  const collegeSources = formData.studyDestinations.length > 0 ? formData.studyDestinations : (formData.country ? [formData.country] : []);
  // Curated schools first, then every other university in those countries.
  const worldUniversities = useWorldUniversities(collegeSources.length > 0);
  const collegeOptions = useMemo(() => {
    if (collegeSources.length === 0) return [];
    return universityNamesFor(collegeSources, worldUniversities);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collegeSources.join('|'), worldUniversities]);

  const toggleStudyDestination = (c: string) => {
    setFormData((prev) => {
      if (prev.studyDestinations.includes(c)) {
        return { ...prev, studyDestinations: prev.studyDestinations.filter((x) => x !== c), targetUniversities: [] };
      }
      if (prev.studyDestinations.length >= 3) {
        toast({ title: 'Limit reached', description: 'You can pick up to 3 study destinations.' });
        return prev;
      }
      return { ...prev, studyDestinations: [...prev.studyDestinations, c], targetUniversities: [] };
    });
  };

  // School autocomplete state
  const [schoolQuery, setSchoolQuery] = useState('');
  const [schoolPickerOpen, setSchoolPickerOpen] = useState(false);
  const [schoolIsOther, setSchoolIsOther] = useState(false);
  // Curated schools first, then the worldwide list once it has loaded (it
  // starts loading the first time the box is focused).
  const worldSchools = useWorldSchools(schoolPickerOpen);
  const schoolMatches = useMemo<SchoolType[]>(() => {
    const q = schoolQuery.trim();
    if (q.length < 2) return [];
    const curated = searchSchools(q, 8);
    if (!worldSchools || curated.length >= 8) return curated;
    const seen = new Set(curated.map((s) => `${s.name}|${canonicalCountry(s.country)}`.toLowerCase()));
    const more = searchWorldSchools(worldSchools, q, 16).filter(
      (s) => !seen.has(`${s.name}|${canonicalCountry(s.country)}`.toLowerCase()),
    );
    return [...curated, ...more].slice(0, 8);
  }, [schoolQuery, worldSchools]);

  // University search: a short suggested list until the student types.
  const [collegeQuery, setCollegeQuery] = useState('');
  const visibleColleges = useMemo(() => {
    const q = collegeQuery.trim();
    if (!q) return collegeOptions.slice(0, SUGGESTED_UNIVERSITIES);
    return collegeOptions.filter((c) => collegeMatchesQuery(c, q)).slice(0, 40);
  }, [collegeOptions, collegeQuery]);

  // Country-of-study search: the popular dozen until the student types.
  const [studyCountryQuery, setStudyCountryQuery] = useState('');
  const visibleStudyCountries = useMemo(() => {
    const q = studyCountryQuery.trim().toLowerCase();
    if (!q) return countries.slice(0, POPULAR_STUDY_COUNTRIES);
    return countries.filter((c) => c.toLowerCase().includes(q)).slice(0, 30);
  }, [studyCountryQuery]);

  const updateField = <K extends keyof FormData>(field: K, value: FormData[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  /**
   * Programmes are ordered so the ones that fit the student's year come first.
   * A 10th grader should not have to scroll past the DP to find MYP. There is
   * no "Likely" tag on them: most programmes span 11th grade, so it landed on
   * eight of twelve cards and said nothing.
   */
  const orderedCurricula = useMemo(() => {
    const recommended = new Set(curriculaForGrade(formData.grade));
    return [...CURRICULUM_ORDER].sort((a, b) => {
      const diff = Number(recommended.has(b)) - Number(recommended.has(a));
      return diff !== 0 ? diff : CURRICULUM_ORDER.indexOf(a) - CURRICULUM_ORDER.indexOf(b);
    });
  }, [formData.grade]);

  /**
   * Subjects belong to a programme, so switching programme has to drop them -
   * carrying "Mathematics: Analysis & Approaches (AA) HL" into an IGCSE
   * selection would persist a subject that board does not offer. The grading
   * scale follows the programme too, until the student has typed a score.
   */
  const selectCurriculum = (key: string) => {
    setFormData((prev) =>
      prev.curriculum === key
        ? prev
        : {
            ...prev,
            curriculum: key,
            subjects: [],
            gpaSystem: prev.gpaValue ? prev.gpaSystem : defaultGpaSystem(key),
          },
    );
  };

  const toggleWorkType = (typeId: string) => {
    setFormData((prev) => ({
      ...prev,
      preferredWorkTypes: prev.preferredWorkTypes.includes(typeId)
        ? prev.preferredWorkTypes.filter((v) => v !== typeId)
        : [...prev.preferredWorkTypes, typeId],
    }));
  };

  const toggleUniversity = (uni: string) => {
    setFormData((prev) => {
      if (prev.targetUniversities.includes(uni)) {
        return { ...prev, targetUniversities: prev.targetUniversities.filter((u) => u !== uni) };
      }
      if (prev.targetUniversities.length >= 5) {
        toast({ title: 'Limit reached', description: 'You can select up to 5 target universities.' });
        return prev;
      }
      return { ...prev, targetUniversities: [...prev.targetUniversities, uni] };
    });
  };

  const missing = missingIn(step, formData);
  const requiredHere = requiredCountIn(step);
  const answeredHere = requiredHere - missing.length;
  const isLastStep = step === TOTAL_STEPS - 1;
  /** The message under a question, but only after a blocked attempt to move on. */
  const errorFor = (id: string) => (showErrors ? missing.find((m) => m.id === id)?.message ?? null : null);
  // An out-of-range score is wrong the moment it is typed, so it shows at once.
  const gpaShownError = formData.gpaValue ? gpaError(formData) : errorFor('gpa');

  /** Bring the first unanswered question into view and put focus on it. */
  const revealMissing = (first: Missing) => {
    setShowErrors(true);
    requestAnimationFrame(() => {
      const el = document.getElementById(`q-${first.id}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.querySelector<HTMLElement>('input, button:not([disabled]), [role="combobox"]')?.focus({ preventScroll: true });
    });
  };

  const handleNext = () => {
    if (missing.length > 0) {
      revealMissing(missing[0]);
      return;
    }
    goToStep(step + 1);
  };

  const handleSubmit = async () => {
    if (!user) return;
    // The last step's own gate, then every earlier one: a restored or edited
    // draft must not be able to finish with a gap anywhere.
    if (missing.length > 0) {
      revealMissing(missing[0]);
      return;
    }
    const gap = firstIncompleteStep(formData);
    if (gap !== -1) {
      setStep(gap);
      setShowErrors(true);
      toast({ title: 'A few answers are missing', description: `Finish "${STEPS[gap].title}" first.` });
      return;
    }
    setLoading(true);
    try {
      // Resolve / create a school row for this student so the school exists
      // platform-wide. Picked-from-list -> verified=true; typed-as-other -> false.
      let resolvedSchoolId: string | null = null;
      try {
        const { data: schoolId } = await supabase.rpc("link_or_create_school", {
          _name: formData.highSchoolName.trim(),
          _country: formData.country || null,
          _city: null,
          _verified: !schoolIsOther,
        });
        resolvedSchoolId = (schoolId as string) || null;
      } catch (e) {
        console.warn("link_or_create_school failed; continuing without school_id", e);
      }

      const { error } = await supabase.from('onboarding_data').insert({
        user_id: user.id,
        grade: formData.grade,
        high_school_name: formData.highSchoolName.trim(),
        school_id: resolvedSchoolId,
        country: formData.country,
        study_destinations: formData.studyDestinations,
        curriculum: formData.curriculum,
        gpa: formData.gpaValue,
        gpa_range: `${formData.gpaSystem}:${formData.gpaValue}`,
        intended_major: formData.intendedMajor,
        target_universities: formData.targetUniversities,
        application_year: formData.applicationYear,
        extracurricular_level: 'Not specified',
        areas_of_interest: [],
        weekly_hours_available: formData.weeklyHoursAvailable,
        preferred_work_types: formData.preferredWorkTypes,
        biggest_constraint: formData.biggestConstraint,
        major_confidence: formData.majorConfidence,
        open_to_adjacent_majors: formData.openToAdjacentMajors,
        major_reason: formData.majorReason,
        primary_motivation: formData.primaryMotivation,
        biggest_fear: formData.biggestFear,
        onboarding_completed: true,
      });

      if (error) throw error;

      // Subjects go in a follow-up write, like full_name below: the columns
      // ship with a migration, and an environment that hasn't run it yet must
      // still be able to complete onboarding rather than fail the whole insert.
      try {
        await supabase
          .from('onboarding_data')
          .update({
            subjects: formData.subjects,
            curriculum_programme: formData.curriculum,
          } as never)
          .eq('user_id', user.id);
      } catch (e) {
        console.warn('Failed to save subject selection', e);
      }

      // Persist full name on the user's profile so the platform can address them by name.
      try {
        await supabase
          .from('profiles')
          .update({ full_name: formData.fullName.trim() })
          .eq('user_id', user.id);
      } catch (e) {
        console.warn('Failed to save full_name to profile', e);
      }

      toast({ title: 'Profile Complete!', description: 'Your personalized recommendations are ready.' });
      clearOnboardingDraft();
      await refreshOnboardingData();
      // Read once by WelcomeTourDialog on /recommendations, then cleared -
      // this is what makes the welcome tour "once, right after onboarding"
      // rather than something a later revisit could re-trigger.
      try {
        sessionStorage.setItem('pf:justOnboarded', '1');
        // Separate, durable marker for the seven-page product tour Bloub gives.
        // sessionStorage would be gone the moment the student closes the tab
        // between finishing onboarding and reaching a nav-bar page, and the
        // point of this flag is that ONLY an account that just signed up is
        // offered the tour - everyone already using the product is left alone.
        localStorage.setItem('pf_product_tour_pending', '1');
      } catch { /* private browsing / storage disabled - tour just won't show */ }
      navigate('/recommendations');
    } catch (error) {
      console.error('Error saving onboarding data:', error);
      toast({ variant: 'destructive', title: 'Error', description: 'Failed to save your profile. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  const ActiveIcon = STEPS[step].icon;
  const likelyYear = likelyApplicationYear(formData.grade);
  const subjectsConfig = getCurriculumConfig(formData.curriculum);

  return (
    <div className="fixed inset-0 z-50 flex bg-background">
      <AuroraBackdrop />

      {/* Left rail: identity, progress, escape hatch */}
      <aside className="relative z-10 hidden w-[300px] shrink-0 flex-col border-r border-border/60 bg-card/40 px-8 py-10 backdrop-blur-sm lg:flex xl:w-[340px]">
        <img src={pathforgeLogo} alt="Pathforge" className="h-8 w-auto self-start object-contain" />

        <div className="mt-10">
          <h1 className="font-serif text-3xl leading-tight text-foreground">
            Build your profile
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            About five minutes. We ask once, so there are no follow-up surveys later.
          </p>
        </div>

        <nav className="mt-10 flex-1" aria-label="Onboarding progress">
          <ol className="space-y-1">
            {STEPS.map((s, i) => {
              const done = i < step;
              const active = i === step;
              const Icon = s.icon;
              return (
                <li key={s.title} className="relative">
                  {i < TOTAL_STEPS - 1 && (
                    <span
                      aria-hidden
                      className={`absolute left-[15px] top-[34px] h-[calc(100%-22px)] w-px transition-colors ${
                        done ? 'bg-accent/50' : 'bg-border'
                      }`}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => done && goToStep(i)}
                    disabled={!done}
                    aria-current={active ? 'step' : undefined}
                    className={`group flex w-full items-center gap-3 rounded-lg py-1.5 pr-2 text-left transition-colors ${
                      done ? 'cursor-pointer hover:bg-muted/50' : 'cursor-default'
                    }`}
                  >
                    <span
                      className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        active
                          ? 'border-accent bg-accent text-accent-foreground'
                          : done
                            ? 'border-accent/50 bg-accent/15 text-accent'
                            : 'border-border bg-card text-muted-foreground'
                      }`}
                    >
                      {done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                    </span>
                    <span
                      className={`font-display text-sm font-semibold transition-colors ${
                        active ? 'text-foreground' : done ? 'text-foreground/80' : 'text-muted-foreground'
                      }`}
                    >
                      {s.title}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <button
          type="button"
          onClick={requestExit}
          className="mt-6 inline-flex items-center gap-2 self-start text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <LogOut className="h-3.5 w-3.5" />
          Save and exit
        </button>
      </aside>

      {/* Right pane: the actual form */}
      <main className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Mobile header - the rail is hidden below lg, so progress lives here */}
        <header className="flex items-center justify-between gap-4 border-b border-border/60 px-5 py-4 lg:hidden">
          <img src={pathforgeLogo} alt="Pathforge" className="h-7 w-auto object-contain" />
          <div className="flex flex-1 items-center gap-1.5">
            {STEPS.map((s, i) => (
              <span
                key={s.title}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  i <= step ? 'bg-accent' : 'bg-muted'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={requestExit}
            className="text-muted-foreground transition-colors hover:text-foreground"
            aria-label="Exit onboarding"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-2xl px-5 py-8 sm:px-8 sm:py-12">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                variants={staggerParent}
                custom={staggerStep(2)}
                initial="hidden"
                animate="visible"
                exit={{ opacity: 0, y: -8, transition: transition.fast }}
              >
                <motion.header variants={fadeUp} className="mb-8 border-b border-border/60 pb-6">
                  <p className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-accent">
                    Step {step + 1} of {TOTAL_STEPS}
                  </p>
                  <h2 className="mt-1.5 flex items-center gap-2.5 font-display text-2xl font-semibold text-foreground sm:text-3xl">
                    <ActiveIcon className="h-6 w-6 text-accent" />
                    {STEPS[step].title}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <p className="text-sm text-muted-foreground">{STEPS[step].description}</p>
                    <p className="text-xs text-muted-foreground">
                      <span aria-hidden className="text-red-600 dark:text-red-400">*</span> Required
                    </p>
                  </div>
                </motion.header>

                <motion.div variants={fadeUp} className="divide-y divide-border/60">
                  {/* STEP 0 - About you */}
                  {step === 0 && (
                    <>
                      <Question
                        id="fullName"
                        htmlFor="onb-full-name"
                        label="Full name"
                        hint="How counsellors and your AI advisor will address you."
                        required
                        error={errorFor('fullName')}
                      >
                        <Input
                          id="onb-full-name"
                          placeholder="e.g. Aarav Sharma"
                          value={formData.fullName}
                          onChange={(e) => updateField('fullName', e.target.value)}
                          maxLength={100}
                          autoComplete="name"
                          aria-invalid={errorFor('fullName') ? true : undefined}
                          className={`max-w-md ${errorFor('fullName') ? invalidInput : ''}`}
                        />
                      </Question>

                      <Question
                        id="highSchoolName"
                        htmlFor="onb-school"
                        label="High school"
                        hint="Search for your school, or type it in if it isn't listed."
                        required
                        error={errorFor('highSchoolName')}
                      >
                        <div className="relative max-w-md">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            id="onb-school"
                            placeholder={schoolIsOther ? 'Type your school name' : 'Type to search your school...'}
                            value={schoolIsOther ? formData.highSchoolName : (schoolQuery || formData.highSchoolName)}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (schoolIsOther) {
                                updateField('highSchoolName', v);
                              } else {
                                setSchoolQuery(v);
                                updateField('highSchoolName', v);
                                setSchoolPickerOpen(true);
                              }
                            }}
                            onFocus={() => !schoolIsOther && setSchoolPickerOpen(true)}
                            onBlur={() => setTimeout(() => setSchoolPickerOpen(false), 150)}
                            maxLength={120}
                            aria-invalid={errorFor('highSchoolName') ? true : undefined}
                            className={`pl-10 ${errorFor('highSchoolName') ? invalidInput : ''}`}
                          />
                          {schoolPickerOpen && !schoolIsOther && schoolQuery.trim().length >= 2 && (
                            <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-border bg-popover shadow-lg">
                              {schoolMatches.length > 0 ? (
                                schoolMatches.map((s) => (
                                  <button
                                    key={`${s.name}-${s.city}-${s.country}`}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      updateField('highSchoolName', s.name);
                                      setSchoolQuery(s.name);
                                      setSchoolPickerOpen(false);
                                    }}
                                    className="w-full border-b border-border/50 px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted"
                                  >
                                    <div className="font-medium text-foreground">{s.name}</div>
                                    <div className="text-xs text-muted-foreground">{[s.city, s.country].filter(Boolean).join(', ')}</div>
                                  </button>
                                ))
                              ) : (
                                <div className="px-3 py-3 text-sm text-muted-foreground">No matches.</div>
                              )}
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setSchoolIsOther(true);
                                  updateField('highSchoolName', '');
                                  setSchoolQuery('');
                                  setSchoolPickerOpen(false);
                                }}
                                className="w-full border-t border-border px-3 py-2 text-left text-sm font-medium text-accent hover:bg-accent/10"
                              >
                                + My school isn't listed, type it in
                              </button>
                            </div>
                          )}
                        </div>
                        {schoolIsOther && (
                          <button
                            type="button"
                            onClick={() => { setSchoolIsOther(false); updateField('highSchoolName', ''); setSchoolQuery(''); }}
                            className="mt-2 text-xs text-muted-foreground underline hover:text-foreground"
                          >
                            Search the list instead
                          </button>
                        )}
                      </Question>

                      <Question
                        id="country"
                        label="Country of residence"
                        hint="Where you live now."
                        required
                        error={errorFor('country')}
                      >
                        <div className={`max-w-md rounded-md ${errorFor('country') ? 'ring-1 ring-red-400' : ''}`}>
                          <CountryCombobox
                            value={formData.country}
                            onChange={(v) => updateField('country', v)}
                            placeholder="Where do you live?"
                            options={COUNTRIES_TOP_FIRST}
                          />
                        </div>
                      </Question>

                      <Question id="grade" label="Current grade" required error={errorFor('grade')}>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {grades.map((g) => (
                            <Choice
                              key={g}
                              label={g}
                              selected={formData.grade === g}
                              onSelect={() => updateField('grade', g)}
                              invalid={!!errorFor('grade')}
                            />
                          ))}
                        </div>
                      </Question>

                      <Question
                        id="applicationYear"
                        label="Application year"
                        hint="The year you'll send your university applications."
                        required
                        error={errorFor('applicationYear')}
                      >
                        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                          {applicationYears.map((y) => (
                            <Choice
                              key={y}
                              label={y}
                              tag={y === likelyYear && formData.applicationYear !== y ? 'Likely' : undefined}
                              selected={formData.applicationYear === y}
                              onSelect={() => updateField('applicationYear', y)}
                              invalid={!!errorFor('applicationYear')}
                            />
                          ))}
                        </div>
                      </Question>
                    </>
                  )}

                  {/* STEP 1 - Academics */}
                  {step === 1 && (
                    <>
                      <Question
                        id="curriculum"
                        label="Curriculum programme"
                        hint="Pick the exact programme, not just the board. It decides which subjects we offer you next."
                        required
                        error={errorFor('curriculum')}
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          {orderedCurricula.map((key) => {
                            const c = CURRICULA[key];
                            const selected = formData.curriculum === key;
                            return (
                              <Choice
                                key={key}
                                label={c.shortLabel}
                                description={c.blurb}
                                selected={selected}
                                onSelect={() => selectCurriculum(key)}
                                invalid={!!errorFor('curriculum')}
                              />
                            );
                          })}
                        </div>
                      </Question>

                      <Question
                        id="gpa"
                        htmlFor="onb-gpa"
                        label="Your grades so far"
                        hint="Pick the scale your school uses, then your current average."
                        required
                        error={gpaShownError}
                      >
                        <div className="grid max-w-lg gap-2 sm:grid-cols-[1fr_160px]">
                          <Select
                            value={formData.gpaSystem}
                            onValueChange={(v) => {
                              updateField('gpaSystem', v as GpaSystem);
                              updateField('gpaValue', '');
                            }}
                          >
                            <SelectTrigger aria-label="Grading scale">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {GPA_SYSTEMS.map((s) => (
                                <SelectItem key={s.value} value={s.value}>
                                  {s.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <div className="relative">
                            <Input
                              id="onb-gpa"
                              type="number"
                              inputMode="decimal"
                              min={gpaConfig.min}
                              max={gpaConfig.max}
                              step={gpaConfig.step}
                              placeholder={`${gpaConfig.min} to ${gpaConfig.max}`}
                              value={formData.gpaValue}
                              onChange={(e) => updateField('gpaValue', e.target.value)}
                              aria-invalid={gpaShownError ? true : undefined}
                              className={`${gpaConfig.suffix ? 'pr-8' : ''} ${gpaShownError ? invalidInput : ''}`}
                            />
                            {gpaConfig.suffix && (
                              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                                {gpaConfig.suffix}
                              </span>
                            )}
                          </div>
                        </div>
                      </Question>
                    </>
                  )}

                  {/* STEP 2 - Subjects */}
                  {step === 2 && (
                    <Question
                      id="subjects"
                      label={`Your ${subjectsConfig.shortLabel} subjects`}
                      hint="Pick at least 2. Where your programme has levels, set each one."
                      required
                      error={errorFor('subjects')}
                    >
                      {formData.curriculum ? (
                        <SubjectSelector
                          curriculum={formData.curriculum}
                          value={formData.subjects}
                          onChange={(next) => updateField('subjects', next)}
                        />
                      ) : (
                        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
                          Go back and choose your curriculum programme first. Subjects depend on it.
                        </p>
                      )}
                    </Question>
                  )}

                  {/* STEP 3 - Where you'll apply */}
                  {step === 3 && (
                    <>
                      <Question
                        id="studyDestinations"
                        label="Countries you'll apply to"
                        hint="Pick 1 to 3. This drives your university list and recommendations."
                        aside={`${formData.studyDestinations.length}/3`}
                        required
                        error={errorFor('studyDestinations')}
                      >
                        {formData.studyDestinations.length > 0 && (
                          <div className="mb-3 flex flex-wrap gap-1.5">
                            {formData.studyDestinations.map((c) => (
                              <Badge key={c} variant="secondary" className="gap-1">
                                {c}
                                <button type="button" onClick={() => toggleStudyDestination(c)} className="hover:text-destructive" aria-label={`Remove ${c}`}>
                                  <X className="h-3 w-3" />
                                </button>
                              </Badge>
                            ))}
                          </div>
                        )}
                        <div className="relative max-w-md">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                          <Input
                            placeholder="Search any country..."
                            value={studyCountryQuery}
                            onChange={(e) => setStudyCountryQuery(e.target.value)}
                            aria-label="Search countries"
                            className="pl-10"
                          />
                        </div>
                        <p className="mb-2 mt-3 font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                          {studyCountryQuery.trim() ? 'Matches' : 'Popular'}
                        </p>
                        {visibleStudyCountries.length === 0 ? (
                          <p className="text-xs text-muted-foreground">No country matches that search.</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {visibleStudyCountries.map((c) => {
                              const selected = formData.studyDestinations.includes(c);
                              const disabled = !selected && formData.studyDestinations.length >= 3;
                              return (
                                <button
                                  key={c}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => toggleStudyDestination(c)}
                                  aria-pressed={selected}
                                  className={`aq-btn aq-gloss aq-raise rounded-full border px-3 py-1.5 text-xs ${
                                    selected
                                      ? 'border-accent bg-accent/15 font-medium text-foreground'
                                      : disabled
                                        ? 'cursor-not-allowed border-border bg-muted/40 text-muted-foreground'
                                        : 'border-border bg-card text-foreground/80 hover:border-accent/60 hover:text-foreground'
                                  }`}
                                >
                                  {selected && <Check className="mr-1 inline h-3 w-3" />}
                                  {c}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </Question>

                      <Question
                        id="targetUniversities"
                        label="Target universities"
                        hint="Pick 1 to 5. You can change these any time."
                        aside={`${formData.targetUniversities.length}/5`}
                        required
                        error={errorFor('targetUniversities')}
                      >
                        {formData.studyDestinations.length === 0 ? (
                          <p className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
                            Pick a country above first to see its universities.
                          </p>
                        ) : (
                          <>
                            {formData.targetUniversities.length > 0 && (
                              <div className="mb-3 flex flex-wrap gap-1.5">
                                {formData.targetUniversities.map((u) => (
                                  <Badge key={u} variant="secondary" className="gap-1.5">
                                    <CollegeLogo name={u} size={14} className="rounded-[3px]" />
                                    {u}
                                    <button type="button" onClick={() => toggleUniversity(u)} className="hover:text-destructive" aria-label={`Remove ${u}`}>
                                      <X className="h-3 w-3" />
                                    </button>
                                  </Badge>
                                ))}
                              </div>
                            )}
                            <div className="relative max-w-md">
                              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                              <Input
                                placeholder="Search universities..."
                                value={collegeQuery}
                                onChange={(e) => setCollegeQuery(e.target.value)}
                                aria-label="Search universities"
                                className="pl-10"
                              />
                            </div>
                            <p className="mb-2 mt-3 font-display text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                              {collegeQuery.trim() ? 'Matches' : `Suggested in ${formData.studyDestinations.join(', ')}`}
                            </p>
                            {visibleColleges.length === 0 ? (
                              collegeQuery.trim().length >= 2 ? (
                                <button
                                  type="button"
                                  onClick={() => { toggleUniversity(collegeQuery.trim()); setCollegeQuery(''); }}
                                  className="flex items-center gap-2 rounded-md p-2 text-left text-sm text-accent hover:bg-muted"
                                >
                                  <Plus className="h-3.5 w-3.5" /> Add "{collegeQuery.trim()}"
                                </button>
                              ) : (
                                <p className="text-xs text-muted-foreground">No universities match that search.</p>
                              )
                            ) : (
                              <div className="grid max-h-80 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                                {visibleColleges.map((c) => {
                                  const selected = formData.targetUniversities.includes(c);
                                  const disabled = !selected && formData.targetUniversities.length >= 5;
                                  return (
                                    <button
                                      key={c}
                                      type="button"
                                      disabled={disabled}
                                      onClick={() => toggleUniversity(c)}
                                      aria-pressed={selected}
                                      className={`aq-row rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                                        selected
                                          ? 'border-accent bg-accent/10 font-medium text-foreground'
                                          : disabled
                                            ? 'cursor-not-allowed border-border bg-muted/40 text-muted-foreground'
                                            : 'border-border bg-card text-foreground/80 hover:border-accent/60 hover:text-foreground'
                                      }`}
                                    >
                                      <span className="flex items-center gap-2">
                                        <CollegeLogo name={c} size={16} className="rounded-[3px]" />
                                        <span className="min-w-0 flex-1 truncate">{c}</span>
                                        {selected && <Check className="h-3.5 w-3.5 shrink-0 text-accent" />}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </>
                        )}
                      </Question>
                    </>
                  )}

                  {/* STEP 4 - Work style */}
                  {step === 4 && (
                    <>
                      <Question
                        id="weeklyHoursAvailable"
                        label="Weekly time for college prep"
                        hint="Outside of schoolwork, in a normal week."
                        required
                        error={errorFor('weeklyHoursAvailable')}
                      >
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {weeklyHoursOptions.map((h) => (
                            <Choice
                              key={h}
                              label={h}
                              selected={formData.weeklyHoursAvailable === h}
                              onSelect={() => updateField('weeklyHoursAvailable', h)}
                              invalid={!!errorFor('weeklyHoursAvailable')}
                            />
                          ))}
                        </div>
                      </Question>
                      <Question
                        id="preferredWorkTypes"
                        label="Preferred work types"
                        hint="Select all that apply."
                        required
                        error={errorFor('preferredWorkTypes')}
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          {workTypes.map((type) => (
                            <Choice
                              key={type.id}
                              label={type.label}
                              description={type.description}
                              selected={formData.preferredWorkTypes.includes(type.id)}
                              onSelect={() => toggleWorkType(type.id)}
                              invalid={!!errorFor('preferredWorkTypes')}
                            />
                          ))}
                        </div>
                      </Question>
                      <Question
                        id="biggestConstraint"
                        label="Biggest thing holding you back"
                        required
                        error={errorFor('biggestConstraint')}
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          {constraints.map((c) => (
                            <Choice
                              key={c.id}
                              label={c.label}
                              description={c.description}
                              selected={formData.biggestConstraint === c.id}
                              onSelect={() => updateField('biggestConstraint', c.id)}
                              invalid={!!errorFor('biggestConstraint')}
                            />
                          ))}
                        </div>
                      </Question>
                    </>
                  )}

                  {/* STEP 5 - Direction */}
                  {step === 5 && (
                    <>
                      <Question
                        id="intendedMajor"
                        htmlFor="onb-major"
                        label="Intended major"
                        hint="Your best guess is fine. You can change it later."
                        required
                        error={errorFor('intendedMajor')}
                      >
                        <div className="max-w-md">
                          <Select value={formData.intendedMajor} onValueChange={(v) => updateField('intendedMajor', v)}>
                            <SelectTrigger
                              id="onb-major"
                              aria-invalid={errorFor('intendedMajor') ? true : undefined}
                              className={errorFor('intendedMajor') ? invalidInput : ''}
                            >
                              <SelectValue placeholder="Select major" />
                            </SelectTrigger>
                            <SelectContent>
                              {majors.map((m) => (
                                <SelectItem key={m} value={m}>
                                  {m}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </Question>
                      <Question
                        id="majorReason"
                        label="Main reason for this major"
                        required
                        error={errorFor('majorReason')}
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          {majorReasons.map((r) => (
                            <Choice
                              key={r.id}
                              label={r.label}
                              selected={formData.majorReason === r.id}
                              onSelect={() => updateField('majorReason', r.id)}
                              invalid={!!errorFor('majorReason')}
                            />
                          ))}
                        </div>
                      </Question>
                      <Question
                        id="majorConfidence"
                        label="How sure are you about it?"
                        aside={<span className="font-serif text-xl leading-none text-accent">{formData.majorConfidence}%</span>}
                      >
                        <div className="max-w-md">
                          <Slider
                            value={[formData.majorConfidence]}
                            onValueChange={([v]) => updateField('majorConfidence', v)}
                            max={100}
                            step={5}
                            aria-label="Confidence in your major"
                            className="py-2"
                          />
                          <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                            <span>Still exploring</span>
                            <span>Very confident</span>
                          </div>
                        </div>
                      </Question>
                      <Question id="openToAdjacentMajors" label="Open to related majors?">
                        <div className="grid max-w-md grid-cols-2 gap-2">
                          <Choice
                            label="Yes, I'm open"
                            selected={formData.openToAdjacentMajors}
                            onSelect={() => updateField('openToAdjacentMajors', true)}
                          />
                          <Choice
                            label="No, I'm set"
                            selected={!formData.openToAdjacentMajors}
                            onSelect={() => updateField('openToAdjacentMajors', false)}
                          />
                        </div>
                      </Question>
                    </>
                  )}

                  {/* STEP 6 - Mindset */}
                  {step === 6 && (
                    <>
                      <Question
                        id="primaryMotivation"
                        label="Main reason you want a top university"
                        required
                        error={errorFor('primaryMotivation')}
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          {motivations.map((m) => (
                            <Choice
                              key={m.id}
                              label={m.label}
                              selected={formData.primaryMotivation === m.id}
                              onSelect={() => updateField('primaryMotivation', m.id)}
                              invalid={!!errorFor('primaryMotivation')}
                            />
                          ))}
                        </div>
                      </Question>
                      <Question
                        id="biggestFear"
                        label="Biggest worry about applying"
                        required
                        error={errorFor('biggestFear')}
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          {fears.map((f) => (
                            <Choice
                              key={f.id}
                              label={f.label}
                              selected={formData.biggestFear === f.id}
                              onSelect={() => updateField('biggestFear', f.id)}
                              invalid={!!errorFor('biggestFear')}
                            />
                          ))}
                        </div>
                      </Question>
                      <div className="pt-7">
                        <InviteFriendsPanel />
                      </div>
                    </>
                  )}
                </motion.div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* Sticky action bar - never scrolls out of reach on a long step */}
        <footer className="border-t border-border/60 bg-background/80 py-4 backdrop-blur-sm">
          {/* Same width and padding as the form column, so the buttons line up with it. */}
          <div className="mx-auto flex w-full max-w-2xl items-center gap-3 px-5 sm:px-8">
            <Button
              variant="outline"
              onClick={() => goToStep(step - 1)}
              disabled={step === 0 || loading}
              className="gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>

            <p className="min-w-0 flex-1 text-center text-xs text-muted-foreground" aria-live="polite">
              {missing.length === 0 ? (
                <span className="inline-flex items-center gap-1 font-medium text-foreground">
                  <Check className="h-3.5 w-3.5 text-accent" />
                  <span className="hidden sm:inline">All required questions answered</span>
                  <span className="sm:hidden">All answered</span>
                </span>
              ) : (
                <>
                  <span className="tabular-nums">{answeredHere}/{requiredHere}</span>
                  <span className="hidden sm:inline"> required answered</span>
                  <span className="sm:hidden"> answered</span>
                </>
              )}
            </p>

            {/* Never `disabled`: a dead button tells the student nothing. It is
                dimmed until the step is complete, and pressing it early points
                at the first unanswered question instead of moving on. */}
            <Button
              onClick={isLastStep ? handleSubmit : handleNext}
              disabled={loading}
              aria-disabled={missing.length > 0 || undefined}
              className={`gap-2 btn-accent ${missing.length > 0 ? 'opacity-60' : ''}`}
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : isLastStep ? (
                <>
                  <span className="sm:hidden">Finish</span>
                  <span className="hidden sm:inline">See my recommendations</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                <>
                  Continue
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </div>
        </footer>
      </main>

      {/* Exit confirmation */}
      <AlertDialog open={exitOpen} onOpenChange={setExitOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Exit onboarding?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to exit? Your account setup will not be completed
              and you'll be signed out. Your answers are saved, so you can pick up where
              you left off.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continue setup</AlertDialogCancel>
            <AlertDialogAction onClick={confirmExit}>
              Exit &amp; sign out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
