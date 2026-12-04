import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { gatewayFetch, isPaddleEnv, type PaddleEnv } from '../_shared/paddle.ts';

const responseHeaders = {
  headers: {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
    "Content-Type": "application/json",
  },
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, responseHeaders);
  }

  try {
    // Require authenticated caller to prevent anonymous abuse of the Paddle gateway
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, ...responseHeaders });
    }
    const authClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authErr } = await authClient.auth.getUser(token);
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, ...responseHeaders });
    }

    const { priceId, environment } = await req.json();
    if (!priceId) {
      return new Response(JSON.stringify({ error: "priceId required" }), { status: 400, ...responseHeaders });
    }

    const candidate = environment ?? 'sandbox';
    if (!isPaddleEnv(candidate)) {
      return new Response(JSON.stringify({ error: "Invalid environment" }), { status: 400, ...responseHeaders });
    }
    const env: PaddleEnv = candidate;

    const response = await gatewayFetch(env, `/prices?external_id=${encodeURIComponent(priceId)}`);
    if (!response.ok) {
      console.error('paddle gateway /prices failed', response.status, await response.text());
      return new Response(JSON.stringify({ error: "Price lookup failed" }), { status: 502, ...responseHeaders });
    }
    const data = await response.json();

    if (!data.data?.length) {
      return new Response(JSON.stringify({ error: "Price not found" }), { status: 404, ...responseHeaders });
    }

    return new Response(JSON.stringify({ paddleId: data.data[0].id }), responseHeaders);
  } catch (e) {
    console.error('get-paddle-price error:', e);
    return new Response(JSON.stringify({ error: "Internal server error" }), { status: 500, ...responseHeaders });
  }
});
