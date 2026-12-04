import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Compass, ArrowRight, ExternalLink } from "lucide-react";
import { Seo } from "@/components/Seo";
import { ScrollReveal } from "@/components/animations/ScrollReveal";
import { Button } from "@/components/ui/button";

/*
 * Extracurricular activities for students in India who do not have a long list
 * of school clubs or a budget for paid programmes.
 *
 * Every programme fact below (who can enter, what it costs, how you enter) was
 * read from the programme's own site on 12 November 2026. Programme rules change
 * every year, so the page says when it was checked and links each one, and the
 * project ideas are labelled as examples, never as anyone's achievements.
 */

const REVIEWED = "12 November 2026";

type Programme = {
  name: string;
  url: string;
  who: string;
  cost: string;
  entry: string;
};

const PROGRAMMES: Programme[] = [
  {
    name: "INSPIRE-MANAK",
    url: "https://www.inspireawards-dst.gov.in/",
    who: "Students in Classes 6 to 12.",
    cost: "No entry fee is listed. Shortlisted students receive an award of ₹10,000.",
    entry:
      "Through your school: the principal nominates up to five ideas a year online. Ideas then go through district, state and national rounds.",
  },
  {
    name: "National Children's Science Congress",
    url: "https://www.ncsc.co.in/",
    who: "Children aged 10 to 17, in school or not, in two age groups.",
    cost: "No fee is stated on the official site.",
    entry:
      "As a group of up to two students with a guide teacher, registered through the district and state coordinators. Projects study a real local problem.",
  },
  {
    name: "National Standard Examinations (science olympiads)",
    url: "https://olympiads.hbcse.tifr.res.in/",
    who: "Students in Class 10, 11 or 12 who hold an Indian passport and study in India, within the published date-of-birth window.",
    cost: "Set by the registering exam centre; check when you enrol.",
    entry:
      "Through an exam centre registered with IAPT. The NSEs in physics, chemistry, biology and astronomy are stage one of a five-stage olympiad programme run with HBCSE.",
  },
  {
    name: "IRIS National Fair",
    url: "https://www.irisnationalfair.org/",
    who: "Students in Classes 5 to 12 at schools in India.",
    cost: "₹5,000 plus taxes per project, with a fee waiver for EWS students who send the documents.",
    entry:
      "Individually or as a pair, online, with a synopsis, research paper and short video. Finalists can go on to the Regeneron International Science and Engineering Fair.",
  },
  {
    name: "John Locke Institute Global Essay Competition",
    url: "https://www.johnlockeinstitute.com/essay-competition",
    who: "Students from any country who are under 19 on the submission deadline.",
    cost: "Free to enter on time; late submission carries a fee.",
    entry:
      "Individually, online, with an essay of up to 2,000 words answering one of the set questions in philosophy, politics, economics, history, psychology, theology or law.",
  },
];

const PROJECTS = [
  {
    title: "Teach what you are good at",
    body:
      "Run a weekly maths, English or coding session for younger students in your building, your locality or a nearby government school. It costs a room and your time.",
    evidence:
      "Keep an attendance register, a before-and-after test, and a note from the parent, teacher or warden who saw it happen.",
  },
  {
    title: "Study a problem on your street",
    body:
      "Pick something you can measure: water supply hours, waste segregation, bus delays, air quality at the school gate. Collect data for a term, write it up, and send it to someone who can act on it, such as your ward office or resident welfare association.",
    evidence:
      "The dataset, the write-up, and any reply. This is also exactly the kind of project the Children's Science Congress asks for.",
  },
  {
    title: "Build something people actually use",
    body:
      "A website for a local shop, a timetable app for your class, a spreadsheet that tracks a charity's donations. Usefulness to one real group matters more than how advanced the code is.",
    evidence: "The live link or repository, how many people use it, and how long it has been running.",
  },
  {
    title: "Write in public, on a schedule",
    body:
      "A newsletter, a column in a local paper, or articles on Wikipedia, including the Wikipedias in Indian languages, which have far fewer editors than the English one.",
    evidence: "Links, dates and, where there is one, readership or edit history.",
  },
  {
    title: "Count the work you already do",
    body:
      "A paid job, the family business, looking after a younger sibling or a grandparent. Common App names family responsibilities and jobs alongside clubs and sports; they are activities, and they show responsibility directly.",
    evidence: "Hours per week, weeks per year, and what you were trusted to handle.",
  },
];

