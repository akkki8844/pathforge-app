/**
 * Hand-written fallback Journey used when the AI gateway is unavailable.
 *
 * Why this file exists at all: `index.ts` used to synthesise its fallback by
 * string-interpolating the major into a loop — "Foundation Computer Science
 * task 1", "A concrete Computer Science deliverable". That is what a student
 * saw whenever the gateway timed out or rate-limited, and it reads as a broken
 * product rather than a degraded one.
 *
 * Why it is a separate module: Deno edge functions cannot import from `src/`,
 * so the real template libraries in `src/data/journey/*` are unreachable here.
 * This is a compact port written in the same voice: every task names a real
 * thing to do, and every `outcome` is an artefact a human could actually
 * upload. Nothing here is generated from a format string.
 *
 * Shape is deliberately identical to what the AI is asked to return (see the
 * JSON contract in `index.ts`) and structurally assignable to `LevelTask` in
 * `src/lib/journeyLevels.ts`, because the client renders both through the same
 * component with no discriminator.
 */

export type FallbackCategory =
  | "academics"
  | "activities"
  | "leadership"
  | "competitions"
  | "test_prep"
  | "research"
  | "application";

export interface FallbackMicroStep {
  label: string;
  detail: string;
}

export interface FallbackTask {
  id: string;
  level: 1 | 2 | 3 | 4 | 5;
  category: FallbackCategory;
  title: string;
  why: string;
  outcome: string;
  timeEstimate: string;
  microSteps: FallbackMicroStep[];
  link?: string;
  linkLabel?: string;
}

export interface FallbackCtx {
  major: string;
  country: string;
  curriculum: string;
  grade: string;
  targetUniversity: string;
}

// ── Context helpers ──────────────────────────────────────────────────────

/**
 * A noun phrase that survives being dropped mid-sentence. Onboarding stores
 * "Undecided" for students who have not picked (and the 2026-05 migration
 * rewrote several retired majors to exactly that), so interpolating the raw
 * value would produce "the hardest courses your school offers in Undecided".
 */
const fieldName = (major: string): string => {
  const m = (major || "").trim();
  if (!m || /^(undecided|unsure|not sure|other|none|general|n\/?a)$/i.test(m)) {
    return "your intended field";
  }
  return m;
};

/**
 * The entrance test that actually matters where the student lives. Every
 * branch has to survive being dropped into "a full timed mock of ___", so none
 * of them may end in a clause or repeat the word "paper".
 */
const testName = (country: string): string => {
  const c = (country || "").toLowerCase();
  if (c.includes("india")) return "the JEE, NEET or SAT";
  if (c.includes("united states") || c === "usa" || c === "us") return "the SAT or ACT";
  if (c.includes("united kingdom") || c === "uk" || c.includes("england")) {
    return "your A-Level or IB papers";
  }
  return "the SAT or your national entrance exam";
};

/** Only names the curriculum when we actually know it. */
const curriculumPhrase = (curriculum: string): string =>
  curriculum ? `your ${curriculum} course catalogue` : "your school's full course catalogue";

const targetPhrase = (targetUniversity: string): string =>
  targetUniversity || "each school on your list";

// ── The 25-task general roadmap (5 per level) ────────────────────────────
//
// Written to be true for any discipline. The discipline-specific swaps below
// replace two of these, so slot ordering inside each level is load-bearing:
// the competitions task must stay where it is or the level reads oddly once a
// spike is substituted in.

