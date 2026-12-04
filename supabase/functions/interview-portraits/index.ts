// The interviewers' faces.
//
// Generates the three portrait frames each persona needs — mouth closed, mouth
// mid-word, mouth wide — and caches them in the public `interviewer-portraits`
// bucket. Idempotent: a frame that already exists is never regenerated, so this
// is safe to fire on every lobby visit and costs nothing after the first.
//
// ── Why generate rather than ship files ──
// Stock photography of a plausible "alumni interviewer" is a licensing problem
// and a realism problem at once, and a real person's likeness is not ours to
// put on screen. Generating them means the set can grow with the persona list
// without anyone hunting for a headshot that matches "reserved, mid-forties,
// home office".
//
// ── Why one base image and two edits ──
// The single hardest requirement here is that the three frames must be the SAME
// PERSON. Three independent text-to-image calls produce three siblings, and a
// face that morphs while it talks is far worse than one that doesn't move at
// all. So frame one is generated from text, and frames two and three are
// *edits* of frame one with the same image passed back in — a localised change
// to the mouth, which the image models hold identity through.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { callAIGatewayWithFallback } from "../_shared/aiGateway.ts";
import { CORS_HEADERS, json, clean } from "../_shared/interview.ts";

const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
const BUCKET = "interviewer-portraits";

/**
 * On the one frame that gives trouble.
 *
 * An earlier version of this file budgeted two images per invocation, on the
 * theory that the third was being killed by the edge runtime's wall clock. That
 * was wrong, and the evidence said so: two personas produced all three frames in
 * a single call, while others failed the third again on a retry that had nothing
 * else to do. The wide-mouth edit simply fails on some faces — it comes back
 * with no image rather than a bad one. So the handling for it is a smaller edit
 * delta, a reworded retry, and a graceful fallback, none of which is a timer.
 */

// Image-capable models, best first. Preview ids get retired upstream without
// notice, so never depend on a single one — same list as generate-artifact-image.
const MODELS = ["google/gemini-3-pro-image-preview", "google/gemini-2.5-flash-image-preview"];

/**
 * The look, stated once and applied to every persona.
 *
 * Every clause here is load-bearing for "this is a video call" rather than
 * "this is a headshot": a webcam is slightly above eye level and slightly wide,
 * it is lit by whatever is in the room, it has visible depth of field, and the
 * subject is looking at the lens because they are looking at you. A studio
 * portrait breaks the illusion instantly no matter how good it is.
 */
const HOUSE_STYLE = [
  "Photorealistic webcam still from a video call, as if captured from a laptop camera.",
  "Head and shoulders, centred, subject looking directly into the lens.",
  "Slightly wide-angle lens, camera a little above eye level.",
  "Natural available light from a window to one side; soft shadows; no studio lighting.",
  "Shallow depth of field, background softly out of focus.",
  "Subtle sensor noise and mild compression, like a real video feed.",
  "Neutral professional clothing. No text, no watermark, no logo, no border.",
  "Vertical 4:5 framing.",
].join(" ");

interface PersonaSpec {
  key: string;
  /** Appearance only — never a real person's name or likeness. */
  look: string;
  setting: string;
}

/**
 * Appearance briefs.
 *
 * Deliberately a description of a type rather than of anyone: an age band, a
 * build, a way of dressing, a room. No real individual is referenced, and none
 * should be added — these are fictional interviewers and must stay that way.
 *
 * This list mirrors `src/lib/interview/personas.ts`. A Deno function cannot
 * import from `src/`, which is the same duplication `voice-advisor` carries for
 * its route list; drift can only ever mean a missing portrait, never a wrong one.
 */
