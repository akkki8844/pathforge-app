import { describe, it, expect } from 'bun:test';
import { handleClaim } from '../../../supabase/functions/student-claim/handler.ts';
import { signStudentEmail } from '../../../supabase/functions/_shared/student-invite-rules.ts';
import { validStudentPassword, PATHFORGE_PASSWORD_RULES } from '../../../supabase/functions/_shared/student-password-rules.ts';
const email = 'student@example.test';
const serviceKey = 'only-a-unit-test-key';
async function fixture() {
  const calls = [];
  const invite = { status: 'sent', claimed_at: null, user_id: 'unit-user' };
  let leased = false;
  const deps = {
    serviceKey,
    read: async () => { calls.push('read'); return { ...invite }; },
    rateLimit: async (key, window, max) => { calls.push(['limit', key, window, max]); return true; },
    reserve: async () => { calls.push('reserve'); if (leased || invite.claimed_at) return null; leased = true; return { ...invite }; },
    setPassword: async () => { calls.push('password'); return true; },
    complete: async () => { calls.push('complete'); invite.claimed_at = 'claimed'; return true; },
    release: async () => { calls.push('release'); leased = false; },
  };
  return { deps, invite, calls, input: { email, signature: await signStudentEmail(email, serviceKey) } };
}
describe('Direct student password claim', () => {
  it('scanner checks write nothing and can be repeated', async () => {
    const f = await fixture();
    expect((await handleClaim(f.input, 'unit-ip', f.deps)).body).toEqual({ valid: true });
    expect((await handleClaim(f.input, 'unit-ip', f.deps)).status).toBe(200);
    expect(f.calls).toEqual(['read', 'read']); expect(f.invite.claimed_at).toBeNull();
  });
  it('sets password before consuming and rejects subsequent use', async () => {
    const f = await fixture();
    expect((await handleClaim({ ...f.input, password: 'SixAb7' }, 'unit-ip', f.deps)).body).toEqual({ success: true });
    expect(f.calls.slice(2)).toEqual(['read', 'reserve', 'password', 'complete', 'release']);
    expect((await handleClaim(f.input, 'unit-ip', f.deps)).status).toBe(400);
  });
  it('failed auth password update leaves invitation retryable', async () => {
    const f = await fixture(); f.deps.setPassword = async () => false;
    expect((await handleClaim({ ...f.input, password: 'SixAb7' }, 'unit-ip', f.deps)).body.passwordError).toBe(true);
    expect(f.invite.claimed_at).toBeNull();
    f.deps.setPassword = async () => true;
    expect((await handleClaim({ ...f.input, password: 'SixAb7' }, 'unit-ip', f.deps)).status).toBe(200);
  });
  it('completion network failure allows retry while unclaimed', async () => {
    const f = await fixture(); f.deps.complete = async () => { throw new Error('network'); };
    await expect(handleClaim({ ...f.input, password: 'SixAb7' }, 'unit-ip', f.deps)).rejects.toThrow('network');
    expect(f.invite.claimed_at).toBeNull(); expect(f.calls.at(-1)).toBe('release');
    expect((await handleClaim(f.input, 'unit-ip', f.deps)).status).toBe(200);
  });
  it('serializes concurrent password submissions', async () => {
    const f = await fixture();
    const results = await Promise.all([handleClaim({ ...f.input, password: 'SixAb7' }, 'unit-ip', f.deps), handleClaim({ ...f.input, password: 'SixAb7' }, 'unit-ip', f.deps)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 400]);
    expect(f.calls.filter(c => c === 'password')).toHaveLength(1);
  });
  it('tampered, unknown and used links return identical errors', async () => {
    const f = await fixture();
    const tampered = await handleClaim({ ...f.input, signature: '0'.repeat(64) }, 'unit-ip', f.deps);
    f.deps.read = async () => null;
    const unknown = await handleClaim(f.input, 'unit-ip', f.deps);
    f.deps.read = async () => ({ ...f.invite, claimed_at: 'used' });
    expect(await handleClaim(f.input, 'unit-ip', f.deps)).toEqual(unknown); expect(tampered).toEqual(unknown);
  });
  it('limits by both email and IP before password changes', async () => {
    const f = await fixture();
    await handleClaim({ ...f.input, password: 'SixAb7' }, 'unit-ip', f.deps);
    expect(f.calls[0][1]).toStartWith('student-claim:email:'); expect(f.calls[0].slice(2)).toEqual([3600, 10]);
    expect(f.calls[1][1]).toStartWith('student-claim:ip:'); expect(f.calls[1].slice(2)).toEqual([3600, 50]);
    const g = await fixture(); g.deps.rateLimit = async () => false;
    expect((await handleClaim({ ...g.input, password: 'SixAb7' }, 'unit-ip', g.deps)).status).toBe(429);
    expect(g.calls).toEqual([]);
  });
  it('uses the existing six-character floor and advisory strength rules', () => {
    expect(validStudentPassword('12345')).toBe(false); expect(validStudentPassword('SixAb7')).toBe(true);
    expect(validStudentPassword('a'.repeat(129))).toBe(false);
    expect(PATHFORGE_PASSWORD_RULES.find(r => r.id === 'length').test('SixAb7')).toBe(false);
  });
});