-- `ai_usage_logs_feature_type_check` only allowed 5 values (advisor,
-- essay_refiner, linkedin_analysis, support_chat, report_card) — the set it
-- was created with. Every edge function shipped since then
-- (lor-strength, lor-strategy, lor-request-email, resume, essay, admissions,
-- requirements, counselor-strategy, journey-ai, linkedin-grow, find-professors,
-- firecrawl-search, voice-advisor, refine-text) calls consume_credits /
-- consume_credit / inserts into this table with a feature_type outside that
-- list, which fails the CHECK constraint (23514) and aborts the whole call.
--
-- This is why "Analyze" on the Professors/LOR page and the Resume builder's
-- LinkedIn import intermittently failed with an opaque error — the credit
-- deduction (or usage log write) was rejected at the database layer before
-- the edge function's own logic ever ran into a problem.
--
-- Purely additive: widens the allow-list to every feature_type the codebase
-- actually uses today. Nothing is removed.
ALTER TABLE ai_usage_logs DROP CONSTRAINT ai_usage_logs_feature_type_check;
ALTER TABLE ai_usage_logs ADD CONSTRAINT ai_usage_logs_feature_type_check CHECK (
  feature_type = ANY (ARRAY[
    'advisor','essay_refiner','linkedin_analysis','support_chat','report_card',
    'activity_search','admissions','counselor_strategy','essay','find_professors',
    'journey','linkedin_grow','lor_request','lor_request_email','lor_strategy',
    'lor_strength','refine_text','requirements','resume','voice_advisor'
  ]::text[])
);