const PERSONAS: PersonaSpec[] = [
  {
    key: "maya-oconnell",
    look: "A woman in her late thirties with shoulder-length wavy auburn hair, light freckled skin, warm open expression, small silver hoop earrings, wearing a soft olive knit sweater.",
    setting: "Sitting in a bright independent coffee shop; blurred shelves, plants and warm pendant lights behind her.",
  },
  {
    key: "daniel-reyes",
    look: "A man in his mid forties with short dark hair greying at the temples, medium-brown skin, neat stubble, thin tortoiseshell glasses, wearing a charcoal shirt with the collar open.",
    setting: "Sitting in a tidy home office; a bookshelf and a desk lamp softly out of focus behind him.",
  },
  {
    key: "priya-raghunathan",
    look: "A woman in her early thirties with long straight black hair tucked behind one ear, warm brown skin, bright engaged expression, small gold studs, wearing a deep teal blouse.",
    setting: "Sitting in a university admissions office; a window with campus greenery blurred behind her.",
  },
  {
    key: "james-whitlock",
    look: "A man in his late fifties with thinning grey hair, fair skin, a quiet reserved expression, wire-rimmed glasses, wearing a tweed jacket over a pale shirt.",
    setting: "Sitting in an old college library; tall wooden bookcases and a reading lamp out of focus behind him.",
  },
  {
    key: "alina-kovac",
    look: "A woman in her mid forties with dark blonde hair in a low practical bun, fair skin, an attentive precise expression, wearing a slate-blue blazer over a plain top.",
    setting: "Sitting in a modern university conference room; a glass wall and a whiteboard blurred behind her.",
  },
  {
    key: "theo-adeyemi",
    look: "A young man of about twenty-two with short natural black hair, dark brown skin, a relaxed friendly smile, wearing a heather-grey university crewneck sweatshirt.",
    setting: "Sitting in a busy campus café; blurred students, a counter and warm lighting behind him.",
  },
  {
    key: "helen-mbeki",
    look: "A woman in her early fifties with short natural grey-flecked hair, deep brown skin, a calm composed expression, simple beaded necklace, wearing a burgundy wrap top.",
    setting: "Sitting in a warm home office; a framed picture and a shelf of folders softly blurred behind her.",
  },
  {
    key: "marcus-hale",
    look: "A man in his early thirties with short brown hair, light skin, an animated enthusiastic expression mid-thought, wearing a navy quarter-zip over a t-shirt.",
    setting: "Sitting in a light industrial coffee shop; blurred windows, exposed brick and hanging lights behind him.",
  },
];

/** What each frame asks for, once the previous one exists. */
const FRAME_EDITS: Record<"talk-a" | "talk-b" | "talk-b-retry", string> = {
  "talk-a":
    "Edit this exact photo so the person is mid-sentence: lips parted a small amount, teeth barely visible, jaw slightly lowered. Change NOTHING else — identical face, identical hair, identical clothing, identical background, identical lighting, identical framing and crop. This must read as the same frame of the same video, one instant later.",
  "talk-b":
    "Edit this exact photo so the person is part-way through saying the word \"about\": the mouth is open a little wider than it is now and the jaw is a little lower. Change NOTHING else — identical face, identical hair, identical clothing, identical background, identical lighting, identical framing and crop. This must read as the same frame of the same video, one instant later.",
  "talk-b-retry":
    "Open this person's mouth slightly more than it already is, as if they are still talking. Keep everything else in the photograph exactly as it is.",
};

/* ───────────────────────────────────────────────────────── frame plumbing ── */

/**
 * Just the part of the client these helpers touch.
 *
 * `ReturnType<typeof createClient>` resolves to a differently-parameterised
 * `SupabaseClient` than the one the call sites are holding, and the two are not
 * assignable to each other. Naming the one capability actually used sidesteps
 * that without an `any`.
 */
type StorageOwner = { storage: ReturnType<typeof createClient>["storage"] };

/** Read a frame already in the bucket back as a data URL, to edit from. */
async function downloadAsDataUrl(service: StorageOwner, name: string): Promise<string | null> {
  const { data: file } = await service.storage.from(BUCKET).download(name);
  if (!file) return null;
  const buf = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  // Chunked rather than `String.fromCharCode(...buf)`: spreading a megabyte of
  // bytes into an argument list blows the call stack.
  for (let i = 0; i < buf.length; i += 8192) {
    binary += String.fromCharCode(...buf.subarray(i, i + 8192));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

/** One localised edit of an existing frame. Null when the model returns no image. */
async function generateFrame(instruction: string, source: string): Promise<string | null> {
  return await generate([
    { type: "text", text: instruction },
    { type: "image_url", image_url: { url: source } },
  ]);
}

/** Write a frame. Returns false rather than throwing, so a caller can fall back. */
async function store(service: StorageOwner, name: string, dataUrl: string): Promise<boolean> {
  try {
    const { bytes, mime } = dataUrlToBytes(dataUrl);
    const { error } = await service.storage
      .from(BUCKET)
      .upload(name, bytes, { contentType: mime, upsert: true });
    if (error) { console.error("portrait upload failed", name, error); return false; }
    return true;
  } catch (e) {
    console.error("portrait encode failed", name, e);
    return false;
  }
}

function basePrompt(p: PersonaSpec): string {
  return `${p.look} ${p.setting} Mouth closed, listening attentively, a faint natural smile. ${HOUSE_STYLE}`;
}

/** The gateway returns the image in one of several shapes depending on model. */
function extractDataUrl(aiJson: unknown): string | null {
  const msg = (aiJson as any)?.choices?.[0]?.message;
  if (Array.isArray(msg?.images) && msg.images[0]?.image_url?.url) return msg.images[0].image_url.url;
  if (Array.isArray(msg?.content)) {
    for (const part of msg.content) {
      if (part?.type === "image_url" && typeof part?.image_url?.url === "string" && part.image_url.url.startsWith("data:image/")) {
        return part.image_url.url;
      }
      if (typeof part?.image_url === "string" && part.image_url.startsWith("data:image/")) return part.image_url;
    }
  }
  if (typeof msg?.content === "string") {
    const m = msg.content.match(/data:image\/[a-zA-Z]+;base64,[A-Za-z0-9+/=]+/);
    if (m) return m[0];
  }
  return null;
}

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) throw new Error("Invalid data URL");
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime: m[1] };
}

