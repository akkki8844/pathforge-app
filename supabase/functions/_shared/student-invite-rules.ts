export const MAX_STUDENTS = 50;
export const PRO_GRANT = { _plan: 'pro', _duration_days: 365, _bonus_credits: 100 } as const;
export type Student = { email: string; name?: string; grade?: string };
export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export function selectStudents(students: Student[], testEmail?: string): Student[] {
  if (testEmail) {
    const email = normalizeEmail(testEmail);
    return [students.find(s => normalizeEmail(s.email) === email) ?? { email }].map(s => ({ ...s, email }));
  }
  if (students.length > MAX_STUDENTS) throw new Error('At most 50 students per call');
  return [...new Map(students.map(s => [normalizeEmail(s.email), { ...s, email: normalizeEmail(s.email) }])).values()];
}
export const canResetOnboarding = (reset: boolean, testEmail?: string) => reset && Boolean(testEmail);
export const shouldGrantPro = (plan: string | null | undefined) => !['max', 'enterprise'].includes(plan ?? '');
export const shouldSkipInvite = (status: string) => status === 'sent';
export const canClaimInvite = (status: string, claimedAt: string | null) => status === 'sent' && claimedAt === null;
export function constantTimeEqual(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) difference |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return difference === 0;
}
export async function signStudentEmail(email: string, serviceKey: string): Promise<string> {
  const enc = new TextEncoder();
  const root = await crypto.subtle.importKey('raw', enc.encode(serviceKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const derived = await crypto.subtle.sign('HMAC', root, enc.encode('pathforge:student-invite:v1'));
  const key = await crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(normalizeEmail(email)));
  return Array.from(new Uint8Array(signature), b => b.toString(16).padStart(2, '0')).join('');
}
