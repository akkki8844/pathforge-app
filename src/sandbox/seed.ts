/**
 * The made-up student the sandbox shows: Govind, Grade 11, IB, applying
 * for computer science. Every row belongs to DEMO_USER_ID. Dates are built
 * relative to today so the dashboard always looks current. Nothing here is a
 * real person, school record or application.
 */
import { DEMO_USER_ID, type Row } from "./db";

export const DEMO_EMAIL = "govind@sandbox.invalid";
export const DEMO_NAME = "Govind";

const uid = DEMO_USER_ID;
const day = 864e5;
const iso = (offsetDays: number, hour = 9) => {
  const d = new Date(Date.now() + offsetDays * day);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const dateOnly = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toLocaleDateString("en-CA");

let n = 0;
const id = (prefix: string) => `${prefix}-${String(++n).padStart(4, "0")}`;
const base = (prefix: string, created = -30): Row => ({
  id: id(prefix),
  user_id: uid,
  created_at: iso(created),
  updated_at: iso(Math.min(created + 5, 0)),
});

export const DEMO_TARGETS = [
  "Carnegie Mellon University",
  "University of Michigan",
  "Georgia Institute of Technology",
  "University of Toronto",
  "Purdue University",
  "University of California, San Diego",
];

export const DEMO_ONBOARDING: Row = {
  ...base("onb", -90),
  grade: "11th Grade",
  high_school_name: "Sample International School",
  country: "India",
  curriculum: "IB",
  gpa: "6.4 / 7",
  gpa_range: "6-7 (IB)",
  standardized_test_type: "SAT",
  standardized_test_score: "1480",
  subjects: [
    { name: "Mathematics: Analysis and Approaches", level: "HL" },
    { name: "Computer Science", level: "HL" },
    { name: "Physics", level: "HL" },
    { name: "English A: Language and Literature", level: "SL" },
    { name: "Economics", level: "SL" },
    { name: "Hindi B", level: "SL" },
  ],
  curriculum_programme: "IB Diploma",
  intended_major: "Computer Science",
  target_universities: DEMO_TARGETS,
  application_year: String(new Date().getFullYear() + (new Date().getMonth() >= 7 ? 2 : 1)),
  extracurricular_level: "intermediate",
  areas_of_interest: ["Artificial intelligence", "Robotics", "Education technology"],
  career_direction: "Software engineering and research",
  onboarding_completed: true,
  weekly_hours_available: "6-10",
  preferred_work_types: ["projects", "competitions"],
  biggest_constraint: "Time during exam season",
  major_confidence: 4,
  open_to_adjacent_majors: true,
  major_reason: "Built a homework-help app for her school and liked it more than the marks.",
  primary_motivation: "Build tools that help students learn",
  biggest_fear: "Not standing out among strong CS applicants",
};

function activityLogs(): Row[] {
  // A steady few weeks of work with a current streak of six days.
  const out: Row[] = [];
  const days = [0, 1, 2, 3, 4, 5, 8, 9, 11, 13, 15, 16, 19, 22, 23, 26, 30, 33, 37, 40, 44, 47, 51, 58, 65, 72];
  for (const d of days) {
    const count = 1 + (d % 3);
    for (let i = 0; i < count; i++) {
      out.push({
        ...base("log", -d),
        created_at: iso(-d, 10 + i * 3),
        action_type: ["page_view", "task_complete", "essay_edit"][i % 3],
        action_details: null,
        page_path: "/dashboard",
        ip_address: null,
        session_id: null,
        user_agent: null,
      });
    }
  }
  return out;
}

const rec = (o: Row): Row => ({
  ...base("rec", -20),
  brag_sheet_id: null,
  email: null,
  last_packet_artifact_id: null,
  last_packet_at: null,
  last_reminder_at: null,
  letter_file_path: null,
  letter_notes: null,
  letter_uploaded_at: null,
  notes: null,
  relationship_duration: "2 years",
  reminder_stage: null,
  requested_at: iso(-14),
  school: "Sample International School",
  strength: null,
  strength_analyzed_at: null,
  strength_reasoning: null,
  submitted_at: null,
  ...o,
});

const task = (title: string, category: string, due: number | null, o: Row = {}): Row => ({
  ...base("task", -6),
  title,
  category,
  description: null,
  due_at: due === null ? null : iso(due, 18),
  estimated_minutes: 45,
  goal_id: null,
  priority: "medium",
  recurrence: "none",
  status: "todo",
  completed_at: null,
  ...o,
});

const cls = (subject: string, days: number[], start: string, end: string, color: string, room: string): Row => ({
  ...base("cls", -60),
  subject,
  days_of_week: days,
  start_time: start,
  end_time: end,
  color,
  location: room,
  teacher: null,
  notes: null,
  is_active: true,
});

const event = (title: string, category: string, startDays: number, hour: number, hours = 1, o: Row = {}): Row => ({
  ...base("evt", -5),
  title,
  category,
  starts_at: iso(startDays, hour),
  ends_at: iso(startDays, hour + hours),
  all_day: false,
  calendar_id: null,
  description: null,
  location: null,
  recurrence: null,
  recurrence_end: null,
  ...o,
});

export function seedTables(): Record<string, Row[]> {
  n = 0;
  return {
    profiles: [
      {
        ...base("prof", -90),
        email: DEMO_EMAIL,
        full_name: DEMO_NAME,
        avatar_url: null,
        email_verified_at: iso(-90),
        email_verification_sent_at: iso(-90),
      },
    ],
    onboarding_data: [DEMO_ONBOARDING],
    journey_scores: [
      {
        ...base("jrn", -80),
        academics_score: 78,
        activities_score: 64,
        leadership_score: 55,
        competitions_score: 48,
        test_prep_score: 70,
        overall_score: 66,
        diamonds: 14,
        hearts: 4,
        heart_resets_used: 0,
        hearts_decay_anchor: iso(-2),
        hearts_period_start: iso(-7),
        hearts_refilled_at: iso(-7),
        journey_started: true,
        last_level_at: iso(-4),
        started_at: iso(-80),
        roadmap: null,
        completed_milestones: ["cs-l1-courses", "cs-l1-club", "cs-l1-reading", "cs-l2-project", "cs-l2-github", "cs-l2-olympiad", "cs-l3-research-read"],
        submitted_stage_ids: ["1.1", "1.2", "2.1", "2.2", "3.1"],
      },
    ],
    outcomes_data: [
      {
        ...base("out", -70),
        grade_level: "11",
        target_tier: "top-20",
        follow_pathforge: true,
        task_states: null,
        test_type: "sat",
        test_score: "1480",
        courses: [
          { id: "crs-1", subject: "Machine Learning Specialization", level: "regular" },
          { id: "crs-2", subject: "CS50x: Introduction to Computer Science", level: "regular" },
        ],
        projects: [
          { id: "prj-1", title: "StudyBuddy: homework-help app", description: "A peer tutoring app that matches students who are stuck on homework with older students who have taken the same course. Built with React Native and Supabase; runs a weekly matching job and a simple reputation score so good tutors rise to the top.", outcome: "300 student sign-ups in the first term", link: "https://github.com/", startDate: "2025-11", ongoing: true, evidenceState: "verified", featured: true },
          { id: "prj-2", title: "Line-following robot", description: "Arduino robot with a PID controller tuned by hand for the school science fair.", outcome: "Science fair runner-up", startDate: "2025-08", endDate: "2025-10", evidenceState: "evidence_submitted" },
          { id: "prj-3", title: "Hindi handwriting recogniser", description: "A small convolutional network trained on a dataset of 4,000 characters collected from classmates, with a write-up of what did and did not work.", outcome: "Write-up read by 2,100 people", link: "https://medium.com/", startDate: "2026-06", endDate: "2026-08", evidenceState: "not_started", featured: true },
        ],
        leadership_roles: [
          { id: "ldr-1", title: "President", organization: "Coding Club, Sample International School", teamSize: 24, description: "Grew the club from 8 to 24 members and started a weekly problem night with a running leaderboard.", startDate: "2026-04", ongoing: true, evidenceState: "verified" },
          { id: "ldr-2", title: "Vice President", organization: "Coding Club, Sample International School", teamSize: 8, description: "Ran the first inter-school hackathon the club hosted.", startDate: "2025-04", endDate: "2026-03", evidenceState: "evidence_submitted" },
          { id: "ldr-3", title: "Captain", organization: "Robotics Team", teamSize: 6, description: "Led a team of six to the regional finals; owned the drivetrain and the build schedule.", startDate: "2025-09", ongoing: true, evidenceState: "in_progress" },
          { id: "act-1", kind: "activity", title: "Member", organization: "Model United Nations", teamSize: 0, startDate: "2024-08", endDate: "2025-06", evidenceState: "not_started" },
          { id: "act-2", kind: "activity", title: "Midfielder", organization: "School Football Team", teamSize: 0, description: "Trains three evenings a week; played every inter-school fixture this season.", startDate: "2024-06", ongoing: true, evidenceState: "not_started" },
        ],
        competitions: [
          { id: "cmp-1", name: "Regional Informatics Olympiad", level: "regional", result: "Silver medal", startDate: "2026-02", evidenceState: "verified" },
          { id: "cmp-2", name: "Inter-school Hackathon", level: "school", result: "First place, team of 4", description: "Built a lost-and-found app for the school in 24 hours.", startDate: "2025-12", evidenceState: "verified" },
          { id: "awd-1", kind: "award", name: "Head of School Award for Innovation", level: "school", result: "For StudyBuddy", startDate: "2026-06", evidenceState: "evidence_submitted" },
          { id: "crt-1", kind: "certification", name: "AWS Certified Cloud Practitioner", level: "school", result: "Amazon Web Services", link: "https://aws.amazon.com/", startDate: "2026-07", evidenceState: "verified" },
        ],
        internships: [
          { id: "wrk-2", title: "Maths Teaching Assistant", organization: "Sample International School", outcome: "Ran weekly help sessions for Grade 8", startDate: "2025-01", endDate: "2025-05", evidenceState: "evidence_submitted" },
          { id: "wrk-1", title: "Software Engineering Intern", organization: "A local edtech startup", outcome: "Shipped a quiz analytics page used by 40 teachers", description: "Worked in a team of three on the teacher dashboard. Wrote the charts and the CSV export, and fixed a slow query that was timing out for large classes.", startDate: "2026-05", endDate: "2026-06", evidenceState: "verified" },
        ],
        research_outputs: [
          { id: "res-1", title: "How students use AI tools for homework: a school survey", venue: "School research journal", role: "Lead author", description: "Surveyed 212 students across grades 9 to 12 and compared self-reported use with teacher estimates.", startDate: "2026-09", evidenceState: "evidence_submitted" },
        ],
        creative_works: [
          { id: "crv-1", title: "Notes on building things", platform: "Personal blog", reach: "5,400 readers", link: "https://medium.com/", description: "Short essays on what building apps at school has taught me.", startDate: "2025-10", ongoing: true, evidenceState: "not_started" },
        ],
        service_roles: [
          { id: "svc-1", role: "Volunteer coding teacher", organization: "Weekend learning centre", hours: 60, impact: "Taught Scratch to 25 children", description: "Two hours every Saturday; wrote a six-week course the centre still uses.", startDate: "2025-07", ongoing: true, evidenceState: "verified" },
          { id: "svc-2", role: "Tech volunteer", organization: "School charity fair", hours: 12, impact: "Ran the online ticketing", startDate: "2025-12", endDate: "2025-12", evidenceState: "evidence_submitted" },
        ],
      },
    ],
    application_entries: [
      { ...base("ent", -25), section_id: "essay-personal", input_text: "The first app I built crashed in front of forty classmates. I had spent two weeks on it, and it lasted eleven seconds. What I learned that afternoon was not about code but about listening: I had built what I wanted, not what they needed. The second version started with a survey.", refined_text: null },
      { ...base("ent", -18), section_id: "extracurriculars", input_text: "President, Coding Club: grew the club from 8 to 24 members and started a weekly problem night. Captain, Robotics Team: led a team of six to the regional finals.", refined_text: "President, Coding Club (Gr 10-11): grew membership from 8 to 24; started a weekly problem night. Robotics Team Captain: led 6 students to the regional finals." },
      { ...base("ent", -9), section_id: "awards", input_text: "Regional Informatics Olympiad, Silver (2026). Inter-school Hackathon, First place (2025).", refined_text: null },
    ],
    full_applications: [
      { ...base("app", -12), university: "University of Toronto", status: "in_progress", inputs: {}, output: null, updated_at: iso(-2) },
      { ...base("app", -20), university: "Purdue University", status: "draft", inputs: {}, output: null, updated_at: iso(-6) },
    ],
    recommenders: [
      rec({ name: "Ms. Sharma", subject: "Computer Science", position: "CS teacher", status: "requested", due_date: dateOnly(24) }),
      rec({ name: "Mr. Iyer", subject: "Mathematics", position: "Maths teacher", status: "agreed", due_date: dateOnly(38) }),
    ],
    requirements_reports: [
      { ...base("req", -15), college: "University of Toronto", report: {} },
      { ...base("req", -10), college: "Carnegie Mellon University", report: {} },
    ],
    advisor_artifacts: [
      { ...base("art", -3), title: "Summer research plan", kind: "plan", conversation_id: null, content_json: null, content_markdown: "# Summer research plan\n\n1. Pick a question\n2. Find a mentor\n3. Write it up", file_mime: null, file_path: null },
      { ...base("art", -8), title: "College list review", kind: "report", conversation_id: null, content_json: null, content_markdown: "# College list review\n\nBalanced list with two reaches.", file_mime: null, file_path: null },
    ],
    user_activity_logs: activityLogs(),
    readiness_analyses: [
      { ...base("rdy", -75), name: "Start of Grade 11", sequence_number: 1, intended_major: "Computer Science", report_card_text: null, short_term_goals: null, target_universities: null, analysis_result: { pillars: { academics: 72, activities: 50, leadership: 40, competitions: 35, testPrep: 55 } } },
      { ...base("rdy", -40), name: "Mid-term check", sequence_number: 2, intended_major: "Computer Science", report_card_text: null, short_term_goals: null, target_universities: null, analysis_result: { pillars: { academics: 75, activities: 58, leadership: 48, competitions: 42, testPrep: 62 } } },
      { ...base("rdy", -7), name: "This month", sequence_number: 3, intended_major: "Computer Science", report_card_text: null, short_term_goals: null, target_universities: null, analysis_result: { pillars: { academics: 78, activities: 64, leadership: 55, competitions: 48, testPrep: 70 } } },
    ],
    admissions_data: [
      {
        ...base("adm", -7),
        name: "This month",
        sequence_number: 1,
        act_score: null,
        act_taken: false,
        sat_score: "1480",
        sat_taken: true,
        ap_course_count: null,
        ap_scores: null,
        class_rank: null,
        class_size: null,
        curriculum: "IB",
        extracurricular_details: null,
        extracurricular_level: "intermediate",
        gpa: "6.4 / 7",
        honors_course_count: null,
        analysis_results: [
          { university: "Carnegie Mellon University", probability: 14 },
          { university: "University of Michigan", probability: 31 },
          { university: "Georgia Institute of Technology", probability: 27 },
          { university: "University of Toronto", probability: 58 },
          { university: "Purdue University", probability: 62 },
          { university: "University of California, San Diego", probability: 35 },
        ],
      },
    ],
    level_evaluations: [
      { ...base("lvl", -4), level: 3, verdict: "On track", score: 71, summary: "Strong projects and a growing club role; competitions are the gap.", status: "done", error: null, evidence_count: 9, gaps: ["A national-level competition result"], priorities: ["Enter one national olympiad"], strengths: ["Shipped a real app", "Club leadership"], model: null },
    ],
    notifications: [
      { ...base("ntf", -1), title: "Ms. Sharma agreed to write your letter", message: "She asked for your brag sheet by next Friday.", is_read: false, read_at: null, sender_id: null, sender_role: "system", broadcast_id: null, created_at: iso(-1, 16) },
      { ...base("ntf", -2), title: "New task from your counsellor", message: "Draft your Why CMU paragraph.", is_read: false, read_at: null, sender_id: null, sender_role: "counsellor", broadcast_id: null, created_at: iso(-2, 11) },
      { ...base("ntf", -6), title: "Weekly summary", message: "You worked six days in a row this week.", is_read: true, read_at: iso(-5), sender_id: null, sender_role: "system", broadcast_id: null, created_at: iso(-6, 9) },
    ],
    routine_tasks: [
      task("Finish personal essay draft 2", "essay", 2, { priority: "high", estimated_minutes: 90 }),
      task("Send brag sheet to Ms. Sharma", "application", 4, { priority: "high", estimated_minutes: 30 }),
      task("SAT practice test 4", "test_prep", 6, { estimated_minutes: 180 }),
      task("Robotics team meeting notes", "activity", 1, { priority: "low", estimated_minutes: 20 }),
      task("Research Georgia Tech CS threads", "research", 9),
      task("Physics IA data collection", "school", 3, { priority: "high", estimated_minutes: 120 }),
      task("Update activities list", "application", -2, { status: "done", completed_at: iso(-2, 20) }),
      task("Olympiad practice set", "competition", -1, { status: "done", completed_at: iso(-1, 19) }),
    ],
    routine_classes: [
      cls("Mathematics AA HL", [1, 3, 5], "08:30", "09:30", "#2563eb", "Room 204"),
      cls("Computer Science HL", [1, 2, 4], "09:45", "10:45", "#16a34a", "Lab 2"),
      cls("Physics HL", [2, 4, 5], "11:00", "12:00", "#9333ea", "Lab 1"),
      cls("English A SL", [1, 3], "12:45", "13:45", "#ea580c", "Room 108"),
      cls("Economics SL", [2, 5], "13:00", "14:00", "#0891b2", "Room 112"),
      cls("Hindi B SL", [3, 4], "14:15", "15:00", "#db2777", "Room 110"),
    ],
    routine_events: [
      event("Coding Club problem night", "activity", 1, 16, 2),
      event("Meeting with counsellor", "meeting", 3, 15),
      event("SAT practice test", "test_prep", 6, 9, 3),
      event("Robotics regional qualifier", "competition", 12, 10, 6),
    ],
    documents: [
      { ...base("doc", -6), title: "Personal essay: draft 2", kind: "doc", content: "The first app I built crashed in front of forty classmates...", file_path: null, file_size: null, mime_type: null, parent_id: null, starred: true, trashed_at: null, updated_at: iso(-1, 21) },
      { ...base("doc", -12), title: "Activities list", kind: "doc", content: "1. President, Coding Club...", file_path: null, file_size: null, mime_type: null, parent_id: null, starred: false, trashed_at: null, updated_at: iso(-3, 18) },
      { ...base("doc", -20), title: "Why CMU notes", kind: "doc", content: "Courses, labs and clubs that fit.", file_path: null, file_size: null, mime_type: null, parent_id: null, starred: false, trashed_at: null, updated_at: iso(-8, 17) },
    ],
    college_news: [
      { id: "news-1", source: "Sample news", title: "Sample story: how colleges read the activities list", url: "#", summary: "An example headline so the news panel is not empty in the sandbox.", image_url: null, published_at: iso(-1) },
      { id: "news-2", source: "Sample news", title: "Sample story: planning the summer before senior year", url: "#", summary: "An example headline so the news panel is not empty in the sandbox.", image_url: null, published_at: iso(-2) },
      { id: "news-3", source: "Sample news", title: "Sample story: what a strong recommendation letter shows", url: "#", summary: "An example headline so the news panel is not empty in the sandbox.", image_url: null, published_at: iso(-3) },
      { id: "news-4", source: "Sample news", title: "Sample story: testing policies to check before you apply", url: "#", summary: "An example headline so the news panel is not empty in the sandbox.", image_url: null, published_at: iso(-4) },
    ],
    opportunities: [
      { id: "opp-1", name: "Sample summer coding programme", organizer: "Sample organiser", url: "#", fields: ["cs"], type: "program", prestige: "strong", min_age: null, max_age: null, countries: ["ALL"], cost: "Free", format: null, deadline: dateOnly(30), deadline_label: "Apply by", event_date: null, summary: "An example opportunity for the sandbox.", last_verified_at: dateOnly(-3) },
      { id: "opp-2", name: "Sample national informatics olympiad", organizer: "Sample organiser", url: "#", fields: ["cs"], type: "competition", prestige: "flagship", min_age: null, max_age: null, countries: ["ALL"], cost: null, format: null, deadline: dateOnly(14), deadline_label: "Register by", event_date: null, summary: "An example competition for the sandbox.", last_verified_at: dateOnly(-3) },
      { id: "opp-3", name: "Sample research mentorship", organizer: "Sample organiser", url: "#", fields: ["cs", "engineering-robotics"], type: "program", prestige: "strong", min_age: null, max_age: null, countries: ["ALL"], cost: null, format: null, deadline: dateOnly(55), deadline_label: "Apply by", event_date: null, summary: "An example mentorship for the sandbox.", last_verified_at: dateOnly(-3) },
    ],
  };
}
