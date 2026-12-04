// Admin-only: list users with full details, and ban / unban sign-in.
// Caller must pass is_admin() under their own session; writes use service role.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = req.headers.get("Authorization");
    if (!auth) return json({ error: "Missing auth" }, 401);
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: me } = await userClient.auth.getUser();
    const { data: isAdmin, error: roleErr } = await userClient.rpc("is_admin");
    if (!me?.user || roleErr || !isAdmin) return json({ error: "Forbidden" }, 403);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const body = await req.json().catch(() => ({}));
    const action = body.action;

    if (action === "list") {
      const users: any[] = [];
      for (let page = 1; page <= 50; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        users.push(...data.users);
        if (data.users.length < 1000) break;
      }
      const ids = users.map((u) => u.id);
      const [profiles, roles, credits, onboarding] = await Promise.all([
        admin.from("profiles").select("*").in("user_id", ids),
        admin.from("user_roles").select("user_id, role").in("user_id", ids),
        admin.from("user_credits").select("*").in("user_id", ids),
        admin.from("onboarding_data").select("*").in("user_id", ids),
      ]);
      const by = (rows: any[] | null) => {
        const m = new Map<string, any>();
        (rows ?? []).forEach((r) => m.set(r.user_id, r));
        return m;
      };
      const pm = by(profiles.data), cm = by(credits.data), om = by(onboarding.data);
      const rm = new Map<string, string[]>();
      (roles.data ?? []).forEach((r: any) => rm.set(r.user_id, [...(rm.get(r.user_id) ?? []), r.role]));
      return json({
        users: users.map((u) => ({
          id: u.id,
          email: u.email,
          phone: u.phone,
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at,
          email_confirmed_at: u.email_confirmed_at,
          banned_until: u.banned_until ?? null,
          ban_reason: typeof u.app_metadata?.ban_reason === "string" ? u.app_metadata.ban_reason : null,
          providers: u.app_metadata?.providers ?? [],
          user_metadata: u.user_metadata ?? {},
          roles: rm.get(u.id) ?? [],
          profile: pm.get(u.id) ?? null,
          credits: cm.get(u.id) ?? null,
          onboarding: om.get(u.id) ?? null,
        })),
      });
    }

    if (action === "ban" || action === "unban") {
      const id = String(body.user_id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Invalid user" }, 400);
      if (id === me.user.id) return json({ error: "You cannot ban yourself." }, 400);
      if (action === "ban") {
        const { data: r } = await admin.from("user_roles").select("role").eq("user_id", id).eq("role", "admin");
        if (r && r.length) return json({ error: "Admins cannot be banned. Remove the admin role first." }, 400);
      }
      // The cause is kept in app metadata (service role only) and shown to the
      // banned person by public.ban_notice() when they try to sign in. Auth
      // merges app metadata key by key; null removes the key.
      const reason = action === "ban" ? String(body.reason ?? "").trim().slice(0, 200) : "";
      const { error } = await admin.auth.admin.updateUserById(id, {
        ban_duration: action === "ban" ? "876000h" : "none",
        app_metadata: { ban_reason: reason || null },
      } as any);
      if (error) throw error;
      if (action === "ban") {
        // End existing sessions so the ban applies immediately.
        await admin.rpc("admin_revoke_user_sessions", { _user_id: id }).then(() => {}, () => {});
      }
      return json({ success: true });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    console.error("admin-ban-user failed", (e as Error).message);
    return json({ error: "Something went wrong" }, 500);
  }
});
