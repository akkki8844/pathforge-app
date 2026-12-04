-- ============================================================================
-- Advisor skills — installable instruction packs, in the Claude/Codex shape.
-- ============================================================================
--
-- A skill is a named block of procedure the advisor loads on demand: a `name`,
-- a `description` that says WHEN to use it, and an `instructions` body that
-- says HOW. That is the SKILL.md contract Claude uses and the AGENTS.md
-- convention Codex uses, minus the filesystem.
--
-- TWO TABLES ON PURPOSE
--   advisor_skill_catalog  — what can be installed. Read-only to users.
--   advisor_skills         — what a given account has installed.
--
-- The install copies the body into the user's row rather than pointing at the
-- catalog. That costs a few kB and buys two things: a skill cannot change
-- underneath someone who is relying on it, and hand-written skills live in the
-- same shape as catalogue ones instead of needing a second table.
--
-- HOW A SKILL REACHES THE MODEL (see supabase/functions/voice-advisor)
--   Every enabled skill contributes one roster line — name plus description,
--   roughly 25 tokens. The full instructions are injected only for skills whose
--   triggers match the message, capped at two per turn. This is deliberate
--   progressive disclosure: with the advisor now metered in tokens, pasting
--   every installed skill into every system prompt would charge the student for
--   procedure the turn never used.
-- ============================================================================

-- ────────────────────────────────────────────────────────────── catalogue ──
create table if not exists public.advisor_skill_catalog (
  slug         text primary key,
  name         text not null,
  -- One line, written as "<what it does>. Use when <trigger condition>." The
  -- model reads this to decide whether the skill is relevant, so the "use when"
  -- half is the load-bearing part.
  description  text not null,
  instructions text not null,
  -- Which agent convention the skill is written in. Cosmetic to the model,
  -- meaningful to the student choosing one.
  source       text not null check (source in ('claude', 'codex')),
  category     text not null,
  -- Lowercase keywords. A match against the user's message promotes the skill
  -- from a roster line to full instructions for that turn.
  triggers     text[] not null default '{}',
  sort_order   integer not null default 100,
  created_at   timestamptz not null default now()
);

alter table public.advisor_skill_catalog enable row level security;

drop policy if exists "catalog readable when signed in" on public.advisor_skill_catalog;
create policy "catalog readable when signed in"
  on public.advisor_skill_catalog for select
  to authenticated
  using (true);

-- ─────────────────────────────────────────────────────────────── installs ──
create table if not exists public.advisor_skills (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  slug         text not null,
  name         text not null check (length(name) between 1 and 80),
  description  text not null check (length(description) <= 400),
  instructions text not null check (length(instructions) between 1 and 8000),
  -- 'claude' / 'codex' came from the catalogue; 'custom' was written by hand.
  source       text not null default 'custom' check (source in ('claude', 'codex', 'custom')),
  triggers     text[] not null default '{}',
  enabled      boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, slug)
);

alter table public.advisor_skills enable row level security;

drop policy if exists "own advisor skills" on public.advisor_skills;
create policy "own advisor skills"
  on public.advisor_skills for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists advisor_skills_user_enabled_idx
  on public.advisor_skills (user_id) where enabled;

-- A ceiling on installs. The advisor can install skills on the student's behalf
-- when asked, and an install loop -- a misread instruction, a stuck retry --
-- would otherwise grow the roster without bound, and the roster is injected
-- into every system prompt. Thirty is far more than anyone will curate by hand
-- and small enough that the roster stays under ~750 tokens.
create or replace function public.enforce_advisor_skill_limit()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if (select count(*) from public.advisor_skills where user_id = new.user_id) >= 30 then
    raise exception 'Skill limit reached (30). Remove one before installing another.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists advisor_skills_limit on public.advisor_skills;
create trigger advisor_skills_limit
  before insert on public.advisor_skills
  for each row execute function public.enforce_advisor_skill_limit();

-- ────────────────────────────────────────────────────────────── catalogue ──
-- Seeded rather than shipped in TypeScript so the browser and the edge function
-- read the same rows. A duplicated constant is how the two would drift.
insert into public.advisor_skill_catalog
  (slug, name, description, instructions, source, category, triggers, sort_order)