const generalTasks = (c: FallbackCtx): FallbackTask[] => {
  const field = fieldName(c.major);
  return [
    // ── Level 1 · Foundation ─────────────────────────────────────────────
    {
      id: "fallback-l1-rigor",
      level: 1,
      category: "academics",
      title: `Take the hardest courses your school offers in ${field}`,
      why: "Course rigour is the first thing an admissions reader checks, and it is the one part of your file you cannot retroactively add in your final year.",
      outcome: "A confirmed timetable on the highest track available to you, plus your first graded assessment at or above 90%.",
      timeEstimate: "1 term",
      microSteps: [
        { label: "Research", detail: `Ask your counsellor for ${curriculumPhrase(c.curriculum)}, including the courses that need teacher approval.` },
        { label: "Select", detail: "Take the highest track you can carry without the rest of your grades slipping — a B in an advanced course is not worth a wrecked average." },
        { label: "Execute", detail: "Book one 90-minute review block per hard subject per week from week one, not from the first bad test." },
        { label: "Present", detail: "Log every reported grade in Outcomes so the trend is visible, not just the final number." },
      ],
      link: "/outcomes",
      linkLabel: "Log grades",
    },
    {
      id: "fallback-l1-diagnostic",
      level: 1,
      category: "test_prep",
      title: `Sit a full timed mock of ${testName(c.country)} and log the score`,
      why: "A baseline is the only thing that tells you whether you need 60 hours of prep or 300. Skip it and you either over-prepare and lose a project, or under-prepare and lose a score band.",
      outcome: "One completed timed paper, scored, with a written breakdown of which sections lost the most marks.",
      timeEstimate: "1 week",
      microSteps: [
        { label: "Research", detail: "Download an official practice paper. Never use a third-party imitation for the diagnostic — the scale will lie to you." },
        { label: "Select", detail: "Block one uninterrupted morning. A paused test gives you a score you cannot plan against." },
        { label: "Execute", detail: "Sit it start to finish with the real section timings and the real break." },
        { label: "Present", detail: "Log the score in Outcomes and write down the two topics that cost you the most marks." },
      ],
      link: "/outcomes",
      linkLabel: "Log score",
    },
    {
      id: "fallback-l1-course",
      level: 1,
      category: "academics",
      title: `Finish one university-run online course in ${field} and earn the graded certificate`,
      why: "A completed certificate from a real university department proves you can carry a syllabus nobody forced on you — the nearest thing to a college transcript you can produce this early.",
      outcome: "A verified certificate from a named university course, plus your notes, code or worked assignments in one place.",
      timeEstimate: "8-12 weeks",
      microSteps: [
        { label: "Research", detail: "Search edX and Coursera for courses run by an actual university department rather than a content studio." },
        { label: "Select", detail: "Choose one with graded assignments and real deadlines. Fully self-paced courses are abandoned far more often than they are finished." },
        { label: "Execute", detail: "Five hours a week on the same two evenings, for the whole run. Treat it like a timetabled class." },
        { label: "Present", detail: "Save the verified certificate and write two paragraphs on what genuinely surprised you." },
      ],
      link: "https://www.edx.org/",
      linkLabel: "edX",
    },
    {
      id: "fallback-l1-reading",
      level: 1,
      category: "activities",
      title: `Read three serious books or long-form sources in ${field} and publish one honest review`,
      why: "Reading a field before you claim it is what separates a genuine interest from a stated one, and the review leaves you something to point at.",
      outcome: "A published 800-word review that argues with the book rather than summarising it.",
      timeEstimate: "6-8 weeks",
      microSteps: [
        { label: "Research", detail: "Ask a teacher in the subject what they would hand a curious sixteen-year-old. You will get better titles than any listicle." },
        { label: "Select", detail: "Pick one you expect to disagree with. Agreement makes for a dull review and a duller reader." },
        { label: "Execute", detail: "Thirty minutes a day, with a running file of the passages you would push back on." },
        { label: "Present", detail: "Publish it on LinkedIn or your own site and send it to the teacher who recommended the book." },
      ],
    },
    {
      id: "fallback-l1-room",
      level: 1,
      category: "activities",
      title: `Find the one group near you already doing real work in ${field}, and turn up every week`,
      why: "Almost every later signal — competitions, research placements, letters — arrives through a room you were already in. The early years are for finding that room.",
      outcome: "Eight consecutive weeks of attendance at one group, and one named person there who knows what you are working on.",
      timeEstimate: "8 weeks, then ongoing",
      microSteps: [
        { label: "Research", detail: "List every school society, city meetup, university outreach programme and library group that touches the field." },
        { label: "Select", detail: "Pick the one that meets weekly. Monthly groups rarely turn into relationships." },
        { label: "Execute", detail: "Attend eight sessions in a row and volunteer once for the job nobody wants." },
        { label: "Present", detail: "Log the hours in Activities and record who runs it — that is the person you will email in two years." },
      ],
      link: "/activities",
      linkLabel: "Log activity",
    },

    // ── Level 2 · Exploration ────────────────────────────────────────────
    {
      id: "fallback-l2-subfield",
      level: 2,
      category: "activities",
      title: `Narrow ${field} down to one sub-field you can name in a single sentence`,
      why: "\"I want to study biology\" is a category. \"I work on antibiotic resistance in soil bacteria\" is a person. Readers only remember the second one.",
      outcome: "A one-page brief naming your sub-field, three open questions inside it, and the three people whose work you follow.",
      timeEstimate: "3-4 weeks",
      microSteps: [
        { label: "Research", detail: "Read six months of a field newsletter or a journal's contents pages and mark what you actually reread." },
        { label: "Select", detail: "Choose the sub-field you keep returning to, not the one that sounds most impressive at dinner." },
        { label: "Execute", detail: "Trace three researchers or practitioners working in it and read one accessible piece by each." },
        { label: "Present", detail: "Write the brief and revisit it each term. It quietly becomes the spine of your personal statement." },
      ],
    },
    {
      id: "fallback-l2-competition",
      level: 2,
      category: "competitions",
      title: `Enter one externally judged competition in ${field} this cycle`,
      why: "Internal school prizes cannot be verified. An external competition puts your work in front of judges who do not know your name — the only kind of result an application can lean on.",
      outcome: "A submitted entry with its confirmation, and the judges' feedback or result archived.",
      timeEstimate: "One contest cycle",
      microSteps: [
        { label: "Research", detail: "Find the national body that runs the recognised olympiad, fair or contest in your subject." },
        { label: "Select", detail: "Register for the earliest deadline in the next six months. Later ones quietly become next year's excuse." },
        { label: "Execute", detail: "Work backwards from the deadline in weekly milestones, with the submission finished two weeks early." },
        { label: "Present", detail: "Keep the entry, the confirmation and the result together in one folder you can screenshot." },
      ],
    },
    {
      id: "fallback-l2-run-something",
      level: 2,
      category: "leadership",
      title: "Run something small that would not exist without you",
      why: "Founding a club is the most over-claimed line on any activity list. What survives scrutiny is a thing that ran on a schedule and had people in it who were not already your friends.",
      outcome: "Six sessions delivered, an attendance record, and one piece of written feedback from someone who came.",
      timeEstimate: "6-8 weeks",
      microSteps: [
        { label: "Research", detail: "Find the gap: a study group, a tutoring hour, a reading circle, a repair desk — something your school genuinely lacks." },
        { label: "Select", detail: "Choose the smallest version that still helps someone every week." },
        { label: "Execute", detail: "Run it six weeks straight. At this stage consistency counts for more than scale." },
        { label: "Present", detail: "Keep an attendance sheet and a few photos, and log the hours in Activities." },
      ],
      link: "/activities",
      linkLabel: "Log activity",
    },
    {
      id: "fallback-l2-weak-topics",
      level: 2,
      category: "test_prep",
      title: "Close the two topics that cost you the most marks on your diagnostic",
      why: "Score gains come from your weakest few topics, not from another full paper. Most students do the opposite because full papers feel more like work.",
      outcome: "A re-sat timed section on those topics with the error rate at least halved, both scores recorded.",
      timeEstimate: "4 weeks",
      microSteps: [
        { label: "Research", detail: "Pull your diagnostic apart and group every mistake by topic rather than by question number." },
        { label: "Select", detail: "Take the two topics with the most lost marks and deliberately ignore everything else for now." },
        { label: "Execute", detail: "One topic a week: forty questions, and every wrong answer reviewed the same day you get it wrong." },
        { label: "Present", detail: "Re-sit that section under time and log both scores in Outcomes so the delta is on record." },
      ],
      link: "/outcomes",
      linkLabel: "Log score",
    },
    {
      id: "fallback-l2-practitioner",
      level: 2,
      category: "activities",
      title: `Interview or shadow one person who works in ${field} for a living`,
      why: "One honest conversation with a practitioner will confirm or kill your major faster than a year of reading, and it hands you a specific detail no other applicant has.",
      outcome: "Written notes from a 30-minute conversation, plus a thank-you note that keeps the door open.",
      timeEstimate: "3 weeks",
      microSteps: [
        { label: "Research", detail: "List ten people within reach: alumni, parents' colleagues, local university staff, your teachers' own contacts." },
        { label: "Select", detail: "Email five with a three-sentence ask and one specific question. One reply from five is a normal, good rate." },
        { label: "Execute", detail: "Ask what the work is like on a bad day, and what they wish they had learned earlier." },
        { label: "Present", detail: "Send the thank-you within a day and write up what the conversation changed your mind about." },
      ],
    },

    // ── Level 3 · Building ───────────────────────────────────────────────
    {
      id: "fallback-l3-artefact",
      level: 3,
      category: "activities",
      title: `Build one thing in ${field} that a stranger uses, reads or benefits from`,
      why: "A finished artefact with an audience is the difference between an applicant who has studied a field and one who has already worked in it.",
      outcome: "A public artefact — a product, dataset, exhibition, report or service — with evidence that people outside your school engaged with it.",
      timeEstimate: "10-14 weeks",
      microSteps: [
        { label: "Research", detail: "Pick a problem you personally run into, not one you read about. You will need the motivation in week seven." },
        { label: "Select", detail: "Scope it to what you could finish in ten weeks, then cut that in half." },
        { label: "Execute", detail: "Ship a rough version inside four weeks, then spend six getting it in front of actual people." },
        { label: "Present", detail: "Publish a write-up: the problem, what you made, how people responded, and what broke." },
      ],
    },
    {
      id: "fallback-l3-role",
      level: 3,
      category: "leadership",
      title: "Take a role with a name, a budget or a rota attached — not just membership",
      why: "\"Member\" is invisible on an activity list. A role with real responsibility produces the specifics — numbers, decisions, a handover — that an essay can actually use.",
      outcome: "A titled role held for at least two terms, with one measurable thing you changed while holding it.",
      timeEstimate: "2 terms",
      microSteps: [
        { label: "Research", detail: "Look at the groups you already attend and find out which roles turn over this year." },
        { label: "Select", detail: "Take the role nobody wants — treasurer, logistics, outreach. Those are the ones with real decisions in them." },
        { label: "Execute", detail: "Pick one metric — attendance, funds raised, sessions run — and move it on purpose." },
        { label: "Present", detail: "Write the handover document. It doubles as the evidence of what you actually ran." },
      ],
    },
    {
      id: "fallback-l3-real-project",
      level: 3,
      category: "research",
      title: "Get onto a real research or professional project as the junior person",
      why: "Being the least experienced person on a real project teaches more than leading a school one, and a supervisor who watched you work writes a far better letter than a teacher who watched you sit.",
      outcome: "A named contribution to a real project, plus a supervisor who has agreed in writing to speak to your work.",
      timeEstimate: "3-5 months",
      microSteps: [
        { label: "Research", detail: "List the universities, hospitals, firms, studios, NGOs or labs within travelling distance and find their outreach or volunteer pages." },
        { label: "Select", detail: "Email fifteen with a short message that names their actual work. Two replies is a good return." },
        { label: "Execute", detail: "Do the boring assigned task exceptionally well for the first month before you ask for anything more interesting." },
        { label: "Present", detail: "Ask for written confirmation of your role and dates before you leave, while they still remember you." },
      ],
    },
    {
      id: "fallback-l3-second-attempt",
      level: 3,
      category: "competitions",
      title: "Go back to the same competition and beat last year's result",
      why: "Improvement on a fixed external scale is the most credible story you can tell. One entry looks like curiosity; two with a jump between them looks like a trajectory.",
      outcome: "A second result on the same contest, with both years' results side by side in one document.",
      timeEstimate: "One contest cycle",
      microSteps: [
        { label: "Research", detail: "Read last year's feedback or scorecard properly instead of filing it and moving on." },
        { label: "Select", detail: "Pick the single dimension you were marked down on and aim the whole cycle at it." },
        { label: "Execute", detail: "Start twelve weeks out and get someone experienced to tear apart the draft entry at week eight." },
        { label: "Present", detail: "Put both results in one document. The delta is the point, not the placement." },
      ],
    },
    {
      id: "fallback-l3-score-band",
      level: 3,
      category: "test_prep",
      title: "Hit your target score band, then stop",
      why: "Past a certain band another twenty points buys almost nothing, while the eighty hours it costs would have bought a real project. Knowing when to stop is strategy, not laziness.",
      outcome: "An official score at or above your target band, and a written decision to stop or retake.",
      timeEstimate: "8-10 weeks",
      microSteps: [
        { label: "Research", detail: `Look up the middle-50% score range for the courses you actually intend to apply to at ${targetPhrase(c.targetUniversity)}.` },
        { label: "Select", detail: "Set the band, book the sitting, and put the date in your calendar before you start prepping." },
        { label: "Execute", detail: "Two full timed papers a fortnight for eight weeks, each fully reviewed the next day." },
        { label: "Present", detail: "Log the official score in Outcomes and reallocate the freed hours to your project." },
      ],
      link: "/outcomes",
      linkLabel: "Log score",
    },

    // ── Level 4 · Differentiation ────────────────────────────────────────
    {
      id: "fallback-l4-original-work",
      level: 4,
      category: "research",
      title: `Produce one piece of original work in ${field} and put it in front of reviewers`,
      why: "Original work assessed by someone outside your school is the hardest signal to fake, and the one that most reliably separates strong applicants from very strong ones.",
      outcome: "A completed paper, study, portfolio or build submitted to a reviewed venue — a journal, fair, exhibition or conference — with the submission record kept.",
      timeEstimate: "5-8 months",
      microSteps: [
        { label: "Research", detail: "Find the venues that genuinely accept secondary-school work in your field, and read two accepted entries end to end." },
        { label: "Select", detail: "Pick one with a deadline five to eight months out, so there is room for the first version to fail." },
        { label: "Execute", detail: "Hold a weekly slot with your mentor and keep a dated log of every result, including the ones that did not work." },
        { label: "Present", detail: "Submit early and archive the reviewers' comments — they are worth as much as the outcome." },
      ],
    },
    {
      id: "fallback-l4-succession",
      level: 4,
      category: "leadership",
      title: "Hand what you built to the person who will run it after you",
      why: "Anything that dies when you graduate was a project. Anything that survives you is an institution, and a reader can tell which one they are looking at in a single line.",
      outcome: "A named successor who has already run one full cycle, plus a written handover covering process, contacts and money.",
      timeEstimate: "1 term",
      microSteps: [
        { label: "Research", detail: "Identify two juniors who have already done the work without being asked to." },
        { label: "Select", detail: "Choose one and start giving away decisions a full term before you leave." },
        { label: "Execute", detail: "Shadow-run one complete cycle with them leading and you only answering questions." },
        { label: "Present", detail: "Write the handover and record the year-on-year numbers for the group." },
      ],
    },
    {
      id: "fallback-l4-reach",
      level: 4,
      category: "activities",
      title: "Turn your best work into something other people cite, use or attend",
      why: "Reach is what turns a good project into a measurable one. \"I built it\" is a claim; \"four hundred students used it\" is a fact.",
      outcome: "A documented reach number — users, attendees, downloads, readers or beneficiaries — with dated evidence.",
      timeEstimate: "8-10 weeks",
      microSteps: [
        { label: "Research", detail: "Find where the people who need your work already gather, online and locally." },
        { label: "Select", detail: "Pick two channels and commit to them for eight weeks instead of spraying across five." },
        { label: "Execute", detail: "Ask three organisations to share it directly. A direct ask outperforms posting by an order of magnitude." },
        { label: "Present", detail: "Screenshot the analytics or the attendance record with the date visible." },
      ],
    },
    {
      id: "fallback-l4-national",
      level: 4,
      category: "competitions",
      title: `Reach a national-level round, award or ranked placement in ${field}`,
      why: "National-level anything can be verified by a committee in seconds, and it is the level at which a spike stops being local.",
      outcome: "A certificate, ranking or published result list with your name at national stage or above.",
      timeEstimate: "6-9 months",
      microSteps: [
        { label: "Research", detail: "Map the qualification path: which regional round feeds the national one, and on what dates." },
        { label: "Select", detail: "Commit to one track. Splitting across three contests reliably produces three near-misses." },
        { label: "Execute", detail: "Train against past papers or past winning entries specifically, not against general practice." },
        { label: "Present", detail: "Save the official results page — a list with your name on it, not only the certificate." },
      ],
    },
    {
      id: "fallback-l4-letters",
      level: 4,
      category: "application",
      title: "Build the relationships that will write your letters, a year before you need them",
      why: "The strongest recommendation letters come from adults who watched you struggle with something hard for a year. That cannot be manufactured in the October of your final year.",
      outcome: "Two teachers and one external mentor who know your work in detail, each with a brag sheet prepared for them.",
      timeEstimate: "2 terms",
      microSteps: [
        { label: "Research", detail: "List every adult who has seen you do difficult work, not just seen you do well." },
        { label: "Select", detail: "Choose two teachers in different subjects and one supervisor, coach or mentor from outside school." },
        { label: "Execute", detail: "Turn up to office hours with real questions once a fortnight, and send them what you produce." },
        { label: "Present", detail: "Write a one-page brag sheet each: projects, dates, and the specific moments they personally witnessed." },
      ],
    },

    // ── Level 5 · Elite ──────────────────────────────────────────────────
    {
      id: "fallback-l5-thesis",
      level: 5,
      category: "application",
      title: "Compress your record into one sentence and test it on a stranger",
      why: "Every file gets summarised in one line by the reader who presents it to committee. If you do not write that line, someone else will, and theirs will be worse.",
      outcome: "A one-sentence positioning statement your existing record already proves, checked against your activity list line by line.",
      timeEstimate: "2 weeks",
      microSteps: [
        { label: "Research", detail: "Lay every activity, award and project out on one page in date order." },
        { label: "Select", detail: "Find the thread that already runs through your strongest five. Do not invent one that is not there." },
        { label: "Execute", detail: "Write the sentence, then demote anything in your top slots that fails to support it." },
        { label: "Present", detail: "Read it to someone who does not know you and ask them what they think you do." },
      ],
    },
    {
      id: "fallback-l5-essay",
      level: 5,
      category: "application",
      title: "Draft the personal statement around one scene, not one summary",
      why: "The essays that work are built from a specific hour a reader can picture. The ones that fail list achievements the rest of the file already contains.",
      outcome: "A complete first draft built on a single concrete scene, with two rounds of feedback logged and a full rewrite after them.",
      timeEstimate: "6-8 weeks",
      microSteps: [
        { label: "Research", detail: "Read three published essays from applicants to your target course and mark exactly where each one becomes specific." },
        { label: "Select", detail: "Choose the moment something went wrong and you kept going. It carries further than the win does." },
        { label: "Execute", detail: "Write the scene first and the reflection last. Cut every sentence a stranger could also have written." },
        { label: "Present", detail: "Get feedback from one person who knows you and one who does not, then rewrite from a blank page." },
      ],
    },
    {
      id: "fallback-l5-ceiling",
      level: 5,
      category: "research",
      title: "Take your strongest project one level up — publication, exhibition or real deployment",
      why: "By this point the question is no longer whether you can do the work but how far you took it. The ceiling of your best project is the ceiling of your file.",
      outcome: "A published, exhibited, funded or deployed outcome built from work you have already done.",
      timeEstimate: "4-6 months",
      microSteps: [
        { label: "Research", detail: "Ask your mentor what the next legitimate venue up from your current one actually is." },
        { label: "Select", detail: "Pick one target and one backup with different deadlines, so a rejection does not end the cycle." },
        { label: "Execute", detail: "Rework the piece to that venue's real standard. Read its guidelines as a specification, not a suggestion." },
        { label: "Present", detail: "Archive the acceptance, the listing or the deployment link." },
      ],
    },
    {
      id: "fallback-l5-teach",
      level: 5,
      category: "activities",
      title: `Teach what you have learned in ${field} to the cohort behind you, and let them keep it`,
      why: "Teaching is where depth becomes visible — you cannot teach something you only performed. It also produces the succession story that makes a spike look permanent rather than personal.",
      outcome: "A taught cohort — a class, workshop series or training programme — with a roster, your materials, and at least one participant's own result.",
      timeEstimate: "1 term",
      microSteps: [
        { label: "Research", detail: "Find the group one or two years behind you that needs exactly what you learned the hard way." },
        { label: "Select", detail: "Design six sessions with a concrete outcome each, not a lecture series." },
        { label: "Execute", detail: "Run it, collect feedback after session three, and change the second half based on what they say." },
        { label: "Present", detail: "Keep the roster and materials, and record what your participants went on to do." },
      ],
    },
    {
      id: "fallback-l5-school-list",
      level: 5,
      category: "application",
      title: "Finalise a school list where every name has a reason attached",
      why: "Lists built from rankings produce generic \"why us\" essays and readers spot them instantly. A list built from named courses, labs and faculty writes those essays for you.",
      outcome: "A banded, finished list with two specific courses or people per school and one line on why you fit.",
      timeEstimate: "4-6 weeks",
      microSteps: [
        { label: "Research", detail: `Read the actual course catalogue and department pages for ${targetPhrase(c.targetUniversity)}, not the marketing site.` },
        { label: "Select", detail: "Band the list honestly against your real grades and scores, including safeties you would genuinely attend." },
        { label: "Execute", detail: "For each school name two courses, one lab, group or society, and one faculty member whose work you can describe." },
        { label: "Present", detail: "Track deadlines, test policies and financial-aid forms in one sheet you check weekly." },
      ],
    },
  ];
};

