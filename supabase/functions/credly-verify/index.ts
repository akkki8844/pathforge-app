import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

/**
 * Links Credly badges to a student's file, verified.
 *
 * Credly implements Open Badges 2.0 hosted verification: every badge has a
 * public assertion at
 *
 *   https://api.credly.com/v1/obi/v2/badge_assertions/<badge uuid>
 *
 * which names the badge class (and through it the issuer), the issue date, the
 * recipient as a salted SHA-256 of their email, and `revoked` if the issuer
 * withdrew it. None of it needs an API key, but none of it sends CORS headers
 * either, which is why this runs here rather than in the browser.
 *
 * A badge is stored only once that assertion has been fetched from Credly
 * itself. The browser never supplies a badge name, issuer or date, so a
 * student cannot type an olympiad medal into existence; they can only point at
 * one Credly already holds. Two further checks say whether it is *theirs*:
 *
 *  - the assertion's hashed recipient against this account's email, and
 *  - the earner name on the public badge page against the profile's name.
 *
 * Both results are stored and shown. Neither blocks the import, because a
 * student who earned a badge under a school email is common and legitimate.
 *
 * Body, one of:
 *   { badgeUrl: "https://www.credly.com/badges/<uuid>" }   one badge
 *   { profileUrl: "https://www.credly.com/users/<name>" }  every public badge
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;

const OBI = "https://api.credly.com/v1/obi/v2";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const MAX_PROFILE_BADGES = 40;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function getJson(url: string): Promise<any | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "Pathforge credential verification" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Only ever fetch Credly's own hosts, whatever an assertion links to. */
function isCredlyUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && (u.hostname === "www.credly.com" || u.hostname === "api.credly.com");
  } catch {
    return false;
  }
}

