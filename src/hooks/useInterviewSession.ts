/**
 * The conversation loop.
 *
 * Everything else in this feature is a part: a voice, a microphone, a camera,
 * an edge function. This is the thing that makes them a conversation, and the
 * standard it is held to is "would a person on the other end of the call have
 * done that?"
 *
 * The happy path is simple: speak, listen, wait for the silence to mean
 * something, think for a beat, speak again. Most of this file is the rest of
 * a real call, which is where software usually gives itself away:
 *
 *  - "Can I have a minute?" The interviewer agrees and actually waits, and
 *    picks up again the moment the candidate is back on camera.
 *  - Talking over the interviewer stops them, the way it stops a person.
 *  - A pause mid-answer that turns out not to be the end: if the candidate
 *    keeps going before the reply starts, the reply is dropped unsaid.
 *  - Leaving the call window, walking out of frame, someone else appearing,
 *    talking while muted: the interviewer notices, the way a person on a
 *    video call would, and may or may not say something.
 *
 * What the room notices travels to the model as short call notes on the next
 * turn, plus one low-resolution camera still, so the interviewer reacts to the
 * call it is actually on rather than to a transcript of it.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { interviewDb } from "@/integrations/supabase/interview";
import { functionErrorMessage } from "@/lib/functionError";
import {
  ENDPOINT_SILENCE_MS,
  NO_ANSWER_MS,
  RESPONSE_DELAY_MS,
} from "@/lib/interview/personas";
import type { InterviewerPersona, SchoolInterviewProfile, TurnIntent } from "@/lib/interview/types";
import { useInterviewSpeech } from "./useInterviewSpeech";
import { useInterviewVoice } from "./useInterviewVoice";
import type { Presence, PresenceStats } from "./usePresence";
import type { TabFocusStats } from "./useTabFocus";

export type InterviewPhase =
  | "idle"
  /** Creating the session and fetching the opening line. */
  | "connecting"
  /** The interviewer is talking. Recognition is closed; talking over them stops them. */
  | "speaking"
  /** The candidate's turn. The silence timer is running. */
  | "listening"
  /** Their answer is in; waiting on the next line. Still listening, in case they weren't done. */
  | "thinking"
  /** The interviewer agreed to a break ("give me a minute") and is waiting for them. */
  | "waiting"
  /** Sign-off delivered; the write-up is being requested. */
  | "ended";

/** What the interviewer agreed to wait for. */
export type HoldMode = "none" | "until_back" | "until_ready";

export interface LocalTurn {
  idx: number;
  speaker: "interviewer" | "student";
  text: string;
  intent?: TurnIntent;
  sourceRef?: string | null;
}

/** Everything the room can perceive about the candidate. */
export interface CallSensors {
  presence: Presence;
  faces: number;
  cameraOn: boolean;
  micOn: boolean;
  /** Whether talking over the interviewer is trusted to be the candidate and not echo. */
  bargeInOk: boolean;
  micLevelRef: React.MutableRefObject<number>;
  presenceStatsRef: React.MutableRefObject<PresenceStats>;
  tabAway: boolean;
  tabLastReturn: { ms: number; at: number } | null;
  tabStatsRef: React.MutableRefObject<TabFocusStats>;
  snapshot: () => string | null;
}

/** What the browser measured about the call, for the write-up. */
export interface CallConduct {
  tabSwitches: number;
  tabAwaySeconds: number;
  cameraWatched: boolean;
  offCameraSeconds: number;
  lookAwayPercent: number;
  extraPersonSeconds: number;
  pausesGranted: number;
}

interface BeginArgs {
  school: SchoolInterviewProfile;
  persona: InterviewerPersona;
  studentNote?: string;
}

type TurnKind =
  /** Their answer landed, or the no-answer clock ran out. */
  | "answer"
  /** The room noticed something worth reacting to before they said anything. */
  | "nudge"
  /** They came back from a break. */
  | "resume"
  /** A break has run long and the interviewer checks in. */
  | "checkin";

/**
 * How many empty turns in a row before the interviewer gives up.
 *
 * Three is a real pause the interviewer reacts to twice; the fourth is someone
 * who has walked away from the laptop. Without this the loop would quietly
 * bill a gateway call every few seconds forever.
 */
const MAX_CONSECUTIVE_SILENCES = 3;

