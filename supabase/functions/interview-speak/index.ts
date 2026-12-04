// The interviewer's voice.
//
// A thin authenticated proxy in front of ElevenLabs. It exists for one reason
// that is not negotiable: the API key is a billed credential, and any design
// that puts it in the browser — env var, signed config, "just for now" — has
// published it. So the browser sends text and gets audio back, and never sees
// the key.
//
// The response is streamed straight through rather than buffered. ElevenLabs
// starts emitting MP3 frames long before the sentence is finished, and the
// room begins playback on the first chunk, so the interviewer starts speaking
// in a few hundred milliseconds instead of after the whole utterance has been
// synthesised. Buffering here would add the full synthesis time to every single
// turn, which is precisely the delay that makes a voice feel like a machine.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CORS_HEADERS, json, clean } from "../_shared/interview.ts";
import { INTERVIEWERS } from "../_shared/interviewCatalog/personas.ts";

const APPROVED_VOICES = new Set(INTERVIEWERS.map((persona) => persona.voiceId));

const ELEVENLABS_API_KEY = Deno.env.get("ELEVENLABS_API_KEY");

/**
 * Flash first, Turbo second.
 *
 * `eleven_flash_v2_5` is the lowest-latency model ElevenLabs offers and the
 * difference is audible as presence, not as quality — in a conversation, a
 * voice that starts fast sounds more human than a marginally richer one that
 * starts late. Turbo is the fallback for the case where Flash is unavailable
 * for a voice or an account.
 */
const MODEL_CHAIN = ["eleven_flash_v2_5", "eleven_turbo_v2_5"];

/**
 * Voice settings tuned for conversation rather than narration.
 *
 * Lower stability than the default deliberately: a perfectly stable read is
 * what an audiobook wants and what a person talking to you does not. Some
 * wobble between sentences is what makes it sound like someone thinking.
 */
const VOICE_SETTINGS = {
  stability: 0.42,
  similarity_boost: 0.75,
  style: 0.32,
  use_speaker_boost: true,
};

/** Bound both the bill and the blast radius of a client loop. */
const MAX_CHARS = 1200;
const MAX_CALLS_PER_MINUTE = 60;
const recent = new Map<string, number[]>();
setInterval(() => {
  const cutoff = Date.now() - 60_000;
  for (const [id, times] of recent) {
    const live = times.filter((t) => t > cutoff);
    if (live.length) recent.set(id, live);
    else recent.delete(id);
  }
}, 60_000);

/** Only voices used by the server's preset interviewers may spend this key. */
function validVoiceId(id: string): boolean {
  return APPROVED_VOICES.has(id);
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error } = await db.auth.getUser(authHeader.replace("Bearer ", ""));
    if (error || !user) return json({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const text = String(body?.text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_CHARS);
    const voiceId = clean(body?.voiceId, 40);
    if (!text) return json({ error: "text is required" }, 400);
    if (!validVoiceId(voiceId)) return json({ error: "Invalid voiceId" }, 400);

    // A missing key is a deployment state, not an error, and the browser has a
    // real fallback for it (the platform speech synthesiser). Say so precisely
    // so the room can switch without a failed-request banner — and so whoever
    // deploys this can see immediately what is missing.
    if (!ELEVENLABS_API_KEY) {
      return json({
        error: "VOICE_NOT_CONFIGURED",
        message: "ELEVENLABS_API_KEY is not set on this project.",
      }, 503);
    }

    const now = Date.now();
    const calls = (recent.get(user.id) ?? []).filter((t) => now - t < 60_000);
    if (calls.length >= MAX_CALLS_PER_MINUTE) {
      return json({ error: "RATE_LIMITED", message: "Too many voice requests." }, 429);
    }
    calls.push(now);
    recent.set(user.id, calls);

    let lastStatus = 0;
    let lastErr = "";
    for (const modelId of MODEL_CHAIN) {
      let upstream: Response;
      try {
        upstream = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/stream?output_format=mp3_44100_128`,
          {
            method: "POST",
            headers: {
              "xi-api-key": ELEVENLABS_API_KEY,
              "Content-Type": "application/json",
              Accept: "audio/mpeg",
            },
            body: JSON.stringify({
              text,
              model_id: modelId,
              voice_settings: VOICE_SETTINGS,
              // Trims the leading silence ElevenLabs otherwise pads short
              // utterances with. Over a 25-turn interview that padding is the
              // difference between a conversation and a walkie-talkie.
              optimize_streaming_latency: 2,
            }),
            signal: req.signal,
          },
        );
      } catch (e) {
        lastErr = String(e);
        continue;
      }

      if (upstream.ok && upstream.body) {
        return new Response(upstream.body, {
          headers: {
            ...CORS_HEADERS,
            "Content-Type": "audio/mpeg",
            "Cache-Control": "no-store",
          },
        });
      }

      lastStatus = upstream.status;
      lastErr = await upstream.text().catch(() => "");
      console.error(`elevenlabs ${modelId} failed:`, lastStatus, lastErr.slice(0, 400));

      // 401 is a bad key and 429 is the account's own rate limit — both mean
      // every model in the chain answers identically, so stop burning them.
      if (lastStatus === 401 || lastStatus === 429) break;
    }

    if (lastStatus === 401) {
      return json({ error: "VOICE_NOT_CONFIGURED", message: "ElevenLabs rejected the API key." }, 503);
    }
    if (lastStatus === 429) {
      return json({ error: "RATE_LIMITED", message: "The voice service is rate limiting." }, 429);
    }
    return json({ error: "VOICE_UNAVAILABLE", message: "Couldn't reach the voice service." }, 502);
  } catch (e) {
    console.error("interview-speak failed", e);
    return json({ error: "VOICE_UNAVAILABLE", message: "Couldn't reach the voice service." }, 500);
  }
});
