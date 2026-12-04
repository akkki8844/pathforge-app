import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { GraduationCap, ArrowRight, ExternalLink } from "lucide-react";
import { Seo } from "@/components/Seo";
import { ScrollReveal } from "@/components/animations/ScrollReveal";
import { Button } from "@/components/ui/button";

const IVIES = [
  { name: "Brown University", city: "Providence, RI", url: "https://admission.brown.edu/", note: "Open Curriculum — admissions reads for students who can justify designing their own course of study." },
  { name: "Columbia University", city: "New York, NY", url: "https://undergrad.admissions.columbia.edu/", note: "Core Curriculum plus list-style short answers; reading and intellectual habits are explicitly asked for." },
  { name: "Cornell University", city: "Ithaca, NY", url: "https://admissions.cornell.edu/", note: "You apply to a specific undergraduate college, so fit with that college's major is assessed directly." },
  { name: "Dartmouth College", city: "Hanover, NH", url: "https://admissions.dartmouth.edu/", note: "Small, undergraduate-focused; community contribution and teaching-facing recommendations carry weight." },
  { name: "Harvard University", city: "Cambridge, MA", url: "https://college.harvard.edu/admissions", note: "Short supplemental answers reward depth in one or two areas over a long, flat activity list." },
  { name: "Princeton University", city: "Princeton, NJ", url: "https://admission.princeton.edu/", note: "Service and civic engagement are named prompts, not subtext." },
  { name: "University of Pennsylvania", city: "Philadelphia, PA", url: "https://admissions.upenn.edu/", note: "Pre-professional and interdisciplinary; 'why this program' answers must be specific to a school within Penn." },
  { name: "Yale University", city: "New Haven, CT", url: "https://admissions.yale.edu/", note: "Community and collaborative intellect; short 'why Yale' answers leave no room for generic praise." },
];

const STEPS = [
  {
    title: "1. Pick a through-line before you pick activities",
    body:
      "Ivy readers see thousands of applications with strong grades. What separates files is coherence: a recognisable through-line that shows up in coursework, activities, essays and recommendations. Choose one intellectual question or problem you actually care about, then judge every commitment by whether it advances that line. Two deep commitments beat nine shallow ones.",
  },
  {
    title: "2. Make the academic record match the story",
    body:
      "Highly selective admissions is contextual: committees read your transcript against what your school offers. Take the most demanding sequence available in the subjects your through-line depends on, and be able to explain any gap. If your school caps AP/IB access, say so in the additional-information section — unexplained gaps get read as choices.",
  },
  {
    title: "3. Build evidence, not adjectives",
    body:
      "Every claim in an application should be attached to something a stranger could verify: a placement, a publication, a launched project, a headcount you led, a dataset you published, a measurable outcome. 'Passionate about biology' is unverifiable. 'Ran a 14-week soil-microbe study, presented at the state science fair, dataset public on GitHub' is evidence.",
  },
  {
    title: "4. Go niche where competition is thin",
    body:
      "National olympiads are legible but crowded. Selective research programmes, subject-specific competitions, open-source contributions, published writing, small-scale but genuinely useful community projects and paid work all read as adult, and far fewer applicants have them. Depth in an unusual lane distinguishes you faster than a rank in a crowded one.",
  },
  {
    title: "5. Write essays that only you could have written",
    body:
      "The personal statement is a character document, not a résumé restatement. Use one concrete scene and let the reflection do the analytical work. Supplements are a fit test — name courses, labs, professors, traditions and programmes that exist at that specific school, and connect each to something already evidenced elsewhere in your file.",
  },
  {
    title: "6. Manage recommendations deliberately",
    body:
      "Teacher letters at this level are read for specificity. Give each recommender a brag sheet: the through-line, two or three concrete moments from their classroom, and what you hope the letter demonstrates. Ask junior-year teachers in subjects central to your intended major, and ask early.",
  },
  {
    title: "7. Apply strategically across the whole list",
    body:
      "Single-digit admit rates mean no Ivy is a target school for anyone. Build a list where the majority of applications go to schools where your academic profile sits at or above the admitted middle 50%, and treat every Ivy application as an upside bet on a file you would be proud of regardless. Understand each school's early-decision or early-action rules before committing — they are binding at some, not at others.",
  },
];

/** Checked against each school's official pages on this date. */
const REVIEWED = "13 November 2026";