/** A break runs this long before the interviewer first checks in, then this often after. */
const FIRST_CHECKIN_MS = 90_000;
const CHECKIN_EVERY_MS = 120_000;
const MAX_CHECKINS = 4;

/** Out of frame this long, mid-turn and silent, before the interviewer says something. */
const AWAY_NUDGE_MS = 7000;
/** Out of the call window this long, mid-turn and silent, before they say something. */
const TAB_NUDGE_MS = 12_000;

/**
 * Talking over the interviewer.
 *
 * The microphone level (echo-cancelled by the browser) has to stay above this
 * for {@link BARGE_HOLD_MS} before it counts, and not in the first moment of a
 * line, when a candidate's "mm-hm" or the tail of their own sentence is not an
 * interruption. Two false alarms in a session (a cut-off followed by silence)
 * switch it off for the rest of the call: an interviewer who keeps stopping
 * mid-word because of a fan is worse than one who can't be interrupted.
 */
const BARGE_LEVEL = 0.24;
const BARGE_HOLD_MS = 500;
const BARGE_GRACE_MS = 800;
const MAX_FALSE_BARGES = 2;

/** After an endpoint, speech this soon is the tail of the same answer, not a new one. */
const CONTINUE_GUARD_MS = 700;

const secs = (ms: number) => Math.max(1, Math.round(ms / 1000));

