import { describe, it, expect } from 'bun:test';
import { selectStudents, canResetOnboarding, shouldGrantPro, shouldSkipInvite, canClaimInvite, PRO_GRANT, signStudentEmail, constantTimeEqual } from '../../../supabase/functions/_shared/student-invite-rules';
import { parseStudentCsv } from './parse';
describe('Student invite rules', () => {
  it('accepts the owner single-line test without a CSV header and targets only that address', () => {
    const parsed = parseStudentCsv('Test Student, Grade XII, anotherlovablesub2@gmail.com');
    expect(parsed.errors).toEqual([]);
    expect(parsed.students).toEqual([{ name: 'Test Student', grade: 'Grade XII', email: 'anotherlovablesub2@gmail.com' }]);
    expect(selectStudents(parsed.students, 'anotherlovablesub2@gmail.com')).toEqual(parsed.students);
  });
  it('caps bulk calls at 50', () => { expect(selectStudents(Array.from({ length: 50 }, (_, i) => ({ email: `s${i}@example.test` })))).toHaveLength(50); expect(() => selectStudents(Array.from({ length: 51 }, (_, i) => ({ email: `s${i}@example.test` })))).toThrow(); });
  it('test processes only one matching address', () => { expect(selectStudents([{ email: 'a@example.test', name: 'A' }, { email: 'b@example.test', name: 'B' }], ' B@example.test ')).toEqual([{ email: 'b@example.test', name: 'B' }]); });
  it('test works without matching entry', () => { expect(selectStudents([{ email: 'a@example.test' }], 'test@example.test')).toEqual([{ email: 'test@example.test' }]); });
  it('reset is test-only', () => { expect(canResetOnboarding(true)).toBe(false); expect(canResetOnboarding(true, 'test@example.test')).toBe(true); expect(canResetOnboarding(false, 'test@example.test')).toBe(false); });
  it('preserves max', () => { expect(shouldGrantPro('max')).toBe(false); expect(shouldGrantPro('free')).toBe(true); });
  it('preserves enterprise', () => { expect(shouldGrantPro('enterprise')).toBe(false); expect(shouldGrantPro('pro')).toBe(true); });
  it('grants Pro for 365 days and 100 credits', () => { expect(PRO_GRANT).toEqual({ _plan: 'pro', _duration_days: 365, _bonus_credits: 100 }); });
  it('skips sent invitations', () => { expect(shouldSkipInvite('sent')).toBe(true); expect(shouldSkipInvite('failed')).toBe(false); });
  it('claim is one-time and sent-only', () => { expect(canClaimInvite('sent', null)).toBe(true); expect(canClaimInvite('sent', '2026-10-22')).toBe(false); expect(canClaimInvite('failed', null)).toBe(false); });
  it('deduplicates case-insensitive CSV emails', () => { const parsed = parseStudentCsv('Name,Grade,Email\n"Patel, Alex",11,A@example.test\nAlex,11,a@example.test'); expect(parsed.students).toEqual([{ name: 'Patel, Alex', grade: '11', email: 'a@example.test' }]); expect(parsed.duplicates).toBe(1); });
  it('rejects malformed CSV addresses', () => { expect(parseStudentCsv('Name,Grade,Email\nA,11,not-an-email').errors).toHaveLength(1); });
  it('normalizes HMAC input and rejects tampering', async () => { const testKey = 'unit-test-only-not-a-project-credential'; const a = await signStudentEmail(' A@example.test ', testKey); const b = await signStudentEmail('a@example.test', testKey); const c = await signStudentEmail('b@example.test', testKey); expect(constantTimeEqual(a, b)).toBe(true); expect(constantTimeEqual(a, c)).toBe(false); expect(constantTimeEqual(a, a.slice(1))).toBe(false); });
});
