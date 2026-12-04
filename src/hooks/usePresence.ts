/**
 * What the interviewer can see of the candidate.
 *
 * A person on the other end of a video call notices three things without
 * trying: whether you are there at all, whether you are looking at them, and
 * whether somebody else has walked into the room. This hook gives the
 * interview loop the same three signals, from the camera stream it already
 * has open for the self-view.
 *
 * Detection runs on-device with MediaPipe's BlazeFace short-range model, a
 * few times a second, off a hidden video element. Nothing it sees leaves the
 * browser. The one exception is `snapshot()`, which the loop calls when it
 * sends a turn so the interviewer model can see a single low-resolution still
 * of the call, the way a person glancing at the screen would. Those stills are
 * not stored anywhere.
 *
 * Every state the rest of the room acts on is debounced. A face that drops out
 * for one frame because the candidate scratched their nose must not read as
 * "they walked away", and one that flickers back for a frame as they cross the
 * room must not read as "they're back".
 */
import { useCallback, useEffect, useRef, useState } from "react";

export type Presence =
  /** A face is in frame and has been for a moment. */
  | "present"
  /** No face for long enough that a person would notice the empty chair. */
  | "away"
  /** Camera off, no stream yet, or the detector could not load. */
  | "unknown";

export interface PresenceStats {
  /** Milliseconds the candidate has been out of frame while the call was live. */
  awayMs: number;
  /** Milliseconds they were in frame but turned well away from the screen. */
  lookAwayMs: number;
  /** Milliseconds in which more than one face was in frame. */
  extraFaceMs: number;
  /** Milliseconds the detector actually observed, so the above can be ratios. */
  observedMs: number;
}

export interface PresenceWatch {
  presence: Presence;
  /** Debounced face count, capped at 2: "one person" versus "more than one". */
  faces: number;
  /** True while they are in frame but turned off to the side. */
  lookingAway: boolean;
  /** Cumulative counters. Read when needed, never rendered. */
  statsRef: React.MutableRefObject<PresenceStats>;
  /** Whether on-device detection is running. False means presence is "unknown". */
  detecting: boolean;
  /** A small JPEG data URL of the current camera frame, or null if there is none. */
  snapshot: () => string | null;
}

/**
 * Self-hosted rather than fetched from Google's model bucket. The bucket is
 * the documented source, but it sits on a host some school and corporate
 * networks intercept, and a detector that silently fails to load turns every
 * "be right back" into a pause that never ends.
 */
const MODEL_URL = "/models/blaze_face_short_range.tflite";
/** Pinned to the installed package so the JS glue and the wasm always match. */
const WASM_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm";

const SAMPLE_MS = 250;
/** Empty chair for this long before they count as gone. */
const AWAY_AFTER_MS = 2000;
/** Face back for this long before they count as returned. */
const BACK_AFTER_MS = 700;
/** Head turn, as nose offset over eye spacing, that reads as looking away. */
const YAW_LIMIT = 0.42;
const LOOK_AWAY_AFTER_MS = 1200;
const EXTRA_FACE_AFTER_MS = 1500;

type Detector = {
  detectForVideo: (
    video: HTMLVideoElement,
    ts: number,
  ) => { detections: { categories?: { score: number }[]; keypoints?: { x: number; y: number }[] }[] };
  close: () => void;
};

/** One detector per page load. Loading it is the slow part, not running it. */
let detectorPromise: Promise<Detector | null> | null = null;

function loadDetector(): Promise<Detector | null> {
  if (detectorPromise) return detectorPromise;
  detectorPromise = (async () => {
    try {
      const vision = await import("@mediapipe/tasks-vision");
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_BASE);
      const make = (delegate: "GPU" | "CPU") =>
        vision.FaceDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5,
        });
      // CPU first: BlazeFace short-range is tiny, and a GPU delegate that
      // hangs while creating its WebGL context blocks the whole tab, which a
      // rejected promise would never report. GPU is the fallback.
      try {
        return (await make("CPU")) as unknown as Detector;
      } catch {
        return (await make("GPU")) as unknown as Detector;
      }
    } catch (e) {
      console.warn("presence: face detector unavailable", e);
      detectorPromise = null;
      return null;
    }
  })();
  return detectorPromise;
}

