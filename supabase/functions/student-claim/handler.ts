import { canClaimInvite, constantTimeEqual, normalizeEmail, signStudentEmail } from '../_shared/student-invite-rules.ts';
import { validStudentPassword } from '../_shared/student-password-rules.ts';

export const UNAVAILABLE = 'This invitation link is unavailable. Please ask your school or the Pathforge team for help.';
export type Invite = { status: string; claimed_at: string | null; user_id: string | null };
export interface ClaimDependencies {
  serviceKey: string;
  read: (email: string) => Promise<Invite | null>;
  rateLimit: (key: string, window: number, maximum: number) => Promise<boolean>;
  reserve: (email: string, lease: string) => Promise<Invite | null>;
  setPassword: (userId: string, password: string) => Promise<boolean>;
  complete: (email: string, lease: string) => Promise<boolean>;
  release: (email: string, lease: string) => Promise<void>;
}
export async function handleClaim(body: unknown, ip: string, deps: ClaimDependencies) {
  const denied = () => ({ status: 400, body: { error: UNAVAILABLE } });
  if (!body || typeof body !== 'object') return denied();
  const input = body as Record<string, unknown>;
  if (typeof input.email !== 'string' || input.email.length > 254 || typeof input.signature !== 'string' || !/^[a-f0-9]{64}$/.test(input.signature)) return denied();
  const email = normalizeEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return denied();
  const submitting = Object.prototype.hasOwnProperty.call(input, 'password');
  if (submitting) {
    // Hash identifiers so the limiter doesn't persist email addresses or IPs.
    const emailKey = await signStudentEmail(`claim-email:${email}`, deps.serviceKey);
    const ipKey = await signStudentEmail(`claim-ip:${ip}`, deps.serviceKey);
    const allowedEmail = await deps.rateLimit(`student-claim:email:${emailKey}`, 3600, 10);
    const allowedIp = await deps.rateLimit(`student-claim:ip:${ipKey}`, 3600, 50);
    if (!allowedEmail || !allowedIp) return { status: 429, body: { error: 'Too many attempts. Please try again later.' } };
  }
  const expected = await signStudentEmail(email, deps.serviceKey);
  if (!constantTimeEqual(expected, input.signature)) return denied();
  const invite = await deps.read(email);
  if (!invite?.user_id || !canClaimInvite(invite.status, invite.claimed_at)) return denied();
  // Scanner checks perform no writes, not even rate-limit counter updates.
  if (!submitting) return { status: 200, body: { valid: true } };
  if (typeof input.password !== 'string' || !validStudentPassword(input.password)) return { status: 400, body: { error: 'Choose a password between 6 and 128 characters.', passwordError: true } };
  const lease = crypto.randomUUID();
  const reserved = await deps.reserve(email, lease);
  if (!reserved?.user_id) return denied();
  try {
    if (!await deps.setPassword(reserved.user_id, input.password)) return { status: 400, body: { error: 'This password could not be accepted. Choose a stronger password and try again.', passwordError: true } };
    if (!await deps.complete(email, lease)) throw new Error('Claim completion unavailable');
    return { status: 200, body: { success: true } };
  } finally {
    await deps.release(email, lease);
  }
}