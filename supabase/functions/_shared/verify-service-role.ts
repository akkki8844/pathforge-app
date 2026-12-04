// Cryptographically verifies that a caller presented a genuine service-role
// credential. Never trust unsigned JWT claims: a payload-only check lets
// anyone forge `{"role":"service_role"}`.
//
// Accepts either:
//   1. an exact match against SUPABASE_SERVICE_ROLE_KEY (legacy secret / cron), or
//   2. a token whose signature validates against the project's signing keys and
//      whose verified `role` claim is `service_role`.
import { createClient } from 'npm:@supabase/supabase-js@2'

export function extractBearer(req: Request): string | null {
  const header = req.headers.get('Authorization') ?? ''
  if (!header.startsWith('Bearer ')) return null
  const token = header.slice('Bearer '.length).trim()
  return token.length > 0 ? token : null
}

// Length-independent, byte-wise comparison so the legacy-secret path does not
// leak the key one character at a time through response timing.
function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const x = enc.encode(a)
  const y = enc.encode(b)
  let diff = x.length ^ y.length
  const len = Math.max(x.length, y.length)
  for (let i = 0; i < len; i++) {
    diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  }
  return diff === 0
}

export async function isServiceRoleCaller(token: string | null): Promise<boolean> {
  if (!token) return false

  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (serviceKey && timingSafeEqual(token, serviceKey)) return true

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!supabaseUrl || !anonKey) return false

  try {
    const client = createClient(supabaseUrl, anonKey)
    // getClaims() validates the JWT signature (asymmetric keys) or via the
    // auth server, so the returned claims can be trusted.
    const { data, error } = await client.auth.getClaims(token)
    if (!error && data?.claims) {
      return (data.claims as { role?: string }).role === 'service_role'
    }
  } catch {
    // fall through to the capability probe below
  }

  // Fallback for legacy HS256 keys, which getClaims() cannot verify locally.
  // Instead of trusting unsigned claims, we prove the token's privileges:
  // PostgREST validates the signature, and `email_send_state` has no grants
  // for anon/authenticated, so a successful read is only possible with a
  // genuine service-role credential.
  try {
    const probe = createClient(supabaseUrl, token)
    const { error } = await probe
      .from('email_send_state')
      .select('id')
      .limit(1)
    return !error
  } catch {
    return false
  }
}


export async function requireServiceRole(req: Request): Promise<boolean> {
  return await isServiceRoleCaller(extractBearer(req))
}