function badgeIdFrom(input: string): string | null {
  const trimmed = input.trim();
  if (/^[0-9a-f-]{36}$/i.test(trimmed)) return trimmed.toLowerCase();
  try {
    const u = new URL(trimmed);
    if (!/(^|\.)credly\.com$/.test(u.hostname)) return null;
    const m = u.pathname.match(/\/badges\/([0-9a-f-]{36})/i);
    return m ? m[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

function profileSlugFrom(input: string): string | null {
  const trimmed = input.trim();
  try {
    const u = new URL(trimmed);
    if (!/(^|\.)credly\.com$/.test(u.hostname)) return null;
    const m = u.pathname.match(/\/users\/([A-Za-z0-9_.-]{2,80})/);
    return m ? m[1] : null;
  } catch {
    return /^[A-Za-z0-9_.-]{2,80}$/.test(trimmed) ? trimmed : null;
  }
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function normName(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

/** First and last name both present, in either order. Middle names ignored. */
function namesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normName(a).split(" ").filter(Boolean);
  const y = normName(b).split(" ").filter(Boolean);
  if (!x.length || !y.length) return false;
  const first = x[0];
  const last = x[x.length - 1];
  return y.includes(first) && (x.length === 1 || y.includes(last));
}

/** "X was issued by Y to Jane Doe." on the public badge page. */
async function earnerNameFromPage(badgeId: string): Promise<string | null> {
  try {
    const res = await fetch(`https://www.credly.com/badges/${badgeId}/public_url`, {
      headers: { "User-Agent": "Mozilla/5.0 (Pathforge credential verification)" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const m = html.match(/property="og:title" content="[^"]* to ([^"]+?)\.?"/);
    return m ? m[1].replace(/&#39;/g, "'").replace(/&amp;/g, "&").trim().slice(0, 120) : null;
  } catch {
    return null;
  }
}

const TEST_WORDS = /\b(sat|psat|act|preact|clt|ap\b|advanced placement|ielts|toefl|duolingo english|gre|gmat|ib diploma|a-level|cambridge english|pte)\b/i;
const COMPETITION_WORDS = /\b(olympiad|olympics|competition|contest|hackathon|challenge|championship|medal|finalist|semifinalist|winner|award|prize|usaco|amc|aime|isef|imo|ioi|ipho|icho|ibo)\b/i;
const COURSE_WORDS = /\b(course|completion|completed|fundamentals|introduction to|essentials|workshop|training)\b/i;

function categorise(name: string, issuer: string, tags: string[]): string {
  const hay = `${name} ${issuer} ${tags.join(" ")}`;
  if (COMPETITION_WORDS.test(hay)) return "competition";
  if (TEST_WORDS.test(hay)) return "test";
  if (COURSE_WORDS.test(hay)) return "course";
  return "certification";
}

function isoDate(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

type Verified = {
  external_id: string;
  badge_url: string;
  name: string;
  description: string | null;
  image_url: string | null;
  issuer_name: string | null;
  issuer_url: string | null;
  criteria_url: string | null;
  skills: string[];
  issued_on: string | null;
  expires_on: string | null;
  earner_name: string | null;
  recipient_email_match: boolean;
  recipient_name_match: boolean;
  revoked: boolean;
  category: string;
};

async function verifyBadge(
  badgeId: string,
  emails: string[],
  profileName: string | null,
  knownEarner: string | null,
): Promise<{ ok: true; badge: Verified } | { ok: false; reason: string }> {
  const assertion = await getJson(`${OBI}/badge_assertions/${badgeId}`);
  if (!assertion || assertion.type !== "Assertion") {
    return { ok: false, reason: "Credly has no public badge with that link. Check it is public and copied in full." };
  }

  // The badge class is embedded as a URL; follow it only on Credly's hosts.
  const badgeClass = isCredlyUrl(assertion.badge) ? await getJson(assertion.badge) : null;
  if (!badgeClass || typeof badgeClass.name !== "string") {
    return { ok: false, reason: "Credly returned the badge but not what it is for. Try again in a minute." };
  }
  let issuer = typeof badgeClass.issuer === "object" && badgeClass.issuer ? badgeClass.issuer : null;
  if (!issuer && isCredlyUrl(badgeClass.issuer)) issuer = await getJson(badgeClass.issuer);

  const recipient = assertion.recipient ?? {};
  let emailMatch = false;
  if (typeof recipient.identity === "string") {
    const identity = recipient.identity.toLowerCase();
    const salt = typeof recipient.salt === "string" ? recipient.salt : "";
    for (const e of emails) {
      const candidate = e.trim().toLowerCase();
      if (!candidate) continue;
      if (identity.startsWith("sha256$")) {
        if (identity === `sha256$${await sha256Hex(candidate + salt)}`) emailMatch = true;
      } else if (recipient.hashed === false && identity === candidate) {
        emailMatch = true;
      }
      if (emailMatch) break;
    }
  }

  const earner = knownEarner ?? (await earnerNameFromPage(badgeId));
  const tags = Array.isArray(badgeClass.tags) ? badgeClass.tags.filter((t: unknown) => typeof t === "string").slice(0, 12) : [];
  const imageUrl =
    typeof badgeClass.image === "string" ? badgeClass.image : typeof badgeClass.image?.id === "string" ? badgeClass.image.id : null;
  const issuerName = typeof issuer?.name === "string" ? issuer.name : null;

  return {
    ok: true,
    badge: {
      external_id: badgeId,
      badge_url: `https://www.credly.com/badges/${badgeId}/public_url`,
      name: String(badgeClass.name).slice(0, 300),
      description: typeof badgeClass.description === "string" ? badgeClass.description.slice(0, 2000) : null,
      image_url: imageUrl && /^https:\/\/images\.credly\.com\//.test(imageUrl) ? imageUrl : null,
      issuer_name: issuerName,
      issuer_url: typeof issuer?.url === "string" && /^https?:\/\//.test(issuer.url) ? issuer.url : null,
      criteria_url: typeof badgeClass.criteria?.id === "string" && /^https:\/\//.test(badgeClass.criteria.id) ? badgeClass.criteria.id : null,
      skills: tags,
      issued_on: isoDate(assertion.issuedOn),
      expires_on: isoDate(assertion.expires),
      earner_name: earner,
      recipient_email_match: emailMatch,
      recipient_name_match: namesMatch(profileName, earner),
      revoked: assertion.revoked === true,
      category: categorise(String(badgeClass.name), issuerName ?? "", tags),
    },
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in first." }, 401);
  const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) return json({ error: "Sign in first." }, 401);
  const user = userData.user;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Send a Credly badge or profile link." }, 400);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE);
  const { data: profile } = await admin.from("profiles").select("full_name").eq("user_id", user.id).maybeSingle();
  const profileName: string | null =
    (profile as { full_name?: string } | null)?.full_name ?? (user.user_metadata?.full_name as string | undefined) ?? null;
  const emails = [user.email ?? ""].filter(Boolean);

  // Work out which badges to verify.
  const targets: { id: string; earner: string | null }[] = [];
  if (typeof body?.badgeUrl === "string" && body.badgeUrl.trim()) {
    const id = badgeIdFrom(body.badgeUrl);
    if (!id) return json({ error: "That isn't a Credly badge link. It should look like credly.com/badges/..." }, 400);
    targets.push({ id, earner: null });
  } else if (typeof body?.profileUrl === "string" && body.profileUrl.trim()) {
    const slug = profileSlugFrom(body.profileUrl);
    if (!slug) return json({ error: "That isn't a Credly profile link. It should look like credly.com/users/..." }, 400);
    const list = await getJson(`https://www.credly.com/users/${encodeURIComponent(slug)}/badges.json`);
    const rows: any[] = Array.isArray(list?.data) ? list.data : [];
    if (!rows.length) {
      return json({ error: "No public badges on that profile. Check the profile is public on Credly." }, 404);
    }
    for (const r of rows.slice(0, MAX_PROFILE_BADGES)) {
      if (typeof r?.id === "string" && UUID.test(r.id) && r.public !== false) {
        targets.push({ id: r.id.toLowerCase(), earner: typeof r.issued_to === "string" ? r.issued_to : null });
      }
    }
  } else {
    return json({ error: "Send a Credly badge or profile link." }, 400);
  }

  const saved: Verified[] = [];
  const failed: { id: string; reason: string }[] = [];
  for (const t of targets) {
    const result = await verifyBadge(t.id, emails, profileName, t.earner);
    if (!result.ok) {
      failed.push({ id: t.id, reason: result.reason });
      continue;
    }
    saved.push(result.badge);
  }

  if (saved.length) {
    // Re-verifying refreshes what Credly vouches for (revoked, dates, name)
    // but keeps the category a student already chose: a badge seen before is
    // written without its guessed category.
    const { data: existing } = await admin
      .from("verified_credentials")
      .select("external_id")
      .eq("user_id", user.id)
      .eq("source", "credly")
      .in("external_id", saved.map((b) => b.external_id));
    const known = new Set((existing ?? []).map((r: { external_id: string }) => r.external_id));
    const now = new Date().toISOString();
    const rows = saved.map((b) => {
      const row: Record<string, unknown> = { ...b, user_id: user.id, source: "credly", verified_at: now };
      if (known.has(b.external_id)) delete row.category;
      return row;
    });
    const fresh = rows.filter((r) => !known.has(r.external_id as string));
    const again = rows.filter((r) => known.has(r.external_id as string));
    let error = null;
    if (fresh.length) {
      ({ error } = await admin.from("verified_credentials").insert(fresh));
    }
    if (!error && again.length) {
      ({ error } = await admin
        .from("verified_credentials")
        .upsert(again, { onConflict: "user_id,source,external_id" }));
    }
    if (error) {
      console.error("verified_credentials upsert failed", error);
      return json({ error: "Verified on Credly, but saving failed. Try again." }, 500);
    }
  }

  if (!saved.length && failed.length) return json({ error: failed[0].reason, failed }, 422);
  return json({ saved: saved.length, failed, badges: saved });
});
