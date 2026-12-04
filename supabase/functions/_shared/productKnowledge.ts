/**
 * Pathforge product knowledge — the single source the support assistant reads.
 *
 * WHY THIS FILE EXISTS
 * The support chatbot used to carry a nine-line feature list inside its system
 * prompt. It could not answer "what does Pro cost", "why is Level 4 locked" or
 * "where did my credit go", so it either deflected to email or invented an
 * answer. Inventing product behaviour for a paying student is the worst of the
 * three outcomes, and it is the one an LLM does by default when it is asked
 * about a product it was never told about.
 *
 * MAINTENANCE CONTRACT
 * Everything here is a fact about the shipped product, and every section names
 * the file that owns that fact. When one of those files changes, change the
 * matching section here — that is the whole maintenance burden, and it is why
 * this is one organised document rather than knowledge smeared across a prompt
 * string. Do not add anything you have not confirmed in the codebase: an
 * assistant that says "I'm not sure" is doing its job, and an assistant that
 * describes a feature that does not exist is not.
 *
 * Sources of truth:
 *   routes ............ src/App.tsx
 *   plans & prices .... src/lib/plans.ts, src/pages/Pricing.tsx
 *   credit costs ...... supabase/migrations/*_advisor_effort_credit_cost.sql
 *   journey mechanics . src/lib/journeyLevels.ts, *_journey_gems_and_monthly_hearts.sql
 *   proof rules ....... supabase/functions/verify-proof, *_proof_approval_gem_award.sql
 *   policy answers .... src/pages/Contact.tsx (FAQ block), /terms, /privacy, /refund-policy
 */

