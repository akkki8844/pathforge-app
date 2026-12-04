/**
 * The sandbox's stand-in for src/integrations/supabase/client.ts (swapped in
 * by vite.sandbox.config.mts). Same shape as the real client for what the
 * app uses: database queries go to the in-memory tables in ./db, the demo
 * student is always signed in, realtime hears the sandbox's own changes,
 * and edge functions and file storage answer that they are not available.
 * Nothing here touches the network.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { DEMO_USER_ID, listen, loadTables, query } from "./db";
import { DEMO_EMAIL, DEMO_NAME, seedTables } from "./seed";

loadTables(seedTables);

const NOT_HERE = "Not available in the sandbox: it runs on made-up data.";

const now = Math.floor(Date.now() / 1000);
const user = {
  id: DEMO_USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: DEMO_EMAIL,
  email_confirmed_at: new Date(Date.now() - 90 * 864e5).toISOString(),
  phone: "",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { full_name: DEMO_NAME },
  identities: [],
  created_at: new Date(Date.now() - 90 * 864e5).toISOString(),
  updated_at: new Date().toISOString(),
  is_anonymous: false,
};
const session = {
  access_token: "sandbox",
  refresh_token: "sandbox",
  token_type: "bearer",
  expires_in: 3600 * 24,
  expires_at: now + 3600 * 24,
  user,
};

/** Any method the stub does not know resolves to an empty, error-free answer. */
function lenient<T extends object>(target: T, fallback: () => unknown): T {
  return new Proxy(target, {
    get(t, prop, r) {
      if (prop in t) return Reflect.get(t, prop, r);
      if (prop === "then") return undefined;
      return fallback;
    },
  });
}

const empty = async () => ({ data: null, error: null });

const auth = lenient(
  {
    getSession: async () => ({ data: { session }, error: null }),
    getUser: async () => ({ data: { user }, error: null }),
    refreshSession: async () => ({ data: { session, user }, error: null }),
    setSession: async () => ({ data: { session, user }, error: null }),
    onAuthStateChange: (cb: (event: string, s: unknown) => void) => {
      window.setTimeout(() => cb("INITIAL_SESSION", session), 0);
      return { data: { subscription: { id: "sandbox", callback: cb, unsubscribe() {} } } };
    },
    signOut: async () => ({ error: null }),
    updateUser: async () => ({ data: { user }, error: null }),
    signInWithPassword: async () => ({ data: { user: null, session: null }, error: { message: NOT_HERE } }),
    signInWithOAuth: async () => ({ data: { provider: null, url: null }, error: { message: NOT_HERE } }),
    signUp: async () => ({ data: { user: null, session: null }, error: { message: NOT_HERE } }),
    resetPasswordForEmail: async () => ({ data: null, error: { message: NOT_HERE } }),
    resend: async () => ({ data: null, error: { message: NOT_HERE } }),
    startAutoRefresh: async () => {},
    stopAutoRefresh: async () => {},
    mfa: lenient({ listFactors: async () => ({ data: { all: [], totp: [], phone: [] }, error: null }) }, empty),
  },
  empty,
);

function channel(name: string) {
  const offs: (() => void)[] = [];
  const ch = lenient(
    {
      topic: `realtime:${name}`,
      on(type: string, filter: { event?: string; table?: string }, cb: (p: unknown) => void) {
        if (type === "postgres_changes" && typeof cb === "function") {
          offs.push(listen({ table: filter?.table ?? "*", event: filter?.event ?? "*", cb }));
        }
        return ch;
      },
      subscribe(cb?: (status: string) => void) {
        if (typeof cb === "function") window.setTimeout(() => cb("SUBSCRIBED"), 0);
        return ch;
      },
      unsubscribe: async () => {
        offs.splice(0).forEach((off) => off());
        return "ok";
      },
      send: async () => "ok",
      track: async () => "ok",
      untrack: async () => "ok",
      presenceState: () => ({}),
    },
    () => ch,
  );
  return ch;
}

function bucket(name: string) {
  return lenient(
    {
      upload: async () => ({ data: null, error: { message: NOT_HERE } }),
      update: async () => ({ data: null, error: { message: NOT_HERE } }),
      download: async () => ({ data: null, error: { message: NOT_HERE } }),
      remove: async () => ({ data: [], error: null }),
      list: async () => ({ data: [], error: null }),
      move: async () => ({ data: null, error: { message: NOT_HERE } }),
      copy: async () => ({ data: null, error: { message: NOT_HERE } }),
      createSignedUrl: async () => ({ data: null, error: { message: NOT_HERE } }),
      createSignedUrls: async () => ({ data: [], error: null }),
      createSignedUploadUrl: async () => ({ data: null, error: { message: NOT_HERE } }),
      getPublicUrl: (path: string) => ({ data: { publicUrl: `/sandbox-storage/${name}/${path}` } }),
    },
    empty,
  );
}

/** Answers for the few database functions whose callers need a value. */
const RPC: Record<string, (args: Record<string, unknown>) => unknown> = {
  is_admin: () => false,
  has_role: () => false,
  is_teacher: () => false,
  ban_notice: () => null,
};

function rpc(name: string, args: Record<string, unknown> = {}) {
  const hit = RPC[name];
  const data = hit ? hit(args) : null;
  const result = { data, error: null, count: null, status: 200 };
  const p = Promise.resolve(result);
  // rpc() returns a builder in supabase-js; callers sometimes chain onto it.
  const chain: Record<string, unknown> = {
    then: p.then.bind(p),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  };
  return lenient(chain, () => () => chain);
}

const client = lenient(
  {
    auth,
    from: (table: string) => query(table),
    rpc,
    schema: () => client,
    channel,
    removeChannel: async () => "ok",
    removeAllChannels: async () => [],
    getChannels: () => [],
    functions: lenient(
      {
        invoke: async () => ({ data: null, error: { name: "FunctionsHttpError", message: NOT_HERE } }),
        setAuth: () => {},
      },
      empty,
    ),
    storage: lenient({ from: bucket, listBuckets: async () => ({ data: [], error: null }) }, empty),
    realtime: lenient({ setAuth: () => {} }, () => () => {}),
  },
  () => () => client,
);

export const supabase = client as unknown as SupabaseClient<Database>;
export default supabase;