async function generate(content: unknown[]): Promise<string | null> {
  const outcome = await callAIGatewayWithFallback(
    LOVABLE_API_KEY!,
    MODELS,
    { messages: [{ role: "user", content }], modalities: ["image", "text"] },
    (data) => extractDataUrl(data) !== null,
  );
  return outcome.ok ? extractDataUrl(outcome.data) : null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await anon.auth.getUser(authHeader.replace("Bearer ", ""));
    if (authErr || !user) return json({ error: "Unauthorized" }, 401);

    const service = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const body = await req.json().catch(() => ({}));
    const only = clean(body?.personaKey, 60);
    const targets = only ? PERSONAS.filter((p) => p.key === only) : PERSONAS;
    if (!targets.length) return json({ error: "Unknown persona" }, 400);

    const { data: existingFiles } = await service.storage.from(BUCKET).list("", { limit: 1000 });
    const have = new Set((existingFiles ?? []).map((f) => f.name));

    const generated: string[] = [];
    const skipped: string[] = [];
    const failed: string[] = [];

    for (const persona of targets) {
      const names = {
        rest: `${persona.key}-rest.png`,
        talkA: `${persona.key}-talk-a.png`,
        talkB: `${persona.key}-talk-b.png`,
      };

      if (have.has(names.rest) && have.has(names.talkA) && have.has(names.talkB)) {
        skipped.push(persona.key);
        continue;
      }

      // The base frame. Everything else in this persona is an edit of it, so if
      // this fails there is nothing to edit and the persona is skipped whole —
      // two frames of a person whose resting face is missing is worse than none.
      let baseDataUrl: string | null = null;
      if (have.has(names.rest)) {
        baseDataUrl = await downloadAsDataUrl(service, names.rest);
      } else {
        baseDataUrl = await generate([{ type: "text", text: basePrompt(persona) }]);
        if (!baseDataUrl || !(await store(service, names.rest, baseDataUrl))) {
          failed.push(persona.key);
          continue;
        }
        generated.push(names.rest);
      }

      if (!baseDataUrl) { failed.push(persona.key); continue; }

      // `talk-a` is edited from the resting frame. `talk-b` is then edited from
      // `talk-a` rather than from rest: going from slightly-parted to open is a
      // far smaller change than going from closed to open, and the smaller the
      // delta the more reliably the model leaves the rest of the face alone.
      let talkADataUrl: string | null = null;

      if (have.has(names.talkA)) {
        talkADataUrl = await downloadAsDataUrl(service, names.talkA);
      } else {
        talkADataUrl = await generateFrame(FRAME_EDITS["talk-a"], baseDataUrl);
        if (talkADataUrl && await store(service, names.talkA, talkADataUrl)) generated.push(names.talkA);
        else { failed.push(`${persona.key}:talk-a`); talkADataUrl = null; }
      }

      if (!have.has(names.talkB)) {
        const source = talkADataUrl ?? baseDataUrl;
        let wide = await generateFrame(FRAME_EDITS["talk-b"], source);
        // One retry in plainer language. The wide-mouth edit is the only one
        // that fails with any regularity, and it fails by returning no image at
        // all rather than a bad one — a differently-worded ask often lands.
        if (!wide) wide = await generateFrame(FRAME_EDITS["talk-b-retry"], source);

        if (wide && await store(service, names.talkB, wide)) {
          generated.push(names.talkB);
        } else if (talkADataUrl && await store(service, names.talkB, talkADataUrl)) {
          // Degrade to two distinct frames rather than leaving the set
          // incomplete. The room crossfades rest → talkA → talkB, so a talkB
          // identical to talkA still animates — the mouth simply never reaches
          // its widest position. An absent frame, by contrast, drops the whole
          // persona to a monogram tile.
          generated.push(`${names.talkB} (copied from talk-a)`);
        } else {
          failed.push(`${persona.key}:talk-b`);
        }
      }
    }

    // `done` means every requested persona now has all three frames on disk.
    return json({ generated, skipped, failed, done: failed.length === 0, bucket: BUCKET });
  } catch (e) {
    console.error("interview-portraits failed", e);
    return json({ error: "PORTRAITS_FAILED", message: "Couldn't generate the interviewer portraits." }, 500);
  }
});