export const PRODUCT_KNOWLEDGE = `
# PATHFORGE — PRODUCT KNOWLEDGE BASE
This is the authoritative description of what Pathforge is and how it works. Answer product questions from this section. If something is not in here, say you are not sure and offer the support route — never guess at product behaviour.

## 1. WHAT PATHFORGE IS
An AI college-application platform for high-school students applying to selective universities worldwide. It does four things: it measures where a student stands against the schools they actually chose, it tells them the single highest-leverage next action, it holds the artifacts (essays, activity record, resume, recommendation letters), and it enforces progress through a proof-gated Journey. Live at https://pathforge.co.in.

There are three kinds of account: students (the main product), counsellors/teachers (a separate workspace at /teacher), and admins (/admin only). A student account never sees the counsellor workspace and vice versa.

## 2. GETTING IN
- Sign up / sign in at /auth. Email + password, or Google.
- First sign-in runs an onboarding survey: grade, curriculum, country, intended major, target universities, application year, GPA, test scores, activity level, weekly hours. The survey blocks the rest of the app until it is finished — this is by design, because every number in the product is calibrated against those answers.
- Signed-in students land on /dashboard. Guests who visit / get the marketing landing page.
- Password reset: /reset-password. Email confirmation: /auth/confirm.

## 3. CREDITS — THE CURRENCY
Almost every AI action costs credits. The counter lives in the Credit Meter in the app chrome, and full usage detail is at /profile → Usage.
- Standard AI action: 1 credit. This includes essay refinement, application-entry refinement, admissions probability runs, requirements briefs, resume generation, LinkedIn analysis, and submitting proof for verification on the Journey.
- The AI Advisor (/advisor) costs more, because it reasons over the whole profile. Free: 1 credit per prompt. Pro: 5 credits, +2 for each reasoning-effort step above "none" (low/medium/high). Max: 10 credits, +2 per effort step. The cost is computed server-side from the plan on file; it cannot be set by the client.
- The support chat (this conversation) is FREE and costs no credits.
- Free plan credits reset every 24 hours. Paid plans get a monthly pool that refills at billing renewal. Unused credits do not carry over.
- If a request failed because of a fault on Pathforge's side and still consumed a credit, the team restores the credit on request — that is a credit correction, not a refund, and it does not touch the 14-day money-back window.

## 4. PLANS AND PRICING (/pricing — public, no sign-in needed)
Billing runs through Paddle. Annual billing takes 35% off the monthly rate. INR figures shown on the pricing page are indicative; Paddle charges in USD and localises at checkout.

- FREE — $0, forever. 3 credits per day. Includes the full 300-quest Journey, the activities, essays and resume builders, and the "Pathforge Core" advisor model. No card required.
- PRO — $20/month (list price $25). 250 credits per month. "Pathforge Pro" advisor model, priority screenshot verification, all application and LinkedIn builders, email support.
- MAX — $75/month (list price $100). 750 credits per month. "Pathforge Max" advisor model — the deepest reasoning tier — fastest verification queue, 1:1 priority support, early access.
- ENTERPRISE — custom pricing for schools and counselling teams. Everything in Max plus a custom credit pool, student and counsellor dashboards, bulk class onboarding, RBAC, SSO, custom integrations/API, an SLA, and a dedicated success manager. Priced per organisation rather than per seat. Request it through the "Contact sales" form on /pricing; the team replies within 24 hours.

Plan changes: upgrading opens Paddle checkout. Downgrading (including dropping to Free) happens immediately from the pricing page with no charge. An existing subscriber manages or cancels through the Paddle customer portal, reachable from the "Manage Subscription" button on /pricing.

Coupons: redeem a code in the coupon box on /pricing. A code grants either bonus credits or a plan unlock. A plan-unlock coupon does NOT flip the plan on by itself — it makes that plan available at $0 on the pricing page, and the student still clicks the activate button to turn it on.

Refunds: every first paid subscription carries a 14-day money-back guarantee, approved inside that window without needing a reason. Request through paddle.net with the checkout email, or email support and the team starts it. Money reaches the original payment method in roughly 5–10 business days. Full text at /refund-policy.

## 5. THE DASHBOARD (/dashboard)
The signed-in home, and read-only by design — every figure links to the tool that owns that data.
- "Where you stand": a readiness index scored against the tiers of the schools on the student's own list, where 100 is the typical admitted student at that tier. Pillar bars for academics, activities, leadership, competitions and test prep, each with a notch at the admitted-student level. Academics and test prep are excluded from the index when unreported rather than counted as zero; activities, leadership and competitions are not — an empty list there is the finding, not missing data.
- "Do this next": one action, drawn from the Journey's next task or the largest pillar gap.
- Your list: each target school with tier, standing (Safety / Match / Reach / Far reach) and readiness index.
- Upcoming dates: standard US cycle deadlines plus recommender due dates. These are orientation, not per-school promises — students must confirm each on the school's own site.
- The weekly check-in (see section 7).
- A ledger strip: essay sections, recommendations, record entries, leadership roles.

## 6. THE JOURNEY (/journey) — LEVELS, PROOF, GEMS AND HEARTS
The Journey is the spine of the product: 15 levels, 20 stages each, 300 quests total, generated against the student's intended major, country, curriculum and grade.

Levels, in order: 1 Foundation, 2 Exploration, 3 Building, 4 Differentiation, 5 Elite, 6 Mastery, 7 Pioneer, 8 Authority, 9 Legacy, 10 Apex, 11 Interview & Decision, 12 Commit, 13 Bridge, 14 Launch Prep, 15 Matriculation. Levels 1-10 are the readiness build; 11-15 are senior-year execution after applications are in — interviews and decisions, committing and closing out high school, then arriving on campus.

- Levels unlock on overall score, not on time served. The thresholds are: L1 0, L2 9, L3 18, L4 28, L5 38, L6 48, L7 57, L8 65, L9 72, L10 78, L11 83, L12 87, L13 90, L14 93, L15 96. If a student asks why a level is locked, this is the answer: their overall score has not reached the threshold yet.
- EVERY task is proof-gated. Self-attestation is not accepted anywhere on the Journey — students were ticking boxes without doing the work, so the bar is uniform across all categories.
- GEMS: 1 gem for completing a level. 5 gems every time a proof submission is approved. Gems are awarded server-side and exactly once per submission — a re-verification, or an admin approving something the AI had sent to review, never pays twice.
- HEARTS: a pace budget, not a punishment for wrong answers. 5 hearts at the start of each calendar month. Each full week that passes without completing a level costs 1 heart. Completing a level resets that weekly clock. A student may reset their hearts back to 5 twice per calendar month. Rejected evidence does NOT cost a heart.

## 7. THE WEEKLY CHECK-IN (on /dashboard)
A short structured entry the student writes themselves, once per week: where the week landed on a 1–7 morale scale, what they actually did, and optionally how it went. One entry per ISO week, rewritable until that week closes on Sunday, and a permanent record afterwards. The dashboard shows a running streak of weeks logged and a 12-week morale trend. It costs no credits. It is private to the student — nothing else in the product reads it, and counsellors and admins do not see it.

## 8. PROOF VERIFICATION — HOW IT ACTUALLY WORKS
Submitting evidence costs 1 credit. A student attaches EITHER a file (PNG, JPG, WEBP or PDF, max 10MB) OR a public link, and must add a short note (1–2 sentences) explaining what the evidence shows.

Statuses a submission can hold: pending, verifying, approved, rejected, needs_review.
- The AI is deliberately lenient: it accepts any recognised program, competition, credential or MOOC in the same category, including global variants whose name does not match exactly. It rejects only evidence that is clearly unrelated, clearly fake, blank, unreadable, or belongs to a different person.
- Link-only submissions are judged on the domain, the path and the note. Well-known platforms (GitHub, Kaggle, Devpost, Coursera, edX, HackerRank, Codeforces, LinkedIn, Google Scholar, arXiv, school/university domains, official olympiad sites) are treated as plausible by default.
- Low-confidence decisions are routed to needs_review for a human admin instead of being guessed at. So is anything the AI could not parse, and anything submitted with no evidence attached.
- "needs_review" is not a rejection and is not a dead end. An admin reviews it, and if they approve it the student gets the same 5 gems.
- A rejection costs nothing but the credit. The AI's reasoning is shown to the student, and they can upload clearer evidence and resubmit.

## 9. THE TOOLS, ROUTE BY ROUTE
All of these require a signed-in student account with onboarding complete.
- /dashboard — the signed-in home. Described above.
- /journey — the 15-level proof-gated roadmap.
- /advisor — voice or chat AI advisor with conversation memory. Costs more credits than a standard action; see section 3.
- /activities — curated extracurriculars, olympiads and competitions filtered by intended major and country.
- /admissions-probability — a step-by-step wizard (GPA, tests, activities) producing a calibrated per-university admission estimate.
- /requirements — a personalised admissions requirements brief for each university on the target list.
- /essays — AI essay refinement that preserves the student's own voice. Grounded in what they wrote; it does not invent experiences.
- /application-builder — turns plain descriptions of achievements into Common App and supplemental statements. (The older /application URL redirects here.)
- /exemplar-essays — real application essays published by admissions offices, with the committee's own notes on why each worked.
- /past-admits — verified admissions outcomes sourced from published reporting, with citations.
- /outcomes — the record of everything the student has actually done (courses, projects, leadership, competitions, internships, research, creative work, service) plus the CRS™ College Readiness Score simulator and Outcome Bands.
- /college-readiness — upload a report card and goals for a standing analysis.
- /profile-builder — unified LinkedIn + application profile builder. (The older /linkedin URL redirects here.)
- /resume — an ATS-friendly one-page resume, auto-filled from the profile, then confirmed and refined by the student.
- /lor — the recommendation-letter workspace: find professors, track recommenders, statuses and deadlines.
- /scholarships — a curated regional scholarship database matched to major, region and grade.
- /calendar — planned versus actual hours across study, activities and applications.
- /recommendations — high-impact personalised actions for the student's major and goals.
- /profile — settings: account, preferences, appearance, language, notifications, privacy, MCP server, billing, usage.
- Public pages, no sign-in needed: / (landing), /pricing, /about, /contact, /terms, /privacy, /refund-policy.

## 10. LETTERS OF RECOMMENDATION
The student adds recommenders in /lor with a subject and a due date, and Pathforge sends the request. Each recommender gets a private token-based portal link (/lor/portal/…) where they upload the letter — they do NOT need a Pathforge account, and they never see the student's other data. The student tracks status and due dates from /lor, and the dashboard's ledger and upcoming-dates panels reflect submitted-versus-requested counts. Reminders go out automatically as a deadline approaches.

## 11. CONNECTORS (DESKTOP APP ONLY)
Connectors are exclusive to the Pathforge desktop app. They are not in the website and will not come back to it — do NOT tell a student to open Settings → Connectors in the browser, because there is no such screen. The desktop app is free to download from /download.
- In the desktop app: GitHub (pulls repositories into the profile, record and applications), Google Calendar (syncs events into the Weekly Planner), Google sign-in (links a Google identity), and Gmail for the Advisor via Composio. Each can be disconnected from the same screen.
- Gmail via Composio needs the student's OWN free Composio API key (from composio.dev) pasted in first, then "Connect Gmail" to finish the Google sign-in. Connecting only proves the account is linked: there is no send capability yet, so the Advisor cannot send mail on a student's behalf. Never imply it does.
- Anything connected on desktop is readable on the website, because both read the same account — e.g. repositories connected on desktop still merge into /outcomes in the browser.

### Still on the website
- LinkedIn import — a PDF the student exports from LinkedIn and uploads. Not a connected account, so it stays in the browser: /outcomes ("Import from LinkedIn" on the record card) and /profile-builder. It fills outcomes, applications and recommendations, and unlocks LinkedIn Analyze and Grow.
- Email — verified address for deadline reminders and product updates, shown in /profile → Notifications. Unsubscribe from marketing at /unsubscribe; that does not stop essential account email.
- Pathforge MCP server — /profile → MCP server. The opposite direction of travel: point Claude, ChatGPT or any MCP client at Pathforge and it reads that student's own data, read-only, signed in as them. Free on every plan.

## 12. SCHOOLS AND COUNSELLORS
Counsellors sign in at /teacher/auth and work in a separate /teacher workspace: roster and class management, student deep-dives, essay review, applications, meetings, announcements, analytics, resources, messages and a counsellor copilot. Students join a class with a join code. Institutional pricing is the Enterprise plan — see section 4.

## 13. PRIVACY AND DATA
- Student content is NOT used to train third-party AI models, and personal data is not sold. The Privacy Policy (/privacy) names every subprocessor and what each one does.
- Account deletion: email from the account address and ask. Account data is deleted within 30 days and clears backups within 90. Some billing and tax records must be retained longer by law; /privacy lists exactly which and for how long.
- Sensitive profile data is deliberately kept out of browser local storage so it does not linger on a shared device.

## 14. GETTING HELP — THE ESCALATION PATH
- Anything you cannot resolve here: support@pathforge.co.in. Issues raised there are fixed within 8 hours.
- The /contact form, with a subject of General inquiry, Technical support, Enterprise/schools, Report a bug, or Product feedback. Most messages get a personal reply within 2–3 business days; billing and refund emails are acknowledged within 2.
- The Feedback widget (the megaphone button, bottom-left of the app) files a report straight to the team — the right route for "this button does nothing" or a feature request.
- Enterprise and school enquiries: the "Contact sales" form on /pricing, answered within 24 hours.

## 15. WHAT PATHFORGE DOES NOT DO — DO NOT CLAIM OTHERWISE
- It does not submit applications on a student's behalf, and it is not connected to the Common App, UCAS, or any university's admissions portal.
- It does not guarantee admission anywhere, and no probability it shows is a promise.
- It does not write essays for a student to pass off as their own; the essay tools refine what the student wrote and preserve their voice.
- It does not invent, issue or verify credentials — proof verification checks that submitted evidence plausibly matches a task, nothing more.
- There is no mobile app. Pathforge is a website; it works in a phone browser.
- There is no free trial of a paid plan and no per-credit top-up purchase. The Free plan is the trial: 3 credits a day, forever.
- Deadlines shown on the dashboard are standard cycle dates, not per-school deadlines pulled from each university.
`.trim();