export function useInterviewSession(sensors: CallSensors) {
  const [phase, setPhase] = useState<InterviewPhase>("idle");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<LocalTurn[]>([]);
  const [currentLine, setCurrentLine] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [reportRequested, setReportRequested] = useState(false);

  const personaRef = useRef<InterviewerPersona | null>(null);
  const schoolRef = useRef<SchoolInterviewProfile | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const phaseRef = useRef<InterviewPhase>("idle");
  const silenceCountRef = useRef(0);
  const nextIdxRef = useRef(0);
  const closingRef = useRef(false);
  // Set synchronously so two callers in the same tick (effect + leave()) cannot both start a report.
  const reportInFlightRef = useRef(false);
  const sensorsRef = useRef(sensors);

  /** Call notes waiting to ride along with the next turn. Keyed so one thing is said once. */
  const notesRef = useRef<Map<string, string>>(new Map());
  /** A request whose reply may be dropped if the candidate turns out not to be done. */
  const inflightRef = useRef<Promise<unknown> | null>(null);
  const supersededRef = useRef(false);
  const endpointAtRef = useRef(0);
  /** Set when the candidate talked over the current line. */
  const interruptedRef = useRef(false);
  const falseBargesRef = useRef(0);
  const bargeArmedRef = useRef(false);
  const speakStartRef = useRef(0);
  /** The break in progress, if any. */
  const waitRef = useRef<{ mode: HoldMode; since: number; leftFrame: boolean; checkIns: number } | null>(null);
  const pausesRef = useRef(0);
  /** Tab time spent during agreed breaks, which the write-up should not count. */
  const excusedTabRef = useRef({ switches: 0, ms: 0 });
  /** Look-away counters at the moment the floor opened, to judge one answer at a time. */
  const answerStartRef = useRef<{ look: number; seen: number; at: number } | null>(null);

  phaseRef.current = phase;
  sensorsRef.current = sensors;

  const voice = useInterviewVoice();
  const temperament = personaRef.current?.temperament ?? "warm";

  const note = useCallback((key: string, text: string) => {
    notesRef.current.set(key, text);
  }, []);

  const takeNotes = useCallback((): string[] => {
    const all = [...notesRef.current.values()];
    notesRef.current.clear();
    return all;
  }, []);

  const appendTurn = useCallback((turn: Omit<LocalTurn, "idx">) => {
    setTurns((prev) => [...prev, { ...turn, idx: nextIdxRef.current++ }]);
  }, []);

  /* -- breaks ------------------------------------------------------------- */

  const enterWaiting = useCallback((mode: HoldMode) => {
    const away = sensorsRef.current.presence !== "present";
    const ongoing = waitRef.current;
    if (ongoing) {
      // A check-in that ended in "take your time" again: the same break goes
      // on, so the clock and the count carry over.
      ongoing.mode = mode;
      ongoing.leftFrame ||= away;
    } else {
      waitRef.current = { mode, since: Date.now(), leftFrame: away, checkIns: 0 };
      if (mode === "until_back") pausesRef.current += 1;
    }
    setPhase("waiting");
  }, []);

  /* -- delivering a line -------------------------------------------------- */

  /**
   * Say a line, then hand the floor back, or hold it open for a break.
   *
   * The phase brackets the whole utterance rather than the network call,
   * because "the interviewer is talking" is a state recognition must stay
   * closed for (a laptop speaker feeding the microphone would transcribe the
   * question as the answer), not a state that ends when the audio arrives.
   */
  const deliver = useCallback(
    async (text: string, closing: boolean, hold: HoldMode, intent?: TurnIntent) => {
      const persona = personaRef.current;
      if (!persona) return;

      interruptedRef.current = false;
      speakStartRef.current = performance.now();
      setPhase("speaking");
      setCurrentLine(text);
      appendTurn({ speaker: "interviewer", text, intent: closing ? "closing" : intent });

      // Raced against a ceiling, because every way this promise resolves runs
      // through an audio element event, and an element handed a zero-length
      // or malformed body fires neither `ended` nor `error` on every platform.
      // One such line would strand the interview in "speaking". The ceiling is
      // about four times how long the line takes to say.
      const ceilingMs = Math.min(90_000, Math.max(8_000, text.length * 260));
      await Promise.race([
        voice.speak(text, persona.voiceId),
        new Promise((resolve) => setTimeout(resolve, ceilingMs)),
      ]);

      if (closing) {
        closingRef.current = true;
        setPhase("ended");
        return;
      }
      if (interruptedRef.current) {
        note(
          "interrupted",
          `They started talking over you, so you stopped mid-sentence. You had been saying: "${text.slice(0, 160)}". Respond to what they said; do not restart your sentence.`,
        );
        setPhase("listening");
        return;
      }
      if (hold !== "none") {
        enterWaiting(hold);
        return;
      }
      waitRef.current = null;
      setPhase("listening");
    },
    [appendTurn, enterWaiting, note, voice],
  );

  /* -- a turn going to the interviewer ------------------------------------ */

  const sendTurn = useCallback(
    async (studentText: string, kind: TurnKind = "answer", extra: string[] = []) => {
      const persona = personaRef.current;
      const school = schoolRef.current;
      const id = sessionIdRef.current;
      if (!persona || !school || !id || closingRef.current) return;

      // A reply that is being dropped must finish dropping first, or this
      // turn would be written after a line nobody heard.
      if (inflightRef.current) await inflightRef.current.catch(() => {});

      if (studentText) {
        silenceCountRef.current = 0;
        appendTurn({ speaker: "student", text: studentText });
      } else if (kind === "answer" || kind === "nudge") {
        silenceCountRef.current += 1;
        if (silenceCountRef.current > MAX_CONSECUTIVE_SILENCES) {
          await deliver(
            "I think we might have lost you there. Let's stop here for now. Thanks for your time, and good luck with everything.",
            true,
            "none",
          );
          return;
        }
      }

      const s = sensorsRef.current;
      const observations = [...takeNotes(), ...extra];
      const frame = s.cameraOn ? s.snapshot() : null;

      setPhase("thinking");
      supersededRef.current = false;

      // Held until this turn has either been dropped (and its row deleted) or
      // handed to the voice, so a continuation can never be sent in between.
      let release = () => {};
      const gate = new Promise<void>((r) => { release = r; });
      inflightRef.current = gate;
      try {
        const { data, error: fnError } = await supabase.functions.invoke("interview-turn", {
          body: {
            sessionId: id,
            studentText,
            observations,
            frame,
            cameraOff: !s.cameraOn,
          },
        });

        // They kept talking before the reply was spoken. A person would have
        // let them finish, so the reply is thrown away, including the copy the
        // server already wrote to the transcript.
        const dropIfSuperseded = async () => {
          if (!supersededRef.current) return false;
          const idx = Number(data?.turnIndex);
          if (Number.isFinite(idx)) {
            await interviewDb.from("interview_turns").delete().eq("session_id", id).eq("idx", idx);
          }
          return true;
        };
        if (await dropIfSuperseded()) return;

        if (fnError || !data?.say) {
          // Put the notes back; the next attempt should still know about them.
          observations.forEach((o, i) => notesRef.current.set(`retry-${i}`, o));
          const message = await functionErrorMessage(
            fnError,
            "The connection dropped for a second. Try saying that again.",
          );
          setError(message);
          // Back to listening rather than dead: a dropped turn in a real call is
          // something you talk through, not something that ends the interview.
          setPhase("listening");
          return;
        }

        setError(null);

        // The beat before a person answers. Without it the interviewer replies
        // the instant you stop, which is the single clearest tell that you are
        // talking to software.
        await new Promise((r) => setTimeout(r, RESPONSE_DELAY_MS[persona.temperament]));
        if (await dropIfSuperseded()) return;

        const hold = (["none", "until_back", "until_ready"] as const).includes(data.hold)
          ? (data.hold as HoldMode)
          : "none";
        release();
        await deliver(String(data.say), data.shouldClose === true, hold, data.intent as TurnIntent | undefined);
      } finally {
        release();
        if (inflightRef.current === gate) inflightRef.current = null;
      }
    },
    [appendTurn, deliver, takeNotes],
  );

  const sendTurnRef = useRef(sendTurn);
  sendTurnRef.current = sendTurn;

  /** Come back from a break. */
  const resume = useCallback((why: string) => {
    if (phaseRef.current !== "waiting") return;
    waitRef.current = null;
    void sendTurnRef.current("", "resume", [why]);
  }, []);

  /* -- the candidate's microphone ----------------------------------------- */

  const onEndpoint = useCallback((text: string) => {
    const ph = phaseRef.current;
    const s = sensorsRef.current;
    endpointAtRef.current = performance.now();

    if (ph !== "listening" && ph !== "waiting") return;

    // Recognition runs on its own capture, so it still hears a muted
    // candidate. The interviewer would not, and a person says so.
    if (text && !s.micOn) {
      void sendTurnRef.current("", "nudge", [
        "They are clearly talking, but their microphone is muted on their side, so you can't hear a word. Tell them.",
      ]);
      return;
    }

    if (ph === "waiting") {
      if (!text) return;
      const w = waitRef.current;
      waitRef.current = null;
      const extra = w
        ? [`They had asked for a moment. ${secs(Date.now() - w.since)} seconds later they are back and talking.`]
        : [];
      void sendTurnRef.current(text, "answer", extra);
      return;
    }

    // One answer's worth of looking away. A glance is nothing; most of an
    // answer spent turned to another screen is the thing interviewers notice.
    const start = answerStartRef.current;
    const stats = s.presenceStatsRef.current;
    if (text && start) {
      const seen = stats.observedMs - start.seen;
      const look = stats.lookAwayMs - start.look;
      if (seen > 6000 && look / seen > 0.5) {
        note("looking-away", "While answering just now they were turned away from the screen most of the time, as if reading something off to the side.");
      }
    }

    if (!text) {
      // The no-answer clock ran out. Tell the interviewer why, when we know.
      const extra: string[] = [];
      if (s.presence === "away") extra.push("They are not in the camera frame.");
      if (s.tabAway) extra.push("They are not in the call window either; they have switched to something else.");
      void sendTurnRef.current("", "answer", extra);
      return;
    }
    void sendTurnRef.current(text, "answer");
  }, [note]);

  const speech = useInterviewSpeech({
    silenceMs: ENDPOINT_SILENCE_MS[temperament],
    idleMs: phase === "listening" ? NO_ANSWER_MS[temperament] : null,
    // Open whenever the floor could be theirs, including while the reply is
    // being fetched (they may not be done) and during a break (they will say
    // when they are back). Closed only while the interviewer is talking.
    muted: !(phase === "listening" || phase === "thinking" || phase === "waiting"),
    onEndpoint,
  });

  const { listen, hold: holdMic } = speech;
  useEffect(() => {
    if (phase === "listening" || phase === "thinking" || phase === "waiting") listen();
    else holdMic();
    if (phase === "listening") {
      const stats = sensorsRef.current.presenceStatsRef.current;
      answerStartRef.current = { look: stats.lookAwayMs, seen: stats.observedMs, at: Date.now() };
    }
  }, [phase, listen, holdMic]);

  /**
   * A typed answer, for when speech can't carry one: a browser with no speech
   * recognition, a denied or broken microphone, or a candidate who would
   * rather type. Without it those candidates sit in a call they cannot speak in.
   */
  const submitTyped = useCallback((text: string) => {
    const clean = text.replace(/\s+/g, " ").trim();
    const ph = phaseRef.current;
    if (!clean || (ph !== "listening" && ph !== "waiting")) return;
    speech.reset();
    waitRef.current = null;
    endpointAtRef.current = performance.now();
    void sendTurnRef.current(clean, "answer", [
      "They typed this answer in the call chat rather than saying it out loud.",
    ]);
  }, [speech]);

  /* -- they weren't done -------------------------------------------------- */

  const heard = Boolean(speech.transcript || speech.interim);
  useEffect(() => {
    if (phase !== "thinking" || !heard) return;
    if (!sensorsRef.current.micOn) return;
    if (performance.now() - endpointAtRef.current < CONTINUE_GUARD_MS) return;
    supersededRef.current = true;
    note("continued", "They paused, then kept going before you replied. What follows continues their last answer.");
    setPhase("listening");
  }, [phase, heard, note]);

  /* -- talking over the interviewer --------------------------------------- */

  const stopVoice = voice.stop;

  useEffect(() => {
    if (phase !== "speaking") return;
    if (!sensors.bargeInOk || !sensors.micOn || falseBargesRef.current >= MAX_FALSE_BARGES) return;
    let loudFor = 0;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      if (now - speakStartRef.current < BARGE_GRACE_MS) return;
      const level = sensorsRef.current.micLevelRef.current;
      loudFor = level > BARGE_LEVEL ? loudFor + dt : Math.max(0, loudFor - dt * 2);
      if (loudFor >= BARGE_HOLD_MS && !interruptedRef.current) {
        interruptedRef.current = true;
        bargeArmedRef.current = true;
        stopVoice();
      }
    }, 50);
    return () => window.clearInterval(id);
  }, [phase, sensors.bargeInOk, sensors.micOn, stopVoice]);

  // A cut-off followed by nothing at all was probably not the candidate.
  useEffect(() => {
    if (!bargeArmedRef.current) return;
    if (phase === "thinking" || phase === "speaking") {
      bargeArmedRef.current = false;
      const lastStudent = turns[turns.length - 1];
      if (!(lastStudent?.speaker === "student" && lastStudent.text)) falseBargesRef.current += 1;
    }
  }, [phase, turns]);

  /* -- things a person on the call would notice --------------------------- */

  // Walked out of frame mid-turn without a word.
  const presence = sensors.presence;
  useEffect(() => {
    if (phase !== "listening" || presence !== "away" || heard) return;
    const id = window.setTimeout(() => {
      if (phaseRef.current !== "listening") return;
      void sendTurnRef.current("", "nudge", [
        "They have walked out of the camera frame without saying anything and have been gone for a few seconds.",
      ]);
    }, AWAY_NUDGE_MS);
    return () => window.clearTimeout(id);
  }, [phase, presence, heard]);

  // Gone to another window mid-turn and gone quiet. The interviewer's voice
  // still plays in a background tab, so "hello?" reaches them.
  const tabAway = sensors.tabAway;
  useEffect(() => {
    if (phase !== "listening" || !tabAway || heard) return;
    const id = window.setTimeout(() => {
      if (phaseRef.current !== "listening") return;
      void sendTurnRef.current("", "nudge", [
        `They switched away from the call to another tab or window ${secs(TAB_NUDGE_MS)} seconds ago and have gone quiet.`,
      ]);
    }, TAB_NUDGE_MS);
    return () => window.clearTimeout(id);
  }, [phase, tabAway, heard]);

  // Back from another window. Noted for the next turn, not interrupted for.
  const tabReturn = sensors.tabLastReturn;
  useEffect(() => {
    if (!tabReturn) return;
    const ph = phaseRef.current;
    if (ph === "idle" || ph === "ended" || ph === "connecting") return;
    if (ph === "waiting") {
      excusedTabRef.current.switches += 1;
      excusedTabRef.current.ms += tabReturn.ms;
      // With no camera to watch, coming back to the window is the only sign
      // they are back from the break.
      if (sensorsRef.current.presence === "unknown" && waitRef.current?.mode === "until_back") {
        resume(`They are back in the call window after ${secs(Date.now() - (waitRef.current?.since ?? Date.now()))} seconds.`);
      }
      return;
    }
    const n = sensorsRef.current.tabStatsRef.current.switches - excusedTabRef.current.switches;
    note(
      `tab-${tabReturn.at}`,
      `They left the call window (another tab or app) for ${secs(tabReturn.ms)} seconds just now.${n > 1 ? ` That is ${n} times so far.` : ""}`,
    );
  }, [tabReturn, note, resume]);

  // Out of frame and back again, outside a break.
  const awaySinceRef = useRef<number | null>(null);
  useEffect(() => {
    if (presence === "away") {
      awaySinceRef.current ??= Date.now();
      if (waitRef.current) waitRef.current.leftFrame = true;
      return;
    }
    if (presence !== "present") {
      // Camera switched off (or the feed lost) during a break counts as
      // stepping away too: switching it back on is how plenty of people
      // say "I'm back".
      if (waitRef.current) waitRef.current.leftFrame = true;
      return;
    }
    const since = awaySinceRef.current;
    awaySinceRef.current = null;
    const ph = phaseRef.current;
    if (ph === "waiting" && waitRef.current?.mode === "until_back" && waitRef.current.leftFrame) {
      resume(`They stepped away and are now back on camera, ${secs(Date.now() - waitRef.current.since)} seconds after you agreed to wait.`);
      return;
    }
    if (since && Date.now() - since > 4000 && (ph === "listening" || ph === "thinking" || ph === "speaking")) {
      note("left-frame", `They were out of the camera frame for ${secs(Date.now() - since)} seconds and are back now.`);
    }
  }, [presence, note, resume]);

  // Someone else in the room.
  const faces = sensors.faces;
  const lastCrowdNoteRef = useRef(0);
  useEffect(() => {
    if (faces < 2 || phaseRef.current === "idle" || phaseRef.current === "ended") return;
    if (Date.now() - lastCrowdNoteRef.current < 60_000) return;
    lastCrowdNoteRef.current = Date.now();
    note("crowd", "Someone else has appeared in the camera frame with them.");
  }, [faces, note]);

  // Camera switched off or back on mid-call.
  const cameraOn = sensors.cameraOn;
  const cameraSeenRef = useRef(cameraOn);
  useEffect(() => {
    if (cameraSeenRef.current === cameraOn) return;
    cameraSeenRef.current = cameraOn;
    const ph = phaseRef.current;
    // During a break the camera coming back is how they say they're back,
    // and the resume note already says so.
    if (ph === "idle" || ph === "ended" || ph === "connecting" || ph === "waiting") return;
    note("camera", cameraOn ? "They have just turned their camera back on." : "They have just turned their camera off.");
  }, [cameraOn, note]);

  // A break that runs long gets a check-in, the way a person would.
  useEffect(() => {
    if (phase !== "waiting") return;
    const id = window.setInterval(() => {
      const w = waitRef.current;
      if (!w || phaseRef.current !== "waiting") return;
      const elapsed = Date.now() - w.since;
      const due = FIRST_CHECKIN_MS + w.checkIns * CHECKIN_EVERY_MS;
      if (elapsed < due) return;
      w.checkIns += 1;
      const minutes = Math.max(1, Math.round(elapsed / 60_000));
      const last = w.checkIns >= MAX_CHECKINS;
      void sendTurnRef.current("", "checkin", [
        last
          ? `They asked for a moment about ${minutes} minutes ago and still have not come back. It is reasonable to say you will wrap up here and sign off.`
          : `They asked for a moment about ${minutes} minute${minutes === 1 ? "" : "s"} ago and have not come back yet. Check in briefly and kindly; you are happy to keep waiting.`,
      ]);
    }, 5000);
    return () => window.clearInterval(id);
  }, [phase]);

  /* -- lifecycle ---------------------------------------------------------- */

  const begin = useCallback(
    async ({ school, persona, studentNote }: BeginArgs) => {
      setError(null);
      setPhase("connecting");
      personaRef.current = persona;
      schoolRef.current = school;
      closingRef.current = false;
      silenceCountRef.current = 0;
      nextIdxRef.current = 0;
      notesRef.current.clear();
      waitRef.current = null;
      pausesRef.current = 0;
      falseBargesRef.current = 0;
      excusedTabRef.current = { switches: 0, ms: 0 };
      setTurns([]);

      await voice.unlock();

      // The camera was usually granted a moment ago and has not produced a
      // frame yet. Give it a beat, so the opening line is said to someone the
      // interviewer can actually see.
      let frame: string | null = null;
      // The first few polls run before React has even rendered the new
      // stream, so "camera off" is only believed after a few of them.
      for (let i = 0; i < 12 && !frame; i++) {
        const s = sensorsRef.current;
        if (!s.cameraOn && i >= 4) break;
        frame = s.snapshot();
        if (!frame) await new Promise((r) => setTimeout(r, 150));
      }

      const { data, error: fnError } = await supabase.functions.invoke("interview-start", {
        body: {
          schoolId: school.id,
          interviewerKey: persona.key,
          studentNote,
          frame,
        },
      });

      if (fnError || !data?.sessionId) {
        const message = await functionErrorMessage(
          fnError,
          "Couldn't connect to your interviewer. Try again.",
        );
        setError(message);
        setPhase("idle");
        return null;
      }

      sessionIdRef.current = data.sessionId;
      setSessionId(data.sessionId);
      setStartedAt(Date.now());
      await deliver(String(data.opening), false, "none", "open");
      return data.sessionId as string;
    },
    [deliver, voice],
  );

  /** Leave the call. Ends the session server-side whether or not it ran long. */
  const end = useCallback(
    async (reason: "finished" | "left" = "finished") => {
      voice.stop();
      speech.hold();
      waitRef.current = null;
      setPhase("ended");
      const id = sessionIdRef.current;
      if (!id) return;
      const seconds = startedAt ? Math.round((Date.now() - startedAt) / 1000) : null;
      await interviewDb
        .from("interview_sessions")
        // `as never` matches the convention in useRoutineData: the hand-written
        // schema's Update type is an intersection, which supabase-js's generic
        // constraint won't accept directly.
        .update({
          status: reason === "left" && !closingRef.current ? "abandoned" : "ended",
          ended_at: new Date().toISOString(),
          duration_seconds: seconds,
        } as never)
        .eq("id", id);
    },
    [speech, startedAt, voice],
  );

  const conduct = useCallback((): CallConduct => {
    const s = sensorsRef.current;
    const p = s.presenceStatsRef.current;
    const t = s.tabStatsRef.current;
    const inFrame = Math.max(1, p.observedMs - p.awayMs);
    return {
      tabSwitches: Math.max(0, t.switches - excusedTabRef.current.switches),
      tabAwaySeconds: Math.round(Math.max(0, t.awayMs - excusedTabRef.current.ms) / 1000),
      cameraWatched: p.observedMs > 30_000,
      offCameraSeconds: Math.round(p.awayMs / 1000),
      lookAwayPercent: Math.round((100 * p.lookAwayMs) / inFrame),
      extraPersonSeconds: Math.round(p.extraFaceMs / 1000),
      pausesGranted: pausesRef.current,
    };
  }, []);

  /**
   * Kick off the write-up.
   *
   * Fire-and-forget on purpose: the report page subscribes to the row over
   * realtime, so the student can navigate there immediately and watch it land
   * rather than staring at a spinner on the call screen. Guarded by
   * `reportRequested` because the room calls this from an effect that also
   * runs on a re-render.
   */
  const requestReport = useCallback(async () => {
    const id = sessionIdRef.current;
    if (!id || reportRequested || reportInFlightRef.current) return;

    // Nothing was said, so there is nothing to grade, and `interview-report`
    // would answer 422 NOTHING_TO_ASSESS. Don't ask.
    const answered = turns.some((t) => t.speaker === "student" && t.text.trim().length > 0);
    if (!answered) return;

    reportInFlightRef.current = true;
    setReportRequested(true);
    try {
      await supabase.functions.invoke("interview-report", { body: { sessionId: id, conduct: conduct() } });
    } catch (e) {
      // Swallowed on purpose: the student is mid-goodbye on a call screen, and
      // the report page they are about to open has its own retry.
      console.warn("interview-report request failed", e);
    }
  }, [conduct, reportRequested, turns]);

  const elapsedSeconds = startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0;

  useEffect(() => {
    return () => { voice.stop(); };
    // Intentionally on unmount only: `voice.stop` is stable via useCallback and
    // re-running this on every identity change would cut the interviewer off
    // mid-sentence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    phase,
    sessionId,
    turns,
    currentLine,
    error,
    elapsedSeconds,
    startedAt,
    begin,
    end,
    requestReport,
    /** Force-submit the current answer without waiting out the silence. */
    submitAnswer: speech.submitNow,
    /** Send a typed answer in place of a spoken one. */
    submitTyped,
    transcript: speech.transcript,
    interim: speech.interim,
    micPermission: speech.permission,
    speechSupported: speech.supported,
    voice,
  };
}