export function usePresence(
  stream: MediaStream | null,
  cameraOn: boolean,
  /** Only count time while the call is actually live. */
  active: boolean,
): PresenceWatch {
  const [presence, setPresence] = useState<Presence>("unknown");
  const [faces, setFaces] = useState(0);
  const [lookingAway, setLookingAway] = useState(false);
  const [detecting, setDetecting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const statsRef = useRef<PresenceStats>({ awayMs: 0, lookAwayMs: 0, extraFaceMs: 0, observedMs: 0 });
  const activeRef = useRef(active);
  activeRef.current = active;

  // A detached video element, not the self-view's. The self-view is mirrored
  // and can be unmounted by layout; this one only exists to be read.
  useEffect(() => {
    if (!stream) {
      videoRef.current = null;
      return;
    }
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    void video.play().catch(() => {});
    videoRef.current = video;
    return () => {
      video.pause();
      video.srcObject = null;
      if (videoRef.current === video) videoRef.current = null;
    };
  }, [stream]);

  useEffect(() => {
    if (!stream || !cameraOn) {
      setPresence("unknown");
      setFaces(0);
      setLookingAway(false);
      return;
    }

    let cancelled = false;
    let timer: number | null = null;
    let detector: Detector | null = null;

    // Raw readings, and when each one started, so the debounce is time-based
    // rather than sample-count-based (tabs in the background sample slower).
    let seenSince: number | null = null;
    let missingSince: number | null = null;
    let turnedSince: number | null = null;
    let crowdSince: number | null = null;
    let last = performance.now();
    let current: Presence = "unknown";
    let currentFaces = 0;
    let currentTurned = false;

    const tick = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const now = performance.now();
      const dt = Math.min(now - last, 2000);
      last = now;

      if (!detector || !video || video.readyState < 2 || video.videoWidth === 0) {
        timer = window.setTimeout(tick, SAMPLE_MS);
        return;
      }

      let found = 0;
      let turned = false;
      try {
        const result = detector.detectForVideo(video, now);
        const confident = result.detections.filter((d) => (d.categories?.[0]?.score ?? 0) >= 0.5);
        found = confident.length;
        const main = confident[0];
        const k = main?.keypoints;
        if (k && k.length >= 3) {
          const [rightEye, leftEye, nose] = k;
          const span = Math.abs(rightEye.x - leftEye.x);
          if (span > 0.01) {
            const mid = (rightEye.x + leftEye.x) / 2;
            turned = Math.abs(nose.x - mid) / span > YAW_LIMIT;
          }
        }
      } catch {
        // A single bad frame (a resize mid-decode) is not worth surfacing.
      }

      if (found > 0) {
        missingSince = null;
        seenSince ??= now;
      } else {
        seenSince = null;
        missingSince ??= now;
      }
      turnedSince = found > 0 && turned ? (turnedSince ?? now) : null;
      crowdSince = found > 1 ? (crowdSince ?? now) : null;

      let next = current;
      if (missingSince != null && now - missingSince >= AWAY_AFTER_MS) next = "away";
      else if (seenSince != null && now - seenSince >= BACK_AFTER_MS) next = "present";
      if (next !== current) {
        current = next;
        setPresence(next);
      }

      const nextFaces =
        crowdSince != null && now - crowdSince >= EXTRA_FACE_AFTER_MS ? 2 : current === "present" ? 1 : 0;
      if (nextFaces !== currentFaces) {
        currentFaces = nextFaces;
        setFaces(nextFaces);
      }

      const nextTurned = turnedSince != null && now - turnedSince >= LOOK_AWAY_AFTER_MS;
      if (nextTurned !== currentTurned) {
        currentTurned = nextTurned;
        setLookingAway(nextTurned);
      }

      if (activeRef.current) {
        const s = statsRef.current;
        s.observedMs += dt;
        if (current === "away") s.awayMs += dt;
        if (nextTurned) s.lookAwayMs += dt;
        if (nextFaces > 1) s.extraFaceMs += dt;
      }

      timer = window.setTimeout(tick, SAMPLE_MS);
    };

    void loadDetector().then((d) => {
      if (cancelled) return;
      detector = d;
      setDetecting(Boolean(d));
      tick();
    });

    return () => {
      cancelled = true;
      if (timer != null) window.clearTimeout(timer);
    };
  }, [stream, cameraOn]);

  const snapshot = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !cameraOn || video.readyState < 2 || video.videoWidth === 0) return null;
    try {
      // Small on purpose: enough to see a person, a room and where they are
      // looking, and cheap enough to ride along with every turn.
      const w = 384;
      const h = Math.round((video.videoHeight / video.videoWidth) * w);
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, w, h);
      return canvas.toDataURL("image/jpeg", 0.62);
    } catch {
      return null;
    }
  }, [cameraOn]);

  return { presence, faces, lookingAway, statsRef, detecting, snapshot };
}