/** Testing policy for applications open now (the 2026–27 cycle). */
const TESTING = [
  { school: "Harvard", policy: "SAT or ACT required. Other exam results are accepted only if you cannot access the SAT or ACT." },
  { school: "Yale", policy: "SAT or ACT required. International leaving exams do not meet the requirement." },
  { school: "Princeton", policy: "Optional for students entering in fall 2027. Required again from the 2027–28 cycle." },
  { school: "Columbia", policy: "Optional for the 2026–27 cycle. Required from the 2027–28 cycle, with waivers on request." },
  { school: "Penn", policy: "SAT or ACT required, with a hardship waiver available." },
  { school: "Cornell", policy: "SAT or ACT required." },
  { school: "Brown", policy: "SAT or ACT required." },
  { school: "Dartmouth", policy: "Required. Applicants from schools outside the US may use AP, IB, A-level or national exam results instead." },
];

/** How each Ivy treats international applicants who ask for financial aid. */
const AID = [
  { school: "Harvard", policy: "Need-blind", note: "Decisions are made without regard to whether you applied for aid; meets demonstrated need." },
  { school: "Yale", policy: "Need-blind", note: "Applies to all applicants regardless of citizenship; meets 100% of demonstrated need." },
  { school: "Princeton", policy: "Need-blind", note: "Meets the full need of admitted international students, as for US students." },
  { school: "Dartmouth", policy: "Need-blind", note: "Meets the demonstrated need of all admitted students, including those from other countries." },
  { school: "Brown", policy: "Need-blind", note: "For international first-year applicants since fall 2025 entry; the CSS Profile is required for aid." },
  { school: "Columbia", policy: "Need-aware", note: "Meets 100% of demonstrated need; aid must be requested when you apply." },
  { school: "Cornell", policy: "Need-aware", note: "The CSS Profile must be filed with your admission application to receive Cornell grant aid at any point." },
  { school: "Penn", policy: "Need-aware", note: "Check Penn's international aid page for how aid is awarded." },
];

const SOURCES = [
  ["Harvard: international applicants", "https://college.harvard.edu/admissions/apply/international-applicants"],
  ["Yale: international students", "https://admissions.yale.edu/international"],
  ["Yale: standardized testing", "https://admissions.yale.edu/standardized-testing"],
  ["Princeton: standardized testing", "https://admission.princeton.edu/apply/standardized-testing"],
  ["Princeton: international students", "https://admission.princeton.edu/apply/international-students"],
  ["Columbia: testing policy", "https://undergrad.admissions.columbia.edu/apply/process/testing"],
  ["Columbia: international financial aid", "https://undergrad.admissions.columbia.edu/apply/international/aid"],
  ["Penn: testing", "https://admissions.upenn.edu/how-to-apply/preparing-your-application/testing"],
  ["Penn: international financial aid", "https://srfs.upenn.edu/financial-aid/international"],
  ["Cornell: first-year applicants", "https://admissions.cornell.edu/how-to-apply/first-year-applicants"],
  ["Cornell: international financial aid", "https://finaid.cornell.edu/first-year-and-transfer-students-international"],
  ["Brown: standardized tests", "https://admission.brown.edu/index.php/first-year/standardized-tests"],
  ["Brown: international financial aid", "https://finaid.brown.edu/apply/first-year-international"],
  ["Dartmouth: testing policy", "https://admissions.dartmouth.edu/apply/testing-policy"],
  ["Dartmouth: international financial aid", "https://financialaid.dartmouth.edu/apply-aid/international-students"],
] as const;