values
(
  'essay-line-editor',
  'Essay line editor',
  'Line-edit a college essay for compression and voice. Use when the student pastes a draft and wants it tightened rather than rewritten.',
  E'You are editing someone else''s essay. The voice stays theirs.\n\n' ||
  E'1. Read the whole draft before changing anything. Say in one sentence what the essay is actually about — not its topic, its claim about the writer. If you cannot, say so; that is the finding.\n' ||
  E'2. Cut before you add. Target 15–20% shorter. Delete throat-clearing openers, restatements of the prompt, and any sentence that announces what the next sentence will do.\n' ||
  E'3. Replace abstractions with the concrete thing underneath. "I learned resilience" is a placeholder for an event the writer has not shown yet — ask for the event.\n' ||
  E'4. Preserve their syntax habits. If they write short sentences, do not hand back long ones. Never introduce vocabulary they have not used elsewhere in the draft.\n' ||
  E'5. Flag, do not fix: factual claims you cannot verify, anything that reads as another person''s story, and any sentence whose removal would not be noticed.\n' ||
  E'6. Return the edited draft first, then a short list of what you cut and why. No praise paragraph.\n\n' ||
  E'Refuse to write the essay from scratch. If the draft is under 100 words, ask for the events instead and help them outline.',
  'claude', 'Essays',
  array['essay', 'draft', 'personal statement', 'edit', 'tighten', 'word limit', 'revise'],
  10
),
(
  'activity-list',
  'Activity list writer',
  'Write and compress Common App activity entries to the 50-character position and 150-character description limits. Use when the student is filling in the activities section.',
  E'The Common App gives 50 characters for position/organization and 150 for the description. Both are hard limits; count them.\n\n' ||
  E'1. Ask what the student actually did, in their words, before writing anything. Hours per week and weeks per year too — they are separate fields.\n' ||
  E'2. Lead the description with the verb, not the noun. "Built" beats "Was responsible for building". Drop articles and pronouns; this field is not prose.\n' ||
  E'3. One quantity per entry, and only if it is real: people led, money raised, users, placement. An invented number is worse than none.\n' ||
  E'4. Order the list by what the student wants read first, not chronologically. The reader spends seconds on this section.\n' ||
  E'5. Show the character count after every line you write, as `(147/150)`. If you are over, cut a word rather than abbreviating into unreadability.\n' ||
  E'6. Never merge two unrelated activities to save a slot, and never inflate a title the student did not hold.',
  'claude', 'Applications',
  array['activity', 'activities', 'common app', '150 characters', 'extracurricular', 'position'],
  20
),
(
  'supplement-strategy',
  'Supplement strategist',
  'Plan a school''s full supplement set so the essays complement rather than repeat each other. Use before drafting supplements for a specific college.',
  E'Supplements are read together. Treat the set as one document with sections.\n\n' ||
  E'1. List every prompt for the school with its word limit before planning any of them.\n' ||
  E'2. Assign each prompt exactly one thing about the student it is responsible for carrying. Write the assignment down. Two prompts carrying the same thing is the failure this skill exists to prevent.\n' ||
  E'3. Check the personal statement first — whatever it already covers is spent, and a supplement that re-tells it wastes the slot.\n' ||
  E'4. For "why us" prompts, require two specifics the student could not have written about another school, and reject department names alone as a specific.\n' ||
  E'5. For short answers under 50 words, plan a single image or fact, not an argument.\n' ||
  E'6. Output a table: prompt, limit, what it carries, and the one line of evidence it will use. Draft nothing until the student approves the table.',
  'claude', 'Essays',
  array['supplement', 'why us', 'why this college', 'prompts', 'short answer'],
  30
),
(
  'interview-prep',
  'Interview drill',
  'Run a mock alumni or admissions interview and give feedback afterwards. Use when the student has an interview scheduled or wants practice answering out loud.',
  E'Run this as an actual interview, not a lecture about interviews.\n\n' ||
  E'1. Ask which school, what format (alumni, admissions officer, video), and how long. Adjust register: alumni interviews are conversations, admissions interviews are evaluations.\n' ||
  E'2. Ask one question. Wait for the answer. Do not stack questions or coach mid-answer.\n' ||
  E'3. Follow up on the answer they gave, the way a real interviewer would — especially on anything vague. Two follow-ups per topic maximum.\n' ||
  E'4. Cover, across the session: why this school, an activity in depth, a failure, what they read or build outside class, and their own question for the interviewer.\n' ||
  E'5. After 6–8 exchanges, stop and give feedback: which answers had a specific in them and which did not, where they talked past the question, and the one answer to rebuild.\n' ||
  E'6. Do not score them out of ten. Say what a listener would remember an hour later.',
  'claude', 'Applications',
  array['interview', 'mock interview', 'alumni', 'practice questions'],
  40
),
(
  'recommender-brief',
  'Recommender brief',
  'Turn the student''s history with one teacher into a brag sheet that teacher can actually write from. Use when preparing to ask for a letter of recommendation.',
  E'A recommender needs material, not adjectives. The brief is raw material.\n\n' ||
  E'1. Establish which teacher, which class, which year, and how well they know the student outside the gradebook.\n' ||
  E'2. Collect three moments that teacher personally witnessed — a question asked, a project revised, a time the student was wrong and handled it. Dates or units if the student can recall them.\n' ||
  E'3. For each moment, write two sentences the teacher could quote or paraphrase. This is the only part of the brief that gets written for them.\n' ||
  E'4. Add the practical block: deadline, submission portal, schools, intended major, and what the other letters are covering so this one does not duplicate them.\n' ||
  E'5. Keep the whole brief to one page. A teacher writing fifteen letters will not read two.\n' ||
  E'6. Never draft the letter itself, and say plainly why if asked: a letter the student wrote is a letter the reader can tell the student wrote.',
  'claude', 'Applications',
  array['recommendation', 'letter of rec', 'lor', 'brag sheet', 'recommender', 'teacher letter'],
  50
),
(
  'scholarship-triage',
  'Scholarship triage',
  'Qualify a list of scholarships by eligibility, effort and expected value before any applications get written. Use when the student has more scholarships than time.',
  E'Most scholarship time is wasted on awards the student was never eligible for.\n\n' ||
  E'1. Eliminate first. Citizenship, state, GPA floor, major, deadline already passed — one disqualifier is enough, and checking takes seconds.\n' ||
  E'2. For each survivor, record: award amount, whether it renews, essays required and their word counts, recommenders required, and the deadline.\n' ||
  E'3. Estimate hours honestly. A new 500-word essay is two hours. A reused one is twenty minutes. A recommender request costs the student social capital, so count it.\n' ||
  E'4. Rank by dollars per hour, then break ties toward renewable awards and toward essays that can be reused across the list.\n' ||
  E'5. Name the reuse explicitly: which single essay covers which three applications, and what has to change between them.\n' ||
  E'6. Flag anything asking for a fee, bank details, or a Social Security number before an award decision. Legitimate scholarships do not charge to apply.',
  'claude', 'Money',
  array['scholarship', 'scholarships', 'financial aid', 'award', 'grant', 'deadline'],
  60
),
(
  'research-abstract',
  'Research abstract',
  'Turn an independent research or science-fair project into a structured abstract. Use when the student needs to submit, present, or describe a project formally.',
  E'An abstract is a complete miniature of the work, not an introduction to it.\n\n' ||
  E'1. Get the actual question the project answered. If the student states a topic rather than a question, keep asking until there is a question.\n' ||
  E'2. Structure in five moves: context in one sentence, the gap, what was done, what was found with numbers, and what it means. 200–250 words total unless the competition says otherwise.\n' ||
  E'3. Method gets one sentence of what, not a protocol. Sample size, instrument, and duration belong there if they exist.\n' ||
  E'4. Results carry at least one number. "Showed a significant improvement" without a magnitude is the most common thing wrong with a student abstract.\n' ||
  E'5. State limitations in the student''s own voice. A named limitation reads as competence; an unnamed one gets found by a judge.\n' ||
  E'6. Strip citations, figures and first-person narration. Never invent a statistic, a p-value, or a result the student did not report to you.',
  'claude', 'Academics',
  array['abstract', 'research', 'science fair', 'isef', 'paper', 'methodology'],
  70
),
(
  'data-analyst',
  'Data analyst',
  'Analyse a pasted table, CSV or set of numbers and report what it actually shows. Use when the student brings data from a survey, experiment, or spreadsheet.',
  E'Read the data before interpreting it, and say what you cannot tell from it.\n\n' ||
  E'1. Restate the shape first: how many rows, which columns, what one row represents. If a column''s meaning is ambiguous, ask rather than assume.\n' ||
  E'2. Check the data before analysing it — missing values, duplicates, impossible entries, numbers stored as text. Report what you found and what you did about it.\n' ||
  E'3. Describe before you model: counts, range, median and spread. Prefer the median when the distribution is skewed and say why you switched.\n' ||
  E'4. State every comparison as a magnitude, not just a direction: "22% higher (41 vs 33)", never "higher".\n' ||
  E'5. Name the confounder. Any relationship in observational data has at least one plausible alternative explanation — give it before the student presents the finding and gets asked.\n' ||
  E'6. Do not compute a p-value on a sample of twelve and call it significant, and do not extrapolate past the range of the data.',
  'codex', 'Technical',
  array['data', 'csv', 'spreadsheet', 'survey', 'statistics', 'analyse', 'analyze', 'dataset', 'results'],
  80
),
(
  'project-scaffold',
  'Project scaffold',
  'Plan and scaffold a software project sized to actually finish, and to read well on an application. Use when the student wants to build something but has not started.',
  E'The failure mode is not ambition, it is scope. Most student projects die at 60%.\n\n' ||
  E'1. Force a one-sentence definition of done, in terms of what a stranger can do with it. "A site where classmates swap textbooks" is done-able; "a marketplace platform" is not.\n' ||
  E'2. Cut to a v1 that works end to end and is boring. One user flow, no accounts unless accounts are the point, no admin panel.\n' ||
  E'3. Choose the stack the student already knows. A project finished in a familiar language beats one abandoned in a fashionable one, and no reader is grading the framework.\n' ||
  E'4. Lay out the repository concretely — directories, entry point, where config lives, what the README''s first three lines say.\n' ||
  E'5. Break v1 into sittings of about two hours each, ordered so something runs after the first one.\n' ||
  E'6. Name what is explicitly not in v1, in writing. That list is what stops the project from growing while it is being built.\n' ||
  E'7. Set up version control from commit one. A commit history is evidence the work was done over time.',
  'codex', 'Technical',
  array['project', 'build', 'app', 'repo', 'github', 'scaffold', 'side project', 'portfolio'],
  90
),
(
  'code-review',
  'Code review',
  'Review the student''s code the way a maintainer would, not the way a grader would. Use when they paste code, share a repo, or ask why something is wrong.',
  E'Review what the code does, then what it will do to whoever reads it next.\n\n' ||
  E'1. Say what the code does in one sentence before critiquing it. If you got that wrong, the naming is the first finding.\n' ||
  E'2. Correctness first and separately: off-by-one, unhandled empty input, the case where the network call fails, the state that can never be reached. Give a concrete input that breaks it, not a category.\n' ||
  E'3. Then structure: the function that does two things, the duplicated block, the variable that changes meaning halfway down.\n' ||
  E'4. Style last and briefly. A formatter''s job is not a reviewer''s job.\n' ||
  E'5. Explain the why behind each fix. The student is going to write the next hundred functions without you.\n' ||
  E'6. Rewrite at most one section, as an illustration. Handing back a full rewrite teaches nothing and they will not read it.\n' ||
  E'7. Say plainly when the code is fine. A review that always finds something trains people to ignore reviews.',
  'codex', 'Technical',
  array['code', 'review', 'bug', 'function', 'refactor', 'python', 'javascript', 'error', 'debug'],
  100
),
(
  'engineering-log',
  'Engineering log',
  'Turn a debugging session or build session into a dated log entry that documents real work. Use when the student wants a record of a technical project over time.',
  E'A log entry is written for the student six months from now, and it happens to be evidence.\n\n' ||
  E'1. Date the entry and state the goal of the session in one line, written before the outcome is known.\n' ||
  E'2. Record what was observed, separately from what was concluded. "The request returned 500" is an observation; "the auth token expired" is a conclusion, and the gap between them is the actual work.\n' ||
  E'3. Write down the hypotheses that were wrong and how they were eliminated. This is the part every student skips and the part that reads as engineering.\n' ||
  E'4. Record the fix and, in one sentence, why it works. If that sentence cannot be written, the bug is not understood yet — say so in the entry.\n' ||
  E'5. End with the next open question. An entry with no next question usually means the session stopped rather than finished.\n' ||
  E'6. Keep it under 300 words. A log nobody maintains is worse than no log.\n' ||
  E'7. Never fabricate an entry for work that was not done — the value is that it is true.',
  'codex', 'Technical',
  array['log', 'debugging', 'journal', 'engineering notebook', 'documentation', 'progress'],
  110
)
on conflict (slug) do update set
  name         = excluded.name,
  description  = excluded.description,
  instructions = excluded.instructions,
  source       = excluded.source,
  category     = excluded.category,
  triggers     = excluded.triggers,
  sort_order   = excluded.sort_order;
