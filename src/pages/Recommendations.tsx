import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Mic } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Seo } from '@/components/Seo';
import { WelcomeTourDialog } from '@/components/WelcomeTourDialog';
import { cn } from '@/lib/utils';
import { isActivityAvailableInCountry } from '@/lib/activities';
import { DISCOVERY_SURFACES } from '@/lib/discovery/surfaces';
import {
  loadActivities,
  loadCareers,
  loadPrompts,
  signed,
  usd,
  type ActivityRow,
  type Careers,
  type Prompt,
} from '@/lib/discovery/catalogue';
import { ExploreHero, Rise } from '@/components/explore/kit';

interface Recommendation {
  type: 'do' | 'improve' | 'stop';
  title: string;
  description: string;
  reason: string;
}

// Generate personalized recommendations based on user data
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function generateRecommendations(data: any): Recommendation[] {
  const recommendations: Recommendation[] = [];

  // High-impact activity based on work style and major
  if (data.preferred_work_types?.includes('competitions')) {
    recommendations.push({
      type: 'do',
      title: 'Prioritize competitions in your field',
      description: `Focus on olympiads or hackathons related to ${data.intended_major || 'your major'}.`,
      reason: `You prefer competitions and have ${data.weekly_hours_available || '10-15 hours'} weekly.`,
    });
  } else if (data.preferred_work_types?.includes('long-term')) {
    recommendations.push({
      type: 'do',
      title: 'Start a long-term research project',
      description: `Initiate a 6-month research project in ${data.intended_major || 'your area'}.`,
      reason: 'Long-term projects align with your preferred work style.',
    });
  } else if (data.preferred_work_types?.includes('independent')) {
    recommendations.push({
      type: 'do',
      title: 'Build an independent portfolio project',
      description: 'Create a self-directed project that showcases your skills.',
      reason: 'Independent work is your strength. Use it strategically.',
    });
  } else {
    recommendations.push({
      type: 'do',
      title: 'Join a collaborative club or initiative',
      description: 'Find a team-based activity that aligns with your interests.',
      reason: 'Team-based work is where you thrive.',
    });
  }

  // Skill gap based on constraint
  const constraintMap: Record<string, Recommendation> = {
    time: {
      type: 'improve',
      title: 'Master time blocking',
      description: 'Use the Calendar to allocate focused 2-hour blocks.',
      reason: 'You identified time as your biggest constraint.',
    },
    guidance: {
      type: 'improve',
      title: 'Use the advisor regularly',
      description: 'Ask for direction when you feel stuck. Clarity compounds.',
      reason: 'You need more structured guidance to move forward.',
    },
    confidence: {
      type: 'improve',
      title: 'Start small, build evidence',
      description: 'Complete one small win this week to build momentum.',
      reason: 'Confidence grows from proof, not preparation.',
    },
    resources: {
      type: 'improve',
      title: 'Make the most of free opportunities',
      description: 'Focus on competitions and programs with no cost barrier.',
      reason: "We'll prioritize accessible opportunities for you.",
    },
  };

  if (data.biggest_constraint && constraintMap[data.biggest_constraint]) {
    recommendations.push(constraintMap[data.biggest_constraint]);
  }

  // Deprioritize something based on major confidence
  if (data.major_confidence < 50) {
    recommendations.push({
      type: 'stop',
      title: "Don't over-specialize yet",
      description: 'Explore 2-3 related fields before committing to one path.',
      reason: `Your ${data.major_confidence}% confidence suggests exploration is wise.`,
    });
  } else if (data.major_confidence >= 80) {
    recommendations.push({
      type: 'stop',
      title: 'Stop dabbling, go deep',
      description: 'Reduce breadth activities and focus on depth in your major.',
      reason: 'High confidence means specialization pays off.',
    });
  } else {
    recommendations.push({
      type: 'stop',
      title: 'Avoid prestige chasing',
      description: 'Skip activities done purely for resume padding.',
      reason: 'Authentic engagement beats superficial involvement.',
    });
  }

  // Fear-based recommendation
  const fearAdvice: Record<string, Recommendation> = {
    rejection: {
      type: 'improve',
      title: 'Build a balanced college list',
      description: "Include 3 safety schools you'd genuinely be happy at.",
      reason: 'Reducing all-or-nothing pressure helps performance.',
    },
    essays: {
      type: 'do',
      title: 'Start essay brainstorming now',
      description: 'Use the Essay Builder to capture authentic stories early.',
      reason: 'Essays are your biggest concern. Address it head-on.',
    },
    'standing-out': {
      type: 'do',
      title: 'Find your unique angle',
      description: "Identify what's unusual about your combination of interests.",
      reason: 'Standing out comes from specificity, not more activities.',
    },
    time: {
      type: 'improve',
      title: 'Create a countdown calendar',
      description: 'Map key deadlines backwards from application dates.',
      reason: 'Visibility reduces time anxiety.',
    },
    competition: {
      type: 'stop',
      title: 'Stop comparing yourself to others',
      description: 'Focus on your own trajectory, not perceived competition.',
      reason: "Competition anxiety doesn't improve outcomes.",
    },
    uncertainty: {
      type: 'improve',
      title: 'Learn the process step by step',
      description: 'Use the advisor to get clear answers about the application process.',
      reason: 'Understanding the process reduces uncertainty.',
    },
  };

  if (data.biggest_fear && fearAdvice[data.biggest_fear]) {
    recommendations.push(fearAdvice[data.biggest_fear]);
  }

  return recommendations.slice(0, 5); // Max 5 recommendations
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function generateSummary(data: any): string {
  const grade = data.grade ? `grade ${data.grade}` : 'high school';
  const major = data.intended_major || 'your chosen field';
  const hours = data.weekly_hours_available || 'limited time';
  const constraint = data.biggest_constraint || 'some challenges';

  const constraintText: Record<string, string> = {
    time: "you're short on time",
    guidance: 'you need clearer direction',
    confidence: 'building confidence is key',
    resources: 'you need accessible opportunities',
  };

  return `As a ${grade} student interested in ${major}, with ${hours} available and ${constraintText[constraint] || 'unique constraints'}, here's what matters most right now.`;
}

const TYPE_LABEL: Record<Recommendation['type'], string> = {
  do: 'Focus on',
  improve: 'Work on',
  stop: 'Deprioritize',
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * For you: the student's own focus, then the parts of every discovery
 * catalogue that fit their profile.
 *
 * The focus list is written from their onboarding answers. The picks under it
 * are real rows, filtered by their intended major, their country and the
 * schools on their list, and each one opens on its own discovery page.
 */
export default function Recommendations() {
  const { onboardingData, profile } = useAuth();
  const [showWelcomeTour, setShowWelcomeTour] = useState(false);

  const recommendations = useMemo(() => (onboardingData ? generateRecommendations(onboardingData) : []), [onboardingData]);
  const summary = useMemo(() => (onboardingData ? generateSummary(onboardingData) : ''), [onboardingData]);
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];

  // Fires exactly once: OnboardingSurvey sets this right before routing here
  // on submit, so a later revisit to /recommendations (bookmark, back button)
  // never re-shows the tour.
  useEffect(() => {
    try {
      if (sessionStorage.getItem('pf:justOnboarded') === '1') {
        sessionStorage.removeItem('pf:justOnboarded');
        setShowWelcomeTour(true);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const [activities, setActivities] = useState<ActivityRow[] | null>(null);
  const [careers, setCareers] = useState<Careers | null>(null);
  const [prompts, setPrompts] = useState<Prompt[] | null>(null);
  useEffect(() => {
    let live = true;
    loadActivities().then((a) => live && setActivities(a)).catch(() => live && setActivities([]));
    loadCareers().then((c) => live && setCareers(c)).catch(() => undefined);
    loadPrompts().then((p) => live && setPrompts(p)).catch(() => live && setPrompts([]));
    return () => {
      live = false;
    };
  }, []);

  const major = onboardingData?.intended_major?.trim() || '';
  const country = onboardingData?.country?.trim() || '';
  const targets = useMemo(() => (onboardingData?.target_universities ?? []).map(norm).filter(Boolean), [onboardingData]);

  const picks = useMemo(() => {
    if (!activities) return null;
    return activities
      .filter((r) => r.a.type === 'Competition' || r.a.type === 'Research')
      .filter((r) => !major || r.a.relevantMajors.includes(major))
      .filter((r) => !country || isActivityAvailableInCountry(r.a, country))
      .sort(
        (a, b) =>
          b.a.priorityFactors.collegeImpact - a.a.priorityFactors.collegeImpact ||
          b.a.priorityFactors.uniqueness - a.a.priorityFactors.uniqueness ||
          a.a.name.localeCompare(b.a.name),
      );
  }, [activities, major, country]);

  const jobs = useMemo(() => {
    if (!careers) return null;
    return careers.rows
      .filter((c) => !major || c.majors.includes(major))
      .sort((a, b) => (b.openings ?? 0) - (a.openings ?? 0));
  }, [careers, major]);

  const myPrompts = useMemo(() => {
    if (!prompts) return null;
    return prompts.filter((p) => targets.includes(norm(p.uni)) || targets.includes(norm(p.uniName)));
  }, [prompts, targets]);

  const stats = onboardingData
    ? [
        { value: onboardingData.grade ? `Grade ${onboardingData.grade}` : 'Not set', label: 'your year' },
        { value: String(onboardingData.target_universities?.length ?? 0), label: 'schools on your list' },
        picks ? { value: picks.length.toLocaleString('en-US'), label: major ? `competitions and research in ${major}` : 'competitions and research' } : null,
        jobs ? { value: jobs.length.toLocaleString('en-US'), label: major ? `careers ${major} leads to` : 'careers' } : null,
      ]
    : null;

  return (
    <MotionConfig reducedMotion="user">
      <Seo
        title="Recommendations"
        description="High-impact, personalized actions to strengthen your college profile based on your major and goals."
        path="/recommendations"
      />
      <WelcomeTourDialog open={showWelcomeTour} onOpenChange={setShowWelcomeTour} firstName={firstName} />

      <div className="px-4 pb-24 pt-5 sm:px-6 sm:pt-6 xl:px-8 2xl:px-10">
        <ExploreHero
          surface={DISCOVERY_SURFACES.foryou}
          title={firstName ? `For you, ${firstName}` : 'For you'}
          lede={summary || 'What to focus on now, and the competitions, careers and prompts that fit your profile.'}
          stats={stats}
        />

        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:gap-14">
          <section aria-labelledby="focus-title" className="min-w-0">
            <SectionHead id="focus-title" eyebrow="From your answers" title="Your focus right now" />
            {recommendations.length === 0 ? (
              <div className="space-y-3" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-24 animate-pulse rounded-2xl bg-muted/70" />
                ))}
              </div>
            ) : (
              <ol className="divide-y divide-border border-y border-border">
                {recommendations.map((rec, i) => (
                  <Rise
                    key={rec.title}
                    i={i}
                    as="li"
                    className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-4 py-6 sm:grid-cols-[3.5rem_minmax(0,1fr)]"
                  >
                      <span className="font-display text-[1.6rem] font-semibold leading-none tracking-[-0.03em] tabular-nums text-foreground/25 sm:text-[2rem]">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <span
                          className={cn(
                            'text-[11.5px] font-semibold uppercase tracking-[0.09em]',
                            rec.type === 'do' ? 'text-primary' : rec.type === 'improve' ? 'text-foreground/70' : 'text-muted-foreground',
                          )}
                        >
                          {TYPE_LABEL[rec.type]}
                        </span>
                        <h3 className="mt-1.5 font-display text-[1.2rem] font-semibold leading-snug tracking-[-0.02em] text-foreground">
                          {rec.title}
                        </h3>
                        <p className="mt-1.5 text-[14.5px] leading-relaxed text-foreground/80">{rec.description}</p>
                        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{rec.reason}</p>
                      </div>
                  </Rise>
                ))}
              </ol>
            )}

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/advisor"
                className="aq-btn aq-gloss aq-blue inline-flex h-11 items-center gap-2 rounded-full px-5 text-[14.5px] font-semibold"
              >
                <Mic className="h-4 w-4" aria-hidden />
                Talk to your advisor
              </Link>
              <Link
                to="/dashboard"
                className="aq-btn aq-gloss aq-white inline-flex h-11 items-center gap-2 rounded-full px-5 text-[14.5px] font-medium text-foreground"
              >
                Go to dashboard
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            </div>
            <p className="mt-4 text-[12.5px] text-muted-foreground">
              These change as you make progress and tell Pathforge more about your plans.
            </p>
          </section>

          <div className="min-w-0 space-y-6">
            <SectionHead eyebrow="From the catalogues" title="Picked for your profile" />

            <Rail
              title={major ? `To do now in ${major}` : 'Competitions and research'}
              note={country ? `Open to students in ${country}` : undefined}
              more={{ to: major ? `/explore/competitions?field=${encodeURIComponent(major)}` : '/explore/competitions', label: 'All competitions' }}
              loading={!picks}
              empty="Nothing in the catalogue fits your major and country yet."
            >
              {picks?.slice(0, 5).map((r) => (
                <RailRow
                  key={r.id}
                  to={`/explore/${r.a.type === 'Competition' ? 'competitions' : 'research'}?open=${encodeURIComponent(r.id)}`}
                  title={r.a.name}
                  meta={`${r.a.type === 'Competition' ? 'Competition' : 'Research'} \u00b7 ${r.a.difficulty} \u00b7 ${r.a.cost === 'Scholarships Available' ? 'Aid available' : r.a.cost}`}
                />
              ))}
            </Rail>

            <Rail
              title={major ? `Where ${major} leads` : 'Careers with the most openings'}
              note="Median pay and growth to 2035, from the BLS"
              more={{ to: major ? `/explore/careers?study=${encodeURIComponent(major)}` : '/explore/careers', label: 'All careers' }}
              loading={!jobs}
              empty="No careers are linked to this field yet."
            >
              {jobs?.slice(0, 5).map((c) => (
                <RailRow
                  key={c.id}
                  to={`/explore/careers?open=${encodeURIComponent(c.id)}`}
                  title={c.title}
                  meta={c.growth !== undefined ? `${signed(c.growth)} to 2035` : 'No projection'}
                  figure={c.wage !== undefined ? usd(c.wage) : undefined}
                />
              ))}
            </Rail>

            <Rail
              title="Prompts from your list"
              note={myPrompts && myPrompts.length > 0 ? `${myPrompts.length} supplement prompts` : undefined}
              more={{ to: '/explore/essays', label: 'All prompts' }}
              loading={!myPrompts}
              empty={
                targets.length
                  ? 'Pathforge does not hold prompts for the schools on your list yet.'
                  : 'Add schools to your list and their prompts will appear here.'
              }
            >
              {myPrompts?.slice(0, 5).map((p) => (
                <RailRow
                  key={p.id}
                  to={`/explore/essays?open=${encodeURIComponent(p.id)}`}
                  title={p.label}
                  meta={p.uni}
                  figure={p.words ? `${p.words} words` : undefined}
                />
              ))}
            </Rail>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}

function SectionHead({ id, eyebrow, title }: { id?: string; eyebrow: string; title: string }) {
  return (
    <div className="mb-5">
      <p className="text-[11.5px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">{eyebrow}</p>
      <h2 id={id} className="mt-1.5 font-display text-[1.6rem] font-semibold tracking-[-0.025em] text-foreground">
        {title}
      </h2>
    </div>
  );
}

function Rail({
  title,
  note,
  more,
  loading,
  empty,
  children,
}: {
  title: string;
  note?: string;
  more: { to: string; label: string };
  loading: boolean;
  empty: string;
  children: ReactNode;
}) {
  const rows = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <header className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h3 className="font-display text-[1.05rem] font-semibold tracking-[-0.015em] text-foreground">{title}</h3>
          {note && <p className="mt-0.5 text-[12.5px] text-muted-foreground">{note}</p>}
        </div>
        <Link to={more.to} className="inline-flex shrink-0 items-center gap-1 pt-0.5 text-[13px] font-medium text-primary hover:underline">
          {more.label}
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </header>
      {loading ? (
        <div className="space-y-3 px-5 py-4" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-9 animate-pulse rounded-lg bg-muted/70" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="px-5 py-5 text-[13.5px] text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border">{rows}</ul>
      )}
    </section>
  );
}

function RailRow({ to, title, meta, figure }: { to: string; title: string; meta: string; figure?: string }) {
  return (
    <li>
      <Link to={to} className="group flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-muted/60">
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-medium text-foreground">{title}</span>
          <span className="block truncate text-[12.5px] text-muted-foreground">{meta}</span>
        </span>
        {figure ? (
          <span className="shrink-0 font-display text-[14px] font-semibold tabular-nums text-foreground">{figure}</span>
        ) : (
          <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-px group-hover:translate-x-px" aria-hidden />
        )}
      </Link>
    </li>
  );
}