// ── Discipline-specific swaps ────────────────────────────────────────────
//
// Deliberately light: two tasks per family, at the two levels where the
// generic version is weakest (the first external competition, and the
// national-level spike). Everything else in the roadmap is genuinely
// field-agnostic and gets worse, not better, if it is forced to name a
// programme. Links appear only where the URL is a stable official page —
// the same rule the AI prompt in `index.ts` imposes on the model.

type SpikeFamily =
  | "computing"
  | "engineering"
  | "life_health"
  | "physical_math"
  | "business"
  | "law_policy"
  | "writing_media"
  | "creative"
  | "environment";

/** Ordered most-specific-first: compound majors must beat the words inside them. */
const FAMILY_RULES: ReadonlyArray<readonly [RegExp, SpikeFamily]> = [
  [/\b(bio-?medical|bio-?engineering|chemical\s+eng\w*|aero(space|nautic\w*)|civil\s+eng\w*|structural\s+eng\w*|mechanical\s+eng\w*|mechatronic\w*|electrical\s+eng\w*|electronics?|computer\s+eng\w*|robotics|manufactur\w*\s+eng\w*|engineering)\b/i, "engineering"],
  [/\b(environment\w*|ecolog\w*|sustainab\w*|climate|conservation|earth\s+scien\w*|geolog\w*|oceanograph\w*|marine\s+scien\w*|forestr\w*)\b/i, "environment"],
  [/\b(cyber\s?securit\w*|information\s+securit\w*|infosec|data\s+scien\w*|machine\s+learning|artificial\s+intelligence|deep\s+learning|computer\s+scien\w*|software|programming|information\s+technolog\w*|comp\s?sci|\bcs\b|\bai\b)\b/i, "computing"],
  [/\b(pre-?med|medicine|medical|mbbs|surgeon|physician|dentist\w*|dental|veterinar\w*|pharmac\w*|nurs\w*|midwif\w*|biolog\w*|biotech\w*|life\s+scien\w*|genetic\w*|microbiolog\w*|biochem\w*|public\s+health|epidemiolog\w*|neuroscien\w*|psycholog\w*)\b/i, "life_health"],
  [/\b(math\w*|actuarial|physic\w*|astrophysic\w*|astronom\w*|quantum|chemist\w*|materials\s+scien\w*)\b/i, "physical_math"],
  [/\b(econom\w*|financ\w*|account\w*|business|management|entrepreneur\w*|marketing|commerce|\bmba\b|supply\s+chain|hospitality)\b/i, "business"],
  [/\b(law|legal|pre-?law|jurisprudence|llb|barrister|solicitor|politic\w*|international\s+relations|public\s+polic\w*|government|diplomac\w*|public\s+administration)\b/i, "law_policy"],
  [/\b(architect\w*|design|fine\s+arts?|studio\s+art|illustrat\w*|animation|graphic\w*|fashion|interior\s+design|visual\s+arts?|photograph\w*|music|theat\w*|drama|dance|acting|performing\s+arts|film)\b/i, "creative"],
  [/\b(journalis\w*|communicat\w*|media\s+studies|broadcast\w*|public\s+relations|english|literature|histor\w*|philosoph\w*|classics|education|teaching|pedagog\w*)\b/i, "writing_media"],
];