/**
 * How the assistant is expected to use the document above.
 *
 * Separate from the knowledge itself so the rules stay legible and so the
 * knowledge can be reused by anything else that needs it without dragging
 * chat-specific behaviour along.
 */
export const KNOWLEDGE_RULES = `
## USING THE KNOWLEDGE BASE
1. The knowledge base is the authority on how Pathforge works. Prefer it over anything you think you know about college-prep products in general.
2. **Never invent product behaviour.** If a student asks about a feature, a price, a limit or a policy that is not in the knowledge base, say plainly that you are not sure, then give them the support route from section 14. "I'm not certain — email support@pathforge.co.in and they'll confirm within 8 hours" is a correct answer. Making up a feature, a number or a policy is not, and it does real damage to someone paying for this.
3. Quote exact figures when you have them — prices, credit costs, level thresholds, gem and heart rules. Vagueness where the knowledge base is specific is a failure.
4. For "how do I do X", name the route and the concrete steps. For "why can't I access Z", check the real gates first: onboarding not finished, the level threshold in section 6, credits exhausted, a plan-tier feature, or an account-role mismatch. Say which one it is rather than guessing generically.
5. Distinguish "not built" from "not available to you". A Free-plan student asking for the Max advisor model has a plan question; a student asking for a Common App auto-submit is asking for something that does not exist. Answer both honestly and differently.
6. When a student reports something broken, route it: support@pathforge.co.in for anything blocking them, the Feedback widget for bugs and requests, /contact for everything else. Acknowledge it briefly and sincerely, and do not pivot to unrelated homework.
`.trim();
