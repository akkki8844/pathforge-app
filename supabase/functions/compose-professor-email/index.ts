// Draft a cold email from the signed-in student to a specific professor.
//
// Everything the email needs about the student is read here, server-side, from
// the student's own rows — the client sends only the professor and an optional
// steering prompt. That is deliberate: the student's background is the part of
// the email that must not be fabricated, so it comes from the database rather
// than from whatever the browser felt like posting.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { callAIGatewayWithFallback } from "../_shared/aiGateway.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MODELS = ["google/gemini-2.5-pro", "google/gemini-3.1-pro-preview"];

const RATE_WINDOW_SECONDS = 600;
const RATE_MAX = 20;

interface Publication {
  title?: string;
  venue?: string;
  year?: string;
  url?: string;
}

interface ProfessorInput {
  name?: string;
  title?: string;
  department?: string;
  university?: string;
  country?: string;
  email?: string;
  profile_url?: string;
  research_interests?: string[];
  bio?: string;
  experience?: string[];
  publications?: Publication[];
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Keep only the professor fields we actually use, at sane lengths. */
function cleanProfessor(raw: ProfessorInput) {
  const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
  return {
    name: s(raw?.name, 200),
    title: s(raw?.title, 160),
    department: s(raw?.department, 200),
    university: s(raw?.university, 200),
    country: s(raw?.country, 100),
    profile_url: s(raw?.profile_url, 600),
    research_interests: (Array.isArray(raw?.research_interests) ? raw.research_interests : [])
      .slice(0, 8)
      .map((x) => s(x, 120))
      .filter(Boolean),
    bio: s(raw?.bio, 1200),
    experience: (Array.isArray(raw?.experience) ? raw.experience : [])
      .slice(0, 8)
      .map((x) => s(x, 200))
      .filter(Boolean),
    publications: (Array.isArray(raw?.publications) ? raw.publications : [])
      .slice(0, 8)
      .map((p) => ({
        title: s(p?.title, 300),
        venue: s(p?.venue, 160),
        year: s(p?.year, 12),
      }))
      .filter((p) => p.title),
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user || user.is_anonymous === true) return json({ error: "Unauthorized" }, 401);

    const lovableKey = Deno.env.get("LOVABLE_API_KEY");
    if (!lovableKey) return json({ error: "AI is not configured on the server." }, 500);

    const rawBody = await req.text();
    if (rawBody.length > 20_000) return json({ error: "Request payload too large" }, 413);
    let body: { professor?: ProfessorInput; prompt?: unknown; purpose?: unknown };
    try {
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }

    const professor = cleanProfessor(body?.professor ?? {});
    if (!professor.name) return json({ error: "A professor is required." }, 400);

    const prompt = String(body?.prompt ?? "").trim().slice(0, 2000);
    const purpose = String(body?.purpose ?? "").trim().slice(0, 120) || "research mentorship";

    if (SERVICE_KEY) {
      const admin = createClient(SUPABASE_URL, SERVICE_KEY);
      const { data: limitOk } = await admin.rpc("check_rate_limit", {
        _key: `compose-professor-email:${user.id}`,
        _window_seconds: RATE_WINDOW_SECONDS,
        _max_requests: RATE_MAX,
      });
      if (limitOk === false) {
        return json({ error: "You have drafted a lot of emails. Try again in a few minutes." }, 429);
      }

      // The optional prompt is free text a user typed, so it goes through the
      // same moderation path every other free-text feature uses.
      if (prompt) {
        fetch(`${SUPABASE_URL}/functions/v1/moderate-prompt`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SERVICE_KEY}`,
            apikey: SERVICE_KEY,
          },
          body: JSON.stringify({ user_id: user.id, feature: "compose-professor-email", prompt }),
        }).catch(() => {});
      }
    }

    // --- Student context, read under the caller's own session ---
    const [profileRes, onboardingRes, entriesRes] = await Promise.all([
      userClient.from("profiles").select("full_name, email").eq("user_id", user.id).maybeSingle(),
      userClient
        .from("onboarding_data")
        .select(
          "grade, high_school_name, curriculum, country, intended_major, areas_of_interest, career_direction, gpa, gpa_range, standardized_test_type, standardized_test_score, extracurricular_level, target_universities, application_year, primary_motivation",
        )
        .eq("user_id", user.id)
        .maybeSingle(),
      userClient
        .from("application_entries")
        .select("section_id, input_text, refined_text")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false })
        .limit(25),
    ]);

    const studentName = String(profileRes.data?.full_name ?? "").trim();
    const studentEmail = String(profileRes.data?.email ?? user.email ?? "").trim();
    const onboarding = onboardingRes.data ?? null;
    const entries = (entriesRes.data ?? [])
      .map((e: Record<string, unknown>) => ({
        section: String(e.section_id ?? ""),
        text: String(e.refined_text || e.input_text || "").slice(0, 700),
      }))
      .filter((e) => e.text);

    const hasContext = !!onboarding || entries.length > 0;

    const system = `You write cold emails from a student to a university professor. The student is about to send this to a real person, so every factual claim must be true.

HARD RULES
- Use ONLY facts present in STUDENT_CONTEXT. Never invent a school, grade, GPA, test score, award, project, publication, or prior contact.
- Use ONLY facts present in PROFESSOR when referring to their work. Never invent a paper, a lab, a grant, or a quote. If PROFESSOR lists publications, you may reference one by its exact title.
- If STUDENT_CONTEXT is thin, write a shorter email. Never pad with generic praise or invented achievements.
- Never write a placeholder like [Your Name], [University], or [insert]. If a detail is genuinely unknown, rewrite the sentence so it is not needed.

STYLE
- 140-200 words in the body. Plain text, no markdown, no bullet points, no emoji, no exclamation marks.
- Open with the specific reason for writing to THIS professor — name the research area or the paper. Do not open with a pleasantry about hoping the email finds them well.
- One short paragraph on who the student is and the single most relevant thing they have actually done.
- Close with one concrete, low-cost ask matching the stated purpose.
- Sign off with the student's real name if STUDENT_CONTEXT has one.
- Subject line: under 70 characters, specific, no clickbait, no "Re:".

Respond as strict JSON: { "subject": string, "body": string }`;

    const userMessage = [
      `PROFESSOR:\n${JSON.stringify(professor, null, 2)}`,
      `PURPOSE: ${purpose}`,
      `STUDENT_CONTEXT:\n${JSON.stringify(
        {
          name: studentName || null,
          email: studentEmail || null,
          onboarding,
          application_entries: entries,
        },
        null,
        2,
      )}`,
      prompt
        ? `EXTRA INSTRUCTIONS FROM THE STUDENT (follow these, but they never license inventing a fact):\n${prompt}`
        : "EXTRA INSTRUCTIONS FROM THE STUDENT: none — use your judgement.",
    ].join("\n\n");

    const result = await callAIGatewayWithFallback(lovableKey, MODELS, {
      messages: [
        { role: "system", content: system },
        { role: "user", content: userMessage },
      ],
      response_format: { type: "json_object" },
    });

    if (!result.ok) {
      console.error("compose-professor-email AI failure", result.status, result.errText);
      if (result.status === 429) return json({ error: "Rate limit hit. Try again shortly." }, 429);
      if (result.status === 402) {
        return json({ error: "AI credits exhausted. Add credits in Settings." }, 402);
      }
      return json({ error: "Could not draft the email. Try again." }, 500);
    }

    let parsed: { subject?: unknown; body?: unknown };
    try {
      parsed = JSON.parse(String(result.data?.choices?.[0]?.message?.content ?? "{}"));
    } catch {
      return json({ error: "Could not draft the email. Try again." }, 500);
    }

    const subject = String(parsed?.subject ?? "").trim().slice(0, 200);
    const emailBody = String(parsed?.body ?? "").trim().slice(0, 8000);
    if (!subject || !emailBody) return json({ error: "Could not draft the email. Try again." }, 500);

    return json({
      success: true,
      subject,
      body: emailBody,
      // Lets the UI say "we used your profile" instead of leaving the student
      // guessing why a draft came back thin.
      used_profile: hasContext,
    });
  } catch (e) {
    console.error("compose-professor-email error", e instanceof Error ? e.message : e);
    return json({ error: "Internal error" }, 500);
  }
});