const FAQS = [
  {
    q: "Do extracurricular activities have to cost money to count?",
    a: "No. Common App's own guidance lists family responsibilities, jobs, internships, volunteer work, hobbies and sports as activities. What a reader looks for is what you did, how long you kept at it, and what changed because of it. A free project you ran for two years says more than a paid programme you attended for two weeks.",
  },
  {
    q: "How many activities can I list on the Common App?",
    a: "Up to ten. You do not need to fill all ten. Common App's guidance is to choose the activities that best tell your story rather than to aim for a number.",
  },
  {
    q: "What if my school has very few clubs?",
    a: "Selective colleges read your activities in the context of what your school offers, so a short club list is not the end of the story. Build outside school instead: a project in your neighbourhood, a programme you enter on your own, paid work, or writing. Your counsellor can mention the school's limits in their report, and you can use the Additional Information section.",
  },
  {
    q: "Are olympiads and science fairs worth it?",
    a: "They are worth it when the subject is one you are serious about, because results are easy for a reader to verify. They are one form of evidence among many. Check each programme's eligibility first: the National Standard Examinations, for example, require an Indian passport and set a date-of-birth window.",
  },
  {
    q: "When should I start?",
    a: "Grade 9 or 10 gives a project time to grow into something with results. Starting in grade 11 still works if you pick one or two things and stay with them.",
  },
];

