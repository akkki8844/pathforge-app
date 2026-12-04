import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'npm:@supabase/supabase-js@2';
import { createPortalSession, isPaddleEnv, type PaddleEnv } from '../_shared/paddle.ts';

const responseHeaders = {
  headers: {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
    "Content-Type": "application/json",
  },
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, responseHeaders);

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, ...responseHeaders });

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, ...responseHeaders });

    const { environment } = await req.json().catch(() => ({ environment: undefined }));
    const candidate = environment ?? 'sandbox';
    if (!isPaddleEnv(candidate)) {
      return new Response(JSON.stringify({ error: 'Invalid environment' }), { status: 400, ...responseHeaders });
    }
    const env: PaddleEnv = candidate;

    const { data: sub } = await supabase
      .from('subscriptions')
      .select('paddle_customer_id, paddle_subscription_id')
      .eq('user_id', user.id)
      .eq('environment', env)
      .maybeSingle();

    if (!sub?.paddle_customer_id) {
      return new Response(JSON.stringify({ error: 'No subscription' }), { status: 404, ...responseHeaders });
    }

    const portalUrl = await createPortalSession(env, sub.paddle_customer_id, [sub.paddle_subscription_id]);
    if (!portalUrl) {
      return new Response(JSON.stringify({ error: 'Paddle did not return a portal URL' }), { status: 502, ...responseHeaders });
    }

    return new Response(JSON.stringify({ url: portalUrl }), responseHeaders);
  } catch (e) {
    console.error('portal error:', e);
    return new Response(JSON.stringify({ error: "Internal server error" }), { status: 500, ...responseHeaders });
  }
});
