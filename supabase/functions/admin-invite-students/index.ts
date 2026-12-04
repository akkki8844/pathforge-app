import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { z } from 'npm:zod@3.23.8'
import * as React from 'npm:react@18.3.1'
import { renderAsync } from 'npm:@react-email/components@0.0.22'
import { StudentInvite, template } from '../_shared/transactional-email-templates/student-invite.tsx'
import { selectStudents, canResetOnboarding, shouldGrantPro, signStudentEmail, PRO_GRANT } from '../_shared/student-invite-rules.ts'
import { STUDENT_CLAIM_READY } from '../_shared/student-invite-availability.ts'
const StudentSchema = z.object({ email: z.string().trim().email().max(254), name: z.string().trim().max(200).optional(), grade: z.union([z.string().max(40), z.number()]).transform(String).optional() });
const BodySchema = z.object({ students: z.array(StudentSchema).max(1000).default([]), testEmail: z.string().trim().email().max(254).optional(), resetOnboarding: z.boolean().default(false) });
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  try {
    const url = Deno.env.get('SUPABASE_URL'); const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'); const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || !serviceKey || !anonKey) return json(503, { error: 'Account service unavailable' });
    const authorization = req.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return json(401, { error: 'Unauthorized' });
    const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: auth, error: authError } = await caller.auth.getUser();
    if (authError || !auth.user) return json(401, { error: 'Unauthorized' });
    const { data: isAdmin, error: roleError } = await caller.rpc('is_admin');
    if (roleError || isAdmin !== true) return json(403, { error: 'Forbidden' });
    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json(400, { error: 'Invalid student list or test address' });
    const { students, testEmail, resetOnboarding } = parsed.data;
    if (resetOnboarding && !testEmail) return json(400, { error: 'Onboarding can only be reset for a test address' });
    if (!testEmail && students.length > 50) return json(400, { error: 'At most 50 students per call' });
    const recipients = selectStudents(students, testEmail);
    if (!recipients.length) return json(400, { error: 'No students supplied' });
    if (!STUDENT_CLAIM_READY) return json(503, { error: 'Student invitations are not ready: the password-link exchange is blocked. No accounts or emails were created.' });
    const apiKey = Deno.env.get('RESEND_API_KEY'); const from = Deno.env.get('RESEND_FROM');
    if (!apiKey || !from) return json(503, { error: 'Set RESEND_API_KEY and RESEND_FROM before sending invitations' });
    const admin = createClient(url, serviceKey);
    const results: { email: string; status: string; error?: string }[] = [];
    for (const student of recipients) {
      const processingId = crypto.randomUUID();
      let reserved = false;
      try {
        const { data: reservations, error: reserveError } = await admin.rpc('reserve_student_invite', { _email: student.email, _name: student.name || null, _grade: student.grade || null, _processing_id: processingId });
        if (reserveError) throw new Error('Could not reserve invitation');
        const invite = reservations?.[0];
        if (!invite) { results.push({ email: student.email, status: 'skipped', error: 'Already sent or currently processing' }); continue; }
        reserved = true;
        const { data: existingId, error: lookupError } = await admin.rpc('student_invite_user_id', { _email: student.email });
        if (lookupError) throw new Error('Could not check account');
        let userId = existingId;
        if (!userId) {
          const password = `${crypto.randomUUID()}-${crypto.randomUUID()}-Aa9!`;
          const { data: created, error: createError } = await admin.auth.admin.createUser({ email: student.email, password, email_confirm: true, user_metadata: { full_name: student.name || '' } });
          if (createError || !created.user) {
            const lookup = await admin.rpc('student_invite_user_id', { _email: student.email });
            if (lookup.error || !lookup.data) throw new Error('Could not create student account');
            userId = lookup.data;
          } else userId = created.user.id;
        }
        const { error: userSaveError } = await admin.from('student_invites').update({ user_id: userId }).eq('email', student.email).eq('processing_id', processingId);
        if (userSaveError) throw new Error('Could not record student account');
        const roles = await admin.from('user_roles').select('role').eq('user_id', userId);
        if (roles.error) throw new Error('Could not verify account role');
        if (roles.data.some(r => ['admin', 'teacher', 'moderator'].includes(r.role))) throw new Error('This is a staff account; use a student test address');
        if (!invite.grant_applied) {
          const credits = await admin.from('user_credits').select('plan,free_plan_grant').eq('user_id', userId).maybeSingle();
          if (credits.error) throw new Error('Could not check current plan');
          if (shouldGrantPro(credits.data?.plan) && shouldGrantPro(credits.data?.free_plan_grant)) {
            const grant = await caller.rpc('admin_set_user_plan', { _target_user_id: userId, ...PRO_GRANT });
            if (grant.error) throw new Error('Could not grant Pro access');
          }
          const saved = await admin.from('student_invites').update({ grant_applied: true }).eq('email', student.email).eq('processing_id', processingId);
          if (saved.error) throw new Error('Could not record Pro grant');
        }
        if (student.name) {
          const profile = await admin.from('profiles').select('full_name').eq('user_id', userId).maybeSingle();
          if (profile.error) throw new Error('Could not read profile');
          if (!profile.data?.full_name?.trim()) {
            const update = await admin.from('profiles').update({ full_name: student.name }).eq('user_id', userId);
            if (update.error) throw new Error('Could not save student name');
          }
        }
        if (canResetOnboarding(resetOnboarding, testEmail)) {
          const reset = await admin.from('onboarding_data').delete().eq('user_id', userId);
          if (reset.error) throw new Error('Could not reset test onboarding');
        }
        const signature = await signStudentEmail(student.email, serviceKey);
        const welcomeUrl = `https://pathforge.co.in/welcome?${new URLSearchParams({ e: student.email, s: signature })}`;
        const element = React.createElement(StudentInvite, { name: invite.name || student.name, welcomeUrl });
        const html = await renderAsync(element); const text = await renderAsync(element, { plainText: true });
        let sent = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `student-invite-${invite.send_key}` }, body: JSON.stringify({ from, to: [student.email], subject: template.subject, html, text }) });
          if (response.ok) { sent = true; break; }
          if (response.status === 429) {
            const seconds = Number(response.headers.get('retry-after'));
            const wait = Number.isFinite(seconds) && seconds > 0 ? seconds : 60;
            if (wait > 60) throw new Error('Resend requires a longer cooldown; retry this batch later');
            await delay(wait * 1000);
            if (attempt < 2) continue;
          }
          const failure = await response.json().catch(() => ({}));
          const code = typeof failure.name === 'string' ? failure.name.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) : 'provider_error';
          throw new Error(`Resend ${response.status}: ${code}. Check sender verification, credentials, or quota.`);
        }
        if (!sent) throw new Error('Resend rate limit; retry later');
        const final = await admin.from('student_invites').update({ status: 'sent', error: null, sent_at: new Date().toISOString(), processing_id: null, processing_until: null }).eq('email', student.email).eq('processing_id', processingId);
        if (final.error) throw new Error('Email accepted; could not save result. Check history before retrying');
        results.push({ email: student.email, status: 'sent' });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invitation failed';
        if (reserved) await admin.from('student_invites').update({ status: 'failed', error: message, processing_id: null, processing_until: null }).eq('email', student.email).eq('processing_id', processingId);
        results.push({ email: student.email, status: 'failed', error: message });
      }
      await delay(100);
    }
    return json(200, { results, test: Boolean(testEmail), sent: results.filter(r => r.status === 'sent').length, failed: results.filter(r => r.status === 'failed').length, skipped: results.filter(r => r.status === 'skipped').length });
  } catch { return json(500, { error: 'Student invitations could not be processed' }); }
});
