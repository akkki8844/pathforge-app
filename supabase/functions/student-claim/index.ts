import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { handleClaim } from './handler.ts'
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  const url = Deno.env.get('SUPABASE_URL'); const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json(503, { error: 'Invitation setup is temporarily unavailable. Please try again.' });
  try {
    if (Number(req.headers.get('content-length') || 0) > 4096) return json(400, { error: 'Invalid request' });
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await handleClaim(await req.json().catch(() => null), req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown', {
      serviceKey,
      read: async email => {
        const { data, error } = await admin.from('student_invites').select('status,claimed_at,user_id').eq('email', email).maybeSingle();
        if (error) throw new Error('Invitation lookup unavailable');
        return data;
      },
      rateLimit: async (key, window, maximum) => {
        const { data, error } = await admin.rpc('check_rate_limit', { _key: key, _window_seconds: window, _max_requests: maximum });
        if (error) throw new Error('Limiter unavailable');
        return data === true;
      },
      reserve: async (email, lease) => {
        const { data, error } = await admin.rpc('reserve_student_password_claim', { _email: email, _processing_id: lease });
        if (error) throw new Error('Reservation unavailable');
        return data?.[0] ?? null;
      },
      setPassword: async (userId, password) => {
        // Defense in depth: invitations must never change a staff password.
        const { data: roles, error: roleError } = await admin.from('user_roles').select('role').eq('user_id', userId);
        if (roleError || roles?.some(r => ['admin', 'teacher', 'moderator'].includes(r.role))) throw new Error('Invitation unavailable');
        const { error } = await admin.auth.admin.updateUserById(userId, { password, email_confirm: true });
        return !error;
      },
      complete: async (email, lease) => {
        const { data, error } = await admin.from('student_invites').update({ claimed_at: new Date().toISOString(), processing_id: null, processing_until: null }).eq('email', email).eq('processing_id', lease).is('claimed_at', null).select('id');
        return !error && data?.length === 1;
      },
      release: async (email, lease) => {
        const { error } = await admin.from('student_invites').update({ processing_id: null, processing_until: null }).eq('email', email).eq('processing_id', lease).is('claimed_at', null);
        if (error) throw new Error('Reservation release unavailable');
      },
    });
    return json(result.status, result.body);
  } catch {
    // Never log the request, password, signature, or auth error details.
    return json(503, { error: 'Invitation setup is temporarily unavailable. Please try again.' });
  }
});
