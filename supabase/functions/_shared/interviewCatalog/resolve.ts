// Server-owned interviewer and school profiles. The model's system prompt is
// built only from these catalog entries, never from request-supplied persona
// or school text.
import { interviewerByKey, INTERVIEWERS } from "./personas.ts";
import { GENERIC_SCHOOL, schoolInterviewById } from "./schools.ts";
import type { PersonaInput, SchoolInput } from "../interview.ts";

export function serverPersona(key: string | null | undefined): PersonaInput | null {
  const p = interviewerByKey(String(key ?? "")) ?? null;
  if (!p) return null;
  return {
    name: p.name,
    credential: p.credential,
    temperament: p.temperament,
    brief: p.brief,
    setting: p.setting,
  } as PersonaInput;
}

export function isKnownInterviewer(key: string): boolean {
  return INTERVIEWERS.some((p) => p.key === key);
}

export function serverSchool(schoolId: string | null | undefined): SchoolInput {
  const s = schoolInterviewById(String(schoolId ?? "").toLowerCase()) ?? GENERIC_SCHOOL;
  return {
    name: s.name,
    shortName: s.shortName,
    format: s.format,
    weight: s.weight,
    conductedBy: s.conductedBy,
    emphasis: s.emphasis,
    typicalMinutes: s.typicalMinutes,
  } as SchoolInput;
}