export default function ExtracurricularActivities() {
  const url = "https://pathforge.co.in/guides/extracurricular-activities";

  return (
    <div className="py-10 sm:py-16 relative overflow-hidden">
      <Seo
        title="Extracurricular Activities for Students in India"
        description="Affordable extracurricular activities for students in India: programmes to enter, free projects that build evidence, and how to write them up for Common App."
        path="/guides/extracurricular-activities"
        type="article"
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "Article",
            "@id": `${url}#article`,
            headline: "Extracurricular Activities for High School Students in India",
            description:
              "Programmes open to students in India, free projects that build real evidence, and how to describe them within the Common App activity limits.",
            author: { "@type": "Organization", name: "Pathforge" },
            publisher: { "@type": "Organization", name: "Pathforge" },
            dateModified: "2026-11-12",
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
            <Compass className="h-3.5 w-3.5" /> Activities guide
          </motion.div>
          <motion.h1
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="text-3xl sm:text-4xl font-bold text-foreground"
          >
            Extracurricular activities for high school students in India
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="mt-4 text-base text-muted-foreground leading-relaxed"
          >
            You do not need a long list of school clubs or an expensive summer programme. Colleges
            read activities for what you did, how long you kept at it and what changed because of
            it. This guide covers programmes you can enter from India, projects you can start this
            month for free, and how to fit them into the Common App&rsquo;s activities section.
          </motion.p>
          <p className="mt-3 text-xs text-muted-foreground">
            Programme details checked on {REVIEWED} against each official site. Rules and fees
            change every year, so confirm them before you plan around a date.
          </p>
        </header>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-3">What admissions readers look for</h2>
            <ul className="space-y-2.5 text-sm text-muted-foreground leading-relaxed list-disc pl-5">
              <li>
                <strong className="text-foreground">Commitment over time.</strong> Common App asks for
                hours per week and weeks per year for every activity, so a reader sees at once what
                you stayed with.
              </li>
              <li>
                <strong className="text-foreground">Responsibility.</strong> What were you trusted
                with? Teaching a class, running a budget, keeping something working when nobody
                was checking.
              </li>
              <li>
                <strong className="text-foreground">Evidence.</strong> A number, a link, a result,
                a person who can confirm it. &ldquo;Passionate about the environment&rdquo; tells a
                reader nothing; a term of water-quality readings sent to your ward office does.
              </li>
              <li>
                <strong className="text-foreground">Fit with the rest of your file.</strong> Two or
                three activities that connect to what you want to study read more clearly than ten
                unrelated ones. Our{" "}
                <Link to="/guides/ivy-league-admissions" className="underline hover:text-accent">
                  Ivy League admissions guide
                </Link>{" "}
                explains how to build that through-line.
              </li>
            </ul>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-2">Programmes you can enter from India</h2>
            <p className="text-sm text-muted-foreground leading-relaxed mb-5">
              Each of these is run by the organisation linked, and each has an official site with
              the current year&rsquo;s rules. Several close months before the results, so look up
              the next window now.
            </p>
            <div className="space-y-4">
              {PROGRAMMES.map((p) => (
                <div key={p.name} className="rounded-xl border border-border/60 p-4">
                  <h3 className="text-base font-semibold text-foreground">
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-accent"
                    >
                      {p.name}
                      <ExternalLink className="ml-1 inline h-3 w-3 align-baseline" aria-hidden="true" />
                    </a>
                  </h3>
                  <dl className="mt-2 grid gap-1.5 text-sm sm:grid-cols-[7rem_1fr]">
                    <dt className="font-medium text-foreground">Who can enter</dt>
                    <dd className="text-muted-foreground">{p.who}</dd>
                    <dt className="font-medium text-foreground">Cost</dt>
                    <dd className="text-muted-foreground">{p.cost}</dd>
                    <dt className="font-medium text-foreground">How you enter</dt>
                    <dd className="text-muted-foreground">{p.entry}</dd>
                  </dl>
                </div>
              ))}
            </div>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-2">Projects you can start this month, for free</h2>
            <p className="text-sm text-muted-foreground leading-relaxed mb-5">
              These are examples to adapt, not a checklist. Pick the one closest to what you want
              to study, start small, and keep a record from the first week.
            </p>
            <ol className="space-y-6">
              {PROJECTS.map((p, i) => (
                <li key={p.title}>
                  <h3 className="text-base font-semibold text-foreground mb-1.5">
                    {i + 1}. {p.title}
                  </h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{p.body}</p>
                  <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">
                    <span className="font-medium text-foreground">Evidence to keep:</span> {p.evidence}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-3">Writing it up in the Common App</h2>
            <p className="text-sm text-muted-foreground leading-relaxed mb-4">
              The Common App activities section takes up to ten activities. For each one you choose
              an activity type, give hours per week and weeks per year, and fill three short fields:
            </p>
            <div className="overflow-x-auto rounded-xl border border-border/60 mb-5">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Common App activity field character limits</caption>
                <thead className="bg-muted/40">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">Field</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-foreground">Limit</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ["Position or leadership description", "50 characters"],
                    ["Organisation name", "100 characters"],
                    ["Activity details, honours and accomplishments", "150 characters"],
                  ].map(([field, limit]) => (
                    <tr key={field} className="border-t border-border/50">
                      <th scope="row" className="px-4 py-3 font-medium text-foreground">{field}</th>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{limit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed mb-3">
              150 characters is about one long sentence, so lead with the result and cut anything
              the hours and weeks fields already say. An illustrative example, not a real
              student&rsquo;s entry:
            </p>
            <div className="rounded-xl border border-border/60 bg-muted/20 p-4 text-sm leading-relaxed">
              <p>
                <span className="font-medium text-foreground">Position:</span>{" "}
                <span className="text-muted-foreground">Founder and lead tutor</span>
              </p>
              <p>
                <span className="font-medium text-foreground">Organisation:</span>{" "}
                <span className="text-muted-foreground">Saturday Maths Circle, our housing society</span>
              </p>
              <p>
                <span className="font-medium text-foreground">Details:</span>{" "}
                <span className="text-muted-foreground">
                  Teach Class 6-8 maths to 14 students weekly; built the worksheets; average term
                  test score rose from 52% to 71%. Recruited 2 more tutors.
                </span>
              </p>
            </div>
            <p className="mt-4 text-sm text-muted-foreground leading-relaxed">
              If an activity needs more room, Common App&rsquo;s Additional Information question in
              the Writing section is the place for it.
            </p>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="mb-12">
            <h2 className="text-xl font-semibold text-foreground mb-3">Mistakes to avoid</h2>
            <ul className="space-y-2.5 text-sm text-muted-foreground leading-relaxed list-disc pl-5">
              <li>Filling ten slots with one-day events instead of describing three things you kept doing.</li>
              <li>Founding a club with no members or meetings. A reader will ask what it actually did.</li>
              <li>Paying for a programme and listing attendance as the achievement. What you produced there is what counts.</li>
              <li>Leaving out paid work or family duties because they do not feel impressive. They show responsibility directly.</li>
              <li>Keeping no records, then guessing numbers in grade 12.</li>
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
              Checked on {REVIEWED}. The Common App limits come from its guide,{" "}
              <a
                href="https://www.commonapp.org/static/a5d59a915bdc2031e62c468ad35e0de9/Resource_FY_Activities_ENG_2025.06.25_0.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-accent"
              >
                Approaching the Activities section
              </a>
              . Programme details come from the official sites linked in each card above.
            </p>
          </section>
        </ScrollReveal>

        <ScrollReveal>
          <section className="rounded-2xl border border-border/60 bg-card/60 p-6 sm:p-8">
            <h2 className="text-xl font-semibold text-foreground">Find activities that fit your major</h2>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
              Pathforge keeps a curated activity and competition database matched to your country
              and intended major, with free and paid options marked, and keeps the evidence for
              each activity as you go, so your Common App section is half written by grade 12. Free to start, no card
              required.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button asChild>
                <Link to="/auth?view=signup">
                  Start your activity plan <ArrowRight className="ml-1.5 h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/guides/ivy-league-admissions">Read the Ivy League guide</Link>
              </Button>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Also useful: <Link to="/guides/ivy-league-study-tools" className="underline hover:text-accent">Ivy League study tools</Link>{" "}
              &middot; <Link to="/pricing" className="underline hover:text-accent">plans and pricing</Link>{" "}
              &middot; <Link to="/faq" className="underline hover:text-accent">frequently asked questions</Link>
            </p>
          </section>
        </ScrollReveal>
      </article>
    </div>
  );
}