const FAQS = [
  {
    q: "What GPA and test scores do you need to get into an Ivy League college?",
    a: "There is no cut-off. Admitted students cluster near the top of their school's grading scale and, where scores are submitted, in the top few percentiles — but every Ivy publishes a range, not a threshold, and reads it against your school's context. Check the current Common Data Set on each school's institutional research page for the exact admitted middle 50% before you plan around a number.",
  },
  {
    q: "Do you need to be a national-level competitor to get in?",
    a: "No. National recognition helps because it is easy to verify, but it is one form of evidence among many. Sustained, documented work — research, publications, launched projects, paid roles, community impact with real numbers — is read as seriously, and is available to far more students.",
  },
  {
    q: "Does applying early improve your chances at Ivy League schools?",
    a: "Early rounds usually report higher admit rates, but the early pool includes recruited athletes and legacy applicants, so the raw gap overstates the advantage. Early is worth it when a school is a clear first choice and your file is already strong in the autumn; it is not worth submitting an unfinished application.",
  },
  {
    q: "How early should you start preparing?",
    a: "Grade 9 or 10 is when the through-line is cheapest to build, because commitments have time to compound into evidence. Starting in grade 11 is still workable — it just means being far more selective about what you take on.",
  },
  {
    q: "Is it harder to get in as an international student?",
    a: "Every Ivy reads international applicants through the same holistic process, and Harvard states it has no quotas by citizenship. The real difference is money: Harvard, Yale, Princeton, Dartmouth and Brown are need-blind for international applicants, while Columbia, Penn and Cornell are need-aware, so asking for aid can be weighed in the decision there.",
  },
  {
    q: "Can I apply to the Ivy League from a CBSE, ISC or state-board school?",
    a: "Yes. US colleges read your grades in your school's own scale, alongside a school profile from your counsellor that explains your board and what your school offers. There is no required board, and no published minimum percentage at any Ivy.",
  },
  {
    q: "Do Indian students need the SAT or ACT for the Ivy League?",
    a: "For applications open now, Harvard, Yale, Penn, Cornell and Brown require the SAT or ACT. Dartmouth also requires testing but lets applicants from schools outside the US use national exam, AP, IB or A-level results instead. Princeton and Columbia are test-optional this cycle and both require scores again from the 2027–28 cycle.",
  },
  {
    q: "Do I need TOEFL or IELTS?",
    a: "It depends on the school. Harvard does not require an English proficiency test from first-year applicants. Yale requires one only from non-native speakers who have not had at least two years of secondary education taught in English, so most students at English-medium schools are exempt there. Check each school's international page.",
  },
];