const detectFamily = (major: string): SpikeFamily | null => {
  const m = (major || "").trim();
  if (!m) return null;
  for (const [pattern, family] of FAMILY_RULES) {
    if (pattern.test(m)) return family;
  }
  return null;
};

/** A spike task plus the id of the general task it stands in for. */
interface Spike {
  replaces: string;
  task: FallbackTask;
}

const SPIKES: Record<SpikeFamily, Spike[]> = {
  computing: [
    {
      replaces: "fallback-l2-competition",
      task: {
        id: "fallback-computing-l2-usaco",
        level: 2,
        category: "competitions",
        title: "Enter a USACO contest and clear Bronze",
        why: "A USACO division is a fact rather than a claim — it is published, it is dated, and promotion happens in public. No self-reported project matches that.",
        outcome: "Bronze promotion showing on your USACO results page, with the accepted solutions kept in a repo.",
        timeEstimate: "6 weeks of prep plus one contest cycle",
        microSteps: [
          { label: "Research", detail: "Register at usaco.org. Contests run monthly through the winter and are open to anyone, anywhere." },
          { label: "Select", detail: "Work the Bronze module of the USACO Guide: complete search, simulation, ad-hoc problems." },
          { label: "Execute", detail: "Take every contest in the window, not just one — promotion is decided mid-contest, so one attempt caps you." },
          { label: "Present", detail: "Screenshot the results page and commit your accepted solutions with short explanations." },
        ],
        link: "https://usaco.org/",
        linkLabel: "USACO",
      },
    },
    {
      replaces: "fallback-l4-national",
      task: {
        id: "fallback-computing-l4-rating",
        level: 4,
        category: "competitions",
        title: "Reach USACO Gold, or a Codeforces rating above 1600",
        why: "Gold and Expert are the thresholds where a computing application stops being about enthusiasm and starts being about demonstrated algorithmic depth.",
        outcome: "A Gold promotion or a 1600+ rating, captured with the full rating-history graph.",
        timeEstimate: "5-8 months of sustained practice",
        microSteps: [
          { label: "Research", detail: "Map the Gold syllabus honestly: dynamic programming, graphs, shortest paths, trees, prefix sums." },
          { label: "Select", detail: "One topic per fortnight, and do not move on until you can solve two unseen problems on it unassisted." },
          { label: "Execute", detail: "Enter every rated contest. Rating only moves under real time pressure, never during practice." },
          { label: "Present", detail: "Keep a public solutions repo organised by topic — it works as a portfolio on its own." },
        ],
        link: "https://codeforces.com/",
        linkLabel: "Codeforces",
      },
    },
  ],
  engineering: [
    {
      replaces: "fallback-l2-competition",
      task: {
        id: "fallback-engineering-l2-robotics",
        level: 2,
        category: "competitions",
        title: "Join a FIRST Robotics or equivalent build team and own one subsystem",
        why: "Engineering admissions want evidence you have worked to a deadline inside a team where parts fail. A build season supplies exactly that, and it is externally scheduled so you cannot quietly drop it.",
        outcome: "One subsystem you designed, built and debugged, documented in the team's engineering notebook with your name on those pages.",
        timeEstimate: "One build season (6-10 weeks)",
        microSteps: [
          { label: "Research", detail: "Find your nearest FIRST team at firstinspires.org, or the local equivalent — F1 in Schools and national robotics leagues run the same way." },
          { label: "Select", detail: "Ask for one subsystem — drivetrain, intake, sensing — rather than floating between jobs." },
          { label: "Execute", detail: "Keep a dated engineering notebook: sketches, the tolerances you got wrong, and every revision." },
          { label: "Present", detail: "Photograph the CAD, the built part and the failure that taught you the most." },
        ],
        link: "https://www.firstinspires.org/",
        linkLabel: "FIRST",
      },
    },
    {
      replaces: "fallback-l4-national",
      task: {
        id: "fallback-engineering-l4-isef",
        level: 4,
        category: "competitions",
        title: "Take an engineering build to an ISEF-affiliated fair and place",
        why: "ISEF affiliation means a panel of working engineers judged your design against a rubric. It is the closest thing to peer review available before university.",
        outcome: "A placement or finalist slot at an affiliated regional or national fair, with the abstract and judging feedback kept.",
        timeEstimate: "6-9 months",
        microSteps: [
          { label: "Research", detail: "Find your ISEF-affiliated regional fair and read its category rules before you choose a project." },
          { label: "Select", detail: "Pick a build with a measurable performance claim — efficiency, load, error — that you can defend with data." },
          { label: "Execute", detail: "Test it properly: repeated trials, controls, and error bars. Judges probe methodology before novelty." },
          { label: "Present", detail: "Rehearse the five-minute defence with someone who will interrupt you, then archive the abstract and feedback." },
        ],
        link: "https://www.societyforscience.org/isef/",
        linkLabel: "Regeneron ISEF",
      },
    },
  ],
  life_health: [
    {
      replaces: "fallback-l2-competition",
      task: {
        id: "fallback-life-l2-olympiad",
        level: 2,
        category: "competitions",
        title: "Sit the USA Biology Olympiad open exam, or your country's national biology olympiad",
        why: "A biology olympiad score is external, standardised and impossible to inflate — the counterweight to a health-sciences file that is otherwise all volunteering hours.",
        outcome: "A recorded olympiad score, plus a topic-by-topic breakdown of where you lost marks.",
        timeEstimate: "10-12 weeks of prep",
        microSteps: [
          { label: "Research", detail: "Find the registration route: USABO runs through schools, and most countries run a national equivalent with a similar window." },
          { label: "Select", detail: "Work from Campbell Biology plus past papers. Broad reading without past papers does not move the score." },
          { label: "Execute", detail: "One chapter a week with the corresponding past-paper questions the same weekend." },
          { label: "Present", detail: "Record the score and the topic breakdown, then target the weakest two before the next sitting." },
        ],
      },
    },
    {
      replaces: "fallback-l4-national",
      task: {
        id: "fallback-life-l4-clinical",
        level: 4,
        category: "research",
        title: "Bank 100+ hours of supervised clinical or laboratory contact and produce one written output from it",
        why: "Medical and life-science programmes look for sustained exposure that survived contact with the unglamorous reality, and for evidence you thought about what you saw rather than just attending.",
        outcome: "A signed hours record from one placement, plus a case write-up, poster or literature review your supervisor has read.",
        timeEstimate: "6-9 months",
        microSteps: [
          { label: "Research", detail: "Approach hospitals, clinics, care homes, veterinary practices and university labs — whichever your field actually needs." },
          { label: "Select", detail: "Commit to one place weekly for at least two terms. Six scattered placements read as tourism." },
          { label: "Execute", detail: "Keep a reflective log after each shift: what you saw, what you did not understand, what you looked up afterwards." },
          { label: "Present", detail: "Turn the log into one written output and ask your supervisor to sign the hours before you finish." },
        ],
      },
    },
  ],
  physical_math: [
    {
      replaces: "fallback-l2-competition",
      task: {
        id: "fallback-physmath-l2-amc",
        level: 2,
        category: "competitions",
        title: "Sit the AMC 10/12, the F=ma exam, or your national maths or physics olympiad",
        why: "In the physical sciences the olympiad ladder is the recognised currency. A score on it is the fastest way to be read as quantitatively serious rather than merely keen.",
        outcome: "An official score report from a national-body exam, with your worked solutions to every problem you missed.",
        timeEstimate: "12 weeks of prep",
        microSteps: [
          { label: "Research", detail: "Find the registering body and the sitting date early — most of these run through schools and close registration months ahead." },
          { label: "Select", detail: "Pick the exam that matches your subject and year, and commit to that one ladder." },
          { label: "Execute", detail: "Timed past papers weekly. Rewrite every missed problem from scratch a week later without looking at the solution." },
          { label: "Present", detail: "Keep the score report and a clean solutions notebook for the problems that beat you." },
        ],
      },
    },
    {
      replaces: "fallback-l4-national",
      task: {
        id: "fallback-physmath-l4-invitational",
        level: 4,
        category: "competitions",
        title: "Qualify for the invitational round — AIME, the physics semifinal, or your national olympiad camp",
        why: "Qualifying rounds are a published cut-off, so the achievement needs no explanation and no letter to corroborate it. Very few applicants in any subject have a comparable hard threshold to point at.",
        outcome: "A qualification confirmation or invitational score report, kept with the original qualifying score.",
        timeEstimate: "6-9 months",
        microSteps: [
          { label: "Research", detail: "Look up this year's actual cut-off, not the folklore, and work out the gap from your current score." },
          { label: "Select", detail: "Choose the three topics that generate the most marks at your level and drill those to the exclusion of the rest." },
          { label: "Execute", detail: "Two timed papers a fortnight, then a slow full write-up of every problem you could not finish." },
          { label: "Present", detail: "Archive the qualification email or score report — the cut-off is the story, so keep both numbers." },
        ],
      },
    },
  ],
  business: [
    {
      replaces: "fallback-l2-competition",
      task: {
        id: "fallback-business-l2-wharton",
        level: 2,
        category: "competitions",
        title: "Enter the Wharton Global High School Investment Competition or a DECA event with your own team",
        why: "Business is the easiest field to make unverifiable claims in, so a judged, team-based competition run by a real institution is worth more than a self-described venture.",
        outcome: "A submitted team entry with the strategy document and the judges' feedback archived.",
        timeEstimate: "One competition cycle (10-12 weeks)",
        microSteps: [
          { label: "Research", detail: "Check the Wharton Global Youth site for the competition window; DECA and similar bodies run regional qualifiers." },
          { label: "Select", detail: "Recruit your team before you register, and agree who owns research, modelling and the write-up." },
          { label: "Execute", detail: "Keep a decision log with the reasoning behind every call. Judges mark the reasoning, not the returns." },
          { label: "Present", detail: "Save the final report, the standings and the feedback in one place." },
        ],
        link: "https://globalyouth.wharton.upenn.edu/",
        linkLabel: "Wharton Global Youth",
      },
    },
    {
      replaces: "fallback-l4-national",
      task: {
        id: "fallback-business-l4-revenue",
        level: 4,
        category: "activities",
        title: "Get a venture to real revenue, or place at a national business or economics competition",
        why: "One verified revenue figure or one national placement outranks a page of officer titles, because both are numbers a stranger can check.",
        outcome: "Either a documented revenue figure with a customer count, or a national placement certificate — and the numbers behind it.",
        timeEstimate: "6-9 months",
        microSteps: [
          { label: "Research", detail: "Pick one: a venture with paying customers, or the national round of an economics or business competition." },
          { label: "Select", detail: "If it is the venture, choose something with a price a stranger will actually pay, not a sponsorship." },
          { label: "Execute", detail: "Track revenue, customers and unit economics weekly in one sheet from day one." },
          { label: "Present", detail: "Export the figures with dates visible, and write a one-page account of what you got wrong first." },
        ],
      },
    },
  ],
  law_policy: [
    {
      replaces: "fallback-l2-competition",
      task: {
        id: "fallback-law-l2-debate",
        level: 2,
        category: "competitions",
        title: "Compete on the debate or Model UN circuit for a full season and keep the record",
        why: "Law and policy files live or die on demonstrated argument under pressure. A season's competitive record is the only version of that a reader can verify.",
        outcome: "A season record — tournaments entered, rounds won, any awards — plus one case file you wrote yourself.",
        timeEstimate: "One season",
        microSteps: [
          { label: "Research", detail: "Find the circuit your school or city already feeds into; national associations publish the tournament calendar." },
          { label: "Select", detail: "Choose one format — parliamentary, policy, MUN — and stay in it. Format-hopping stops you from ever improving." },
          { label: "Execute", detail: "Enter at least four tournaments and rewrite your case after every one based on what beat you." },
          { label: "Present", detail: "Keep the tab records and ballots. Judges' ballots are specific evidence in a way a trophy is not." },
        ],
        link: "https://www.speechanddebate.org/",
        linkLabel: "National Speech & Debate Association",
      },
    },
    {
      replaces: "fallback-l4-national",
      task: {
        id: "fallback-law-l4-essay",
        level: 4,
        category: "research",
        title: "Submit to a serious essay prize and take one real policy problem to the people who decide it",
        why: "Sustained written argument is the actual work of law and policy. An external essay prize tests it against strangers, and a real submission to a council or committee proves you can aim it at someone with power.",
        outcome: "A submitted competition essay, plus a written submission, petition or deputation to a real body with the acknowledgement kept.",
        timeEstimate: "5-7 months",
        microSteps: [
          { label: "Research", detail: "Read past winning essays from the prize you are entering — the John Locke Institute publishes theirs — and note the argument structure." },
          { label: "Select", detail: "Pick one local policy question you can get primary evidence on: a bylaw, a budget line, a school-board decision." },
          { label: "Execute", detail: "Draft, then have someone who disagrees with you attack it, then rewrite. Two rounds minimum." },
          { label: "Present", detail: "Keep the submission confirmation and any reply. A reply from a real body outweighs the essay itself." },
        ],
        link: "https://www.johnlockeinstitute.com/",
        linkLabel: "John Locke Institute",
      },
    },
  ],
  writing_media: [
    {
      replaces: "fallback-l2-competition",
      task: {
        id: "fallback-media-l2-byline",
        level: 2,
        category: "activities",
        title: "Get published outside your school, with your name on it",
        why: "Anyone can write for the school paper. An editor who owes you nothing choosing to run your work is external validation, and it is the entry cost for everything later in this field.",
        outcome: "A published piece with a byline in a local paper, established blog, magazine or literary journal.",
        timeEstimate: "8-10 weeks",
        microSteps: [
          { label: "Research", detail: "List ten outlets that publish people your age and read their submission guidelines properly." },
          { label: "Select", detail: "Pitch the three whose recent pieces you could genuinely imagine sitting next to yours." },
          { label: "Execute", detail: "Send a three-paragraph pitch, not a finished piece. Follow up once after ten days, then move on." },
          { label: "Present", detail: "Archive the published link and start a clippings folder — you will need it for portfolios." },
        ],
      },
    },
    {
      replaces: "fallback-l4-national",
      task: {
        id: "fallback-media-l4-scholastic",
        level: 4,
        category: "competitions",
        title: "Submit your strongest writing to the Scholastic Art & Writing Awards or an equivalent national prize",
        why: "Scholastic is the writing award admissions readers in the US recognise on sight, and any national juried prize does the same job: a jury of strangers ranked your work above thousands of others.",
        outcome: "A regional or national award, or at minimum a completed juried submission with the portfolio it required.",
        timeEstimate: "4-6 months",
        microSteps: [
          { label: "Research", detail: "Read the categories and past award-winning pieces at artandwriting.org before choosing what to send." },
          { label: "Select", detail: "Enter your two strongest pieces, not five average ones. Juries read the weakest piece hardest." },
          { label: "Execute", detail: "Revise each through at least three drafts with a teacher or writing group between them." },
          { label: "Present", detail: "Keep the submission record and any award; add the pieces to your clippings portfolio." },
        ],
        link: "https://www.artandwriting.org/",
        linkLabel: "Scholastic Art & Writing Awards",
      },
    },
  ],
  creative: [
    {
      replaces: "fallback-l2-competition",
      task: {
        id: "fallback-creative-l2-portfolio",
        level: 2,
        category: "activities",
        title: "Build a first portfolio of 12 finished pieces and get it critiqued by someone outside your school",
        why: "For art, design, architecture and performance the portfolio or audition is the application. Everything else is context, and an outside critique is the only way to find out where you really are.",
        outcome: "Twelve finished, photographed or recorded pieces, plus written critique notes from a working professional or admissions reviewer.",
        timeEstimate: "4-5 months",
        microSteps: [
          { label: "Research", detail: "Read the portfolio or audition requirements for two schools you would like to attend and work backwards from them." },
          { label: "Select", detail: "Show range deliberately: observational work, developmental work, and pieces that are entirely yours." },
          { label: "Execute", detail: "Finish on a schedule — one piece a fortnight — and photograph or record everything to a consistent standard." },
          { label: "Present", detail: "Take it to a National Portfolio Day event or a local professional and write down every criticism verbatim." },
        ],
        link: "https://nationalportfolioday.org/",
        linkLabel: "National Portfolio Day",
      },
    },
    {
      replaces: "fallback-l4-national",
      task: {
        id: "fallback-creative-l4-juried",
        level: 4,
        category: "competitions",
        title: "Get into a juried show, national award or competitive programme — YoungArts, Scholastic, or a gallery you did not curate",
        why: "A jury that does not know you selecting your work is the only external validation this field offers before college, and it is the line that makes a portfolio credible on paper.",
        outcome: "An acceptance, award or exhibition listing with your name on the programme or results page.",
        timeEstimate: "6-9 months",
        microSteps: [
          { label: "Research", detail: "Shortlist juried opportunities you are genuinely eligible for — YoungArts and Scholastic both publish clear category rules." },
          { label: "Select", detail: "Match your two strongest pieces to the specific brief. Generic submissions are cut first." },
          { label: "Execute", detail: "Prepare the work to exhibition standard: proper documentation, correct file specs, an artist statement that is not filler." },
          { label: "Present", detail: "Archive the acceptance, the programme or catalogue, and installation photos if there was a show." },
        ],
        link: "https://youngarts.org/",
        linkLabel: "YoungArts",
      },
    },
  ],
  environment: [
    {
      replaces: "fallback-l2-competition",
      task: {
        id: "fallback-env-l2-fieldwork",
        level: 2,
        category: "research",
        title: "Run one season of real field monitoring and contribute the data to an open platform",
        why: "Environmental science is fieldwork before it is anything else. Data you personally collected and submitted to a platform other researchers use is verifiable in a way an awareness campaign never is.",
        outcome: "A season of dated observations published to iNaturalist, Zooniverse or a national monitoring scheme, under your account.",
        timeEstimate: "3-4 months",
        microSteps: [
          { label: "Research", detail: "Pick one site you can reach weekly — a stream, a park, a stretch of coast, a rooftop air sensor." },
          { label: "Select", detail: "Choose one variable and one protocol, and read the platform's data standards before your first visit." },
          { label: "Execute", detail: "Sample on the same day each week for a full season. Gaps are what make amateur datasets unusable." },
          { label: "Present", detail: "Upload everything with location and timestamps, then plot the season and write up what the trend shows." },
        ],
        link: "https://www.inaturalist.org/",
        linkLabel: "iNaturalist",
      },
    },
    {
      replaces: "fallback-l4-national",
      task: {
        id: "fallback-env-l4-intervention",
        level: 4,
        category: "leadership",
        title: "Get one measurable environmental change adopted by an institution that is not your school club",
        why: "This field is saturated with awareness projects. A policy, retrofit or programme that an institution actually adopted — with a before and after number — puts you in a much smaller group.",
        outcome: "A written commitment or minuted decision from a school, council, business or NGO, with baseline and post-change measurements.",
        timeEstimate: "6-10 months",
        microSteps: [
          { label: "Research", detail: "Measure the baseline first — waste tonnage, energy use, water, tree canopy. Without it there is no result to claim." },
          { label: "Select", detail: "Choose the single change with the best ratio of impact to resistance, and find out who actually signs it off." },
          { label: "Execute", detail: "Build the case in their language: cost, compliance, risk. Bring a costed proposal, not a petition." },
          { label: "Present", detail: "Get the decision in writing, re-measure after three months, and publish both numbers." },
        ],
      },
    },
  ],
};

/**
 * The 25-task roadmap served when the AI gateway fails.
 *
 * Always returns exactly 25 tasks, five per level, in level order — the client
 * filters this list by the student's current level (`useJourneyData.ts`), so a
 * level that came back short would render as an empty Journey page.
 */
export function buildFallbackTasks(ctx: FallbackCtx): FallbackTask[] {
  const base = generalTasks(ctx);
  const family = detectFamily(ctx.major);
  if (!family) return base;

  const bySwappedId = new Map<string, FallbackTask>();
  for (const spike of SPIKES[family]) bySwappedId.set(spike.replaces, spike.task);
  // Substitution rather than insertion keeps the count at exactly 25 and keeps
  // each level's category mix intact.
  return base.map((task) => bySwappedId.get(task.id) ?? task);
}
