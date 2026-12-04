/**
 * The practice bank, loaded at runtime.
 *
 * Questions, answers and explanations live in the database (readable only by
 * signed-in users), not in the browser bundle, so the answer key cannot be
 * read without an account. The authored source and the seed exporter are in
 * `scripts/testprep-content/`.
 *
 * `loadQuestionBank()` fills the arrays and maps below in place; Test Prep
 * pages render only after it resolves (see `TestPrepGate` in App.tsx), so the
 * synchronous helpers keep working unchanged.
 */

import { supabase } from "@/integrations/supabase/client";
import type { Question } from "./types";
import { PRACTICE_FORMS } from "./content/forms";

/** Every test's practice bank together (practice-test questions excluded). */
export const BANK_QUESTIONS: Question[] = [];
/** Every question that exists, bank and practice tests alike. */
export const ALL_QUESTIONS: Question[] = [];
export const QUESTION_BY_ID = new Map<string, Question>();
/** Questions per `testId:skillId` in the bank. */
export const QUESTION_COUNT_BY_SKILL: Record<string, number> = {};
export const QUESTION_COUNT_BY_DOMAIN: Record<string, number> = {};

export function questionById(id: string): Question | undefined {
  return QUESTION_BY_ID.get(id);
}

type Row = { id: string; position: number; form_id: string | null; form_module: string | null; data: Question };
type Module = "rw1" | "rw2" | "math1" | "math2";

let loading: Promise<void> | null = null;

export function questionBankLoaded(): boolean {
  return ALL_QUESTIONS.length > 0;
}

export function loadQuestionBank(): Promise<void> {
  if (questionBankLoaded()) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    const rows: Row[] = [];
    const PAGE = 500;
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("testprep_questions")
        .select("id, position, form_id, form_module, data")
        .order("position")
        .range(from, from + PAGE - 1);
      if (error) throw error;
      rows.push(...((data ?? []) as unknown as Row[]));
      if (!data || data.length < PAGE) break;
    }
    for (const r of rows) {
      const q = r.data;
      ALL_QUESTIONS.push(q);
      QUESTION_BY_ID.set(q.id, q);
      if (r.form_id) {
        const form = PRACTICE_FORMS.find((f) => f.id === r.form_id);
        if (form && r.form_module) form[r.form_module as Module].push(q);
      } else {
        BANK_QUESTIONS.push(q);
        const sk = `${q.testId}:${q.skillId}`;
        const dm = `${q.testId}:${q.domainId}`;
        QUESTION_COUNT_BY_SKILL[sk] = (QUESTION_COUNT_BY_SKILL[sk] ?? 0) + 1;
        QUESTION_COUNT_BY_DOMAIN[dm] = (QUESTION_COUNT_BY_DOMAIN[dm] ?? 0) + 1;
      }
    }
  })().catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}