export default function IvyLeagueAdmissions() {
  const url = "https://pathforge.co.in/guides/ivy-league-admissions";

  return (
    <div className="py-10 sm:py-16 relative overflow-hidden">
      <Seo
        title="How to Get Into Ivy League Colleges from India"
        description="How to get into Ivy League colleges from India: CBSE, ISC and IB context, SAT and ACT rules, need-blind aid for international students, essays and your list."
        path="/guides/ivy-league-admissions"
        type="article"
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "Article",
            "@id": `${url}#article`,
            headline: "How to Get Into Ivy League Colleges, Including from India",
            description:
              "A step-by-step guide to getting into Ivy League colleges: building a coherent through-line, evidencing it, niche activities, essays, recommendations and list strategy.",
            author: { "@type": "Organization", name: "Pathforge" },
            publisher: { "@type": "Organization", name: "Pathforge" },
            dateModified: "2026-11-13",
            mainEntityOfPage: url,
            inLanguage: "en",
          },
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            "@id": `${url}#faq`,
            mainEntity: FAQS.map((f) => ({
              "@type": "Question",
              name: f.q,
              acceptedAnswer: { "@type": "Answer", text: f.a },
            })),
          },
        ]}
      />

      <div className="absolute top-20 right-0 w-72 h-72 bg-accent/5 rounded-full blur-3xl pointer-events-none" />

      <article className="section-container max-w-3xl relative z-10">
        <header className="mb-10">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="inline-flex items-center gap-1.5 text-accent text-xs font-semibold uppercase tracking-wide mb-3"
          >
            <GraduationCap className="h-3.5 w-3.5" /> Admissions guide
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="text-3xl sm:text-4xl font-bold text-foreground"
          >
            How to get into Ivy League colleges, including from India
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="mt-4 text-base text-muted-foreground leading-relaxed"
          >
            Ivy League colleges admit a small fraction of the students who apply, and most of
            those applicants have strong grades. The deciding factor is rarely one
            more award — it is whether the file reads as one coherent person with verifiable
            evidence behind every claim. This is the method Pathforge builds around, written out
            in full, with a section for students applying from India.
          </motion.p>
          <p className="mt-3 text-xs text-muted-foreground">
            Testing and financial-aid rules checked on {REVIEWED} against each school&rsquo;s
            official pages. Policies change every cycle; the sources are listed at the end.
          </p>
        </header>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-3">
              What Ivy League admissions actually evaluates
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed mb-3">
              All eight Ivies read holistically: the transcript in the context of your school, then
              the activities, essays, recommendations and any additional context you supply. Two
              applicants with identical grades are separated by what the rest of the file proves
              about them.
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed">
              In practice, that means two things do the heavy lifting.{" "}
              <strong className="text-foreground">Coherence</strong> — the file argues one thing
              about you rather than five — and{" "}
              <strong className="text-foreground">evidence</strong> — every claim is attached to
              something a reader could independently check. Everything below is downstream of those
              two ideas.
            </p>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-5">
              Seven steps to a competitive Ivy League application
            </h2>
            <ol className="space-y-6">
              {STEPS.map((s) => (
                <li key={s.title}>
                  <h3 className="text-base font-semibold text-foreground mb-1.5">{s.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{s.body}</p>
                </li>
              ))}
            </ol>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-2">
              The eight Ivy League schools, and what each one reads for
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed mb-5">
              Requirements, deadlines and admitted-student data change every cycle. Each school
              below links to its official admissions site — verify numbers there rather than from
              third-party summaries.
            </p>
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  The eight Ivy League universities, their locations and what their applications
                  emphasise
                </caption>
                <thead className="bg-muted/40">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">School</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">Location</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">What the application emphasises</th>
                  </tr>
                </thead>
                <tbody>
                  {IVIES.map((s) => (
                    <tr key={s.name} className="border-t border-border/50 align-top">
                      <th scope="row" className="px-4 py-3 font-medium text-foreground whitespace-nowrap">
                        <a
                          href={s.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:text-accent"
                        >
                          {s.name}
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </th>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{s.city}</td>
                      <td className="px-4 py-3 text-muted-foreground">{s.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12" id="from-india">
            <h2 className="text-xl font-semibold text-foreground mb-3">
              Applying to the Ivy League from India
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed mb-3">
              The method above is the same for every applicant. What changes from India is the
              paperwork around it: how your board&rsquo;s grades are read, which tests count, and
              how financial aid affects the decision.
            </p>

            <h3 className="text-base font-semibold text-foreground mt-6 mb-1.5">Your board and your grades</h3>
            <p className="text-sm text-muted-foreground leading-relaxed mb-3">
              CBSE, ISC, IB and state-board students all apply the same way. Your counsellor sends
              your grades with a school profile that explains your board, its marking scale and
              what your school offers. Report grades on the scale your school uses; do not convert
              percentages into a US GPA yourself unless a form asks for it. No Ivy publishes a
              minimum percentage.
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Class 12 board results usually arrive after decisions, so colleges rely on your
              earlier results and your school&rsquo;s own Class 12 exams. If your school has not
              sent students to US colleges before, ask your counsellor in grade 11 so they have
              time to prepare the profile and learn the Common App counsellor forms.
            </p>

            <h3 className="text-base font-semibold text-foreground mt-6 mb-3">SAT and ACT, school by school</h3>
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Standardized testing policy at each Ivy League school for the current admissions cycle
                </caption>
                <thead className="bg-muted/40">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">School</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">Testing for applications open now</th>
                  </tr>
                </thead>
                <tbody>
                  {TESTING.map((t) => (
                    <tr key={t.school} className="border-t border-border/50 align-top">
                      <th scope="row" className="px-4 py-3 font-medium text-foreground whitespace-nowrap">{t.school}</th>
                      <td className="px-4 py-3 text-muted-foreground">{t.policy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 className="text-base font-semibold text-foreground mt-6 mb-1.5">English proficiency tests</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Harvard does not require TOEFL, IELTS or Duolingo from first-year applicants. Yale
              requires one only from non-native speakers without at least two years of
              English-medium secondary education, which exempts most students at English-medium
              CBSE, ISC and IB schools. Other schools set their own rules, so check each
              international page.
            </p>

            <h3 className="text-base font-semibold text-foreground mt-6 mb-1.5">Financial aid for international students</h3>
            <p className="text-sm text-muted-foreground leading-relaxed mb-3">
              Need-blind means the admission decision ignores whether you asked for aid.
              Need-aware means it can be weighed. Either way, aid at these schools depends on your
              family&rsquo;s finances, not your marks; Columbia, for example, states it awards no
              merit scholarships.
            </p>
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Need-blind or need-aware admission for international applicants at each Ivy League school
                </caption>
                <thead className="bg-muted/40">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">School</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">International applicants</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">What the school states</th>
                  </tr>
                </thead>
                <tbody>
                  {AID.map((a) => (
                    <tr key={a.school} className="border-t border-border/50 align-top">
                      <th scope="row" className="px-4 py-3 font-medium text-foreground whitespace-nowrap">{a.school}</th>
                      <td className="px-4 py-3 text-foreground whitespace-nowrap">{a.policy}</td>
                      <td className="px-4 py-3 text-muted-foreground">{a.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
              <strong className="text-foreground">If you will need aid, ask for it when you apply.</strong>{" "}
              Columbia will not award aid later to an international student admitted without
              requesting it, Cornell requires the CSS Profile with the admission application, and
              Yale asks international students to apply for aid once, at the time of admission.
            </p>

            <h3 className="text-base font-semibold text-foreground mt-6 mb-1.5">Activities without a big budget</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Evidence matters more than expense. Our guide to{" "}
              <Link to="/guides/extracurricular-activities" className="underline hover:text-accent">
                extracurricular activities for students in India
              </Link>{" "}
              covers programmes you can enter from India, free projects that produce real results,
              and how to fit them into the Common App&rsquo;s 150-character descriptions.
            </p>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-3">
              A grade-by-grade timeline
            </h2>
            <dl className="space-y-4">
              {[
                ["Grade 9", "Try widely, then cut. End the year with two or three commitments you would defend, plus the hardest course load you can sustain honestly."],
                ["Grade 10", "Turn commitments into output: a project, a role with responsibility, a first competition or a first piece of published work. Start recording evidence as you go — dates, numbers, links."],
                ["Grade 11", "The heaviest year. Peak rigour, standardised testing if you plan to submit scores, a summer programme or research placement, and the leadership step in your main activity. Identify recommenders by spring."],
                ["Grade 12", "Finalise the list, write and revise essays over the summer before senior year, brief your recommenders, then submit early where a school is a genuine first choice."],
              ].map(([term, def]) => (
                <div key={term} className="rounded-xl border border-border/60 p-4">
                  <dt className="text-sm font-semibold text-foreground">{term}</dt>
                  <dd className="mt-1 text-sm text-muted-foreground leading-relaxed">{def}</dd>
                </div>
              ))}
            </dl>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-3">Mistakes that cost strong applicants</h2>
            <ul className="space-y-2.5 text-sm text-muted-foreground leading-relaxed list-disc pl-5">
              <li>A long activity list with no through-line — it reads as résumé-padding, not interest.</li>
              <li>Essays that restate the activities section instead of revealing character.</li>
              <li>Supplements that could be pasted into any school's application unchanged.</li>
              <li>Claims with no evidence: founded clubs with no members, initiatives with no outcome.</li>
              <li>Recommenders asked late, with no context about what the letter should demonstrate.</li>
              <li>A list weighted towards reaches, with no schools where the profile sits comfortably above the admitted middle.</li>
            </ul>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-5">Frequently asked questions</h2>
            <div className="space-y-5">
              {FAQS.map((f) => (
                <div key={f.q}>
                  <h3 className="text-base font-semibold text-foreground mb-1.5">{f.q}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{f.a}</p>
                </div>
              ))}
            </div>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-3">Sources</h2>
            <p className="text-sm text-muted-foreground leading-relaxed mb-3">
              Official admissions and financial-aid pages, checked on {REVIEWED}.
            </p>
            <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
              {SOURCES.map(([label, href]) => (
                <li key={href}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-muted-foreground underline hover:text-accent"
                  >
                    {label}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="rounded-2xl border border-border/60 bg-card/60 p-6 sm:p-8">
            <h2 className="text-xl font-semibold text-foreground">Build your plan in the workspace</h2>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
              Pathforge turns this method into a working plan: a four-phase journey, a curated
              activity and competition database, evidence-gated progress, essay and application
              builders, and a calibrated admissions estimate that only counts what you can prove.
              Free to start — no card required.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button asChild>
                <Link to="/auth?view=signup">
                  Start your application plan <ArrowRight className="ml-1.5 h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/about">How Pathforge works</Link>
              </Button>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Also useful: <Link to="/guides/extracurricular-activities" className="underline hover:text-accent">extracurricular activities in India</Link>{" "}
              · <Link to="/guides/ivy-league-study-tools" className="underline hover:text-accent">Ivy League study tools</Link>{" "}
              · <Link to="/pricing" className="underline hover:text-accent">plans and pricing</Link>{" "}
              · <Link to="/faq" className="underline hover:text-accent">frequently asked questions</Link>
            </p>
          </section>
        </ScrollReveal>
      </article>
    </div>
  );
}
