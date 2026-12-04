/*
 * The room's sound, synthesised on the spot so there is nothing to download:
 * rain on the window (two bands of filtered noise breathing slowly) or brown
 * noise, a chime for the end of a focus session, and a purr for the cat.
 * Nothing plays until the student asks for it, and the context is only
 * created on a click.
 */

import { useSyncExternalStore } from "react";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function noiseBuffer(ac: AudioContext, seconds: number, brown: boolean) {
  const len = Math.floor(ac.sampleRate * seconds);
  const buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * white) / 1.02;
        d[i] = last * 3.5;
      } else d[i] = white;
    }
  }
  return buf;
}

/* ------------------------------------------------------------ soundscapes */

export type SoundKind = "off" | "rain" | "brown" | "fire" | "waves" | "wind";

type Bed = { gain: GainNode; nodes: AudioNode[]; sources: AudioScheduledSourceNode[]; stop?: () => void };

let bed: Bed | null = null;
let state: { kind: SoundKind; volume: number } = { kind: "off", volume: 0.7 };
const listeners = new Set<() => void>();

/** Rain on the window: a hiss for the drops, a low body for the downpour, in gusts. */
function buildRain(ac: AudioContext, out: GainNode): Bed {
  const hiss = ac.createBufferSource();
  hiss.buffer = noiseBuffer(ac, 3, false);
  hiss.loop = true;
  const hp = ac.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 900;
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 7000;
  const hissGain = ac.createGain();
  hissGain.gain.value = 0.05;
  hiss.connect(hp).connect(lp).connect(hissGain).connect(out);

  const body = ac.createBufferSource();
  body.buffer = noiseBuffer(ac, 4, true);
  body.loop = true;
  const bodyLp = ac.createBiquadFilter();
  bodyLp.type = "lowpass";
  bodyLp.frequency.value = 420;
  const bodyGain = ac.createGain();
  bodyGain.gain.value = 0.22;
  body.connect(bodyLp).connect(bodyGain).connect(out);

  // A slow swell so the rain comes in gusts rather than as a flat hiss.
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoDepth = ac.createGain();
  lfoDepth.gain.value = 0.018;
  lfo.connect(lfoDepth).connect(hissGain.gain);
  return { gain: out, nodes: [hp, lp, bodyLp, hissGain, bodyGain, lfoDepth], sources: [hiss, body, lfo] };
}

/** Brown noise: the low, even rumble people use to shut a room out. */
function buildBrown(ac: AudioContext, out: GainNode): Bed {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac, 5, true);
  src.loop = true;
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 520;
  const g = ac.createGain();
  g.gain.value = 0.34;
  src.connect(lp).connect(g).connect(out);
  // The filter drifts a little so the ear does not lock onto the loop.
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.045;
  const depth = ac.createGain();
  depth.gain.value = 90;
  lfo.connect(depth).connect(lp.frequency);
  return { gain: out, nodes: [lp, g, depth], sources: [src, lfo] };
}

/** A fire: a low roar, and pops and snaps at random. */
function buildFire(ac: AudioContext, out: GainNode): Bed {
  const roar = ac.createBufferSource();
  roar.buffer = noiseBuffer(ac, 4, true);
  roar.loop = true;
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 340;
  const g = ac.createGain();
  g.gain.value = 0.26;
  roar.connect(lp).connect(g).connect(out);
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.31;
  const depth = ac.createGain();
  depth.gain.value = 0.07;
  lfo.connect(depth).connect(g.gain);
  const pops = noiseBuffer(ac, 0.5, false);
  let timer = 0;
  const crackle = () => {
    const src = ac.createBufferSource();
    src.buffer = pops;
    const hp = ac.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.value = 1200 + Math.random() * 3200;
    hp.Q.value = 1.4;
    const pg = ac.createGain();
    const t = ac.currentTime;
    const peak = 0.05 + Math.random() * 0.16;
    pg.gain.setValueAtTime(0, t);
    pg.gain.linearRampToValueAtTime(peak, t + 0.002);
    pg.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.05);
    src.connect(hp).connect(pg).connect(out);
    src.start(t, Math.random() * 0.3);
    src.stop(t + 0.1);
    timer = window.setTimeout(crackle, 60 + Math.random() * Math.random() * 700);
  };
  timer = window.setTimeout(crackle, 200);
  return { gain: out, nodes: [lp, g, depth], sources: [roar, lfo], stop: () => window.clearTimeout(timer) };
}

/** Waves: the wash of a shore, two swells out of step. */
function buildWaves(ac: AudioContext, out: GainNode): Bed {
  const mk = (buf: AudioBuffer, type: BiquadFilterType, freq: number, rate: number, top: number) => {
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ac.createGain();
    g.gain.value = top * 0.5;
    src.connect(f).connect(g).connect(out);
    const lfo = ac.createOscillator();
    lfo.frequency.value = rate;
    const d = ac.createGain();
    d.gain.value = top * 0.5;
    lfo.connect(d).connect(g.gain);
    return { nodes: [f, g, d], sources: [src, lfo] };
  };
  const a = mk(noiseBuffer(ac, 5, true), "lowpass", 900, 0.085, 0.42);
  const b = mk(noiseBuffer(ac, 3, false), "highpass", 1800, 0.11, 0.06);
  return { gain: out, nodes: [...a.nodes, ...b.nodes], sources: [...a.sources, ...b.sources] };
}

/** Wind through leaves: a band of noise that rises and falls. */
function buildWind(ac: AudioContext, out: GainNode): Bed {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac, 4, false);
  src.loop = true;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 620;
  bp.Q.value = 0.7;
  const g = ac.createGain();
  g.gain.value = 0.09;
  src.connect(bp).connect(g).connect(out);
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.13;
  const gd = ac.createGain();
  gd.gain.value = 0.07;
  lfo.connect(gd).connect(g.gain);
  const lfo2 = ac.createOscillator();
  lfo2.frequency.value = 0.07;
  const fd = ac.createGain();
  fd.gain.value = 260;
  lfo2.connect(fd).connect(bp.frequency);
  return { gain: out, nodes: [bp, g, gd, fd], sources: [src, lfo, lfo2] };
}

const LEVEL: Record<Exclude<SoundKind, "off">, number> = { rain: 0.9, brown: 0.8, fire: 0.9, waves: 0.8, wind: 1.0 };
const BUILD: Record<Exclude<SoundKind, "off">, (ac: AudioContext, out: GainNode) => Bed> = {
  rain: buildRain,
  brown: buildBrown,
  fire: buildFire,
  waves: buildWaves,
  wind: buildWind,
};

/*
 * Where the listener is. The beds play through one low-pass and gain that
 * follow the camera: indoors the world outside is a little muffled and quieter
 * (rain on the glass, not on your head); step out and it opens up.
 */
let place: { filter: BiquadFilterNode; gain: GainNode } | null = null;
let placeGoal = 0;

function placeIn(ac: AudioContext) {
  if (!place) {
    const filter = ac.createBiquadFilter();
    filter.type = "lowpass";
    filter.Q.value = 0.5;
    const gain = ac.createGain();
    filter.connect(gain).connect(ac.destination);
    filter.frequency.value = 1500 + placeGoal * 16500;
    gain.gain.value = 0.78 + 0.22 * placeGoal;
    place = { filter, gain };
  }
  return place.filter;
}

function stopBed() {
  const ac = ctx;
  const b = bed;
  if (!ac || !b) return;
  bed = null;
  b.gain.gain.cancelScheduledValues(ac.currentTime);
  b.gain.gain.setValueAtTime(b.gain.gain.value, ac.currentTime);
  b.gain.gain.linearRampToValueAtTime(0, ac.currentTime + 0.6);
  b.stop?.();
  window.setTimeout(() => {
    for (const s of b.sources) s.stop();
    for (const n of [...b.sources, ...b.nodes]) n.disconnect();
    b.gain.disconnect();
  }, 700);
}

function emit() {
  listeners.forEach((l) => l());
}

export const sound = {
  get: () => state,
  play(kind: SoundKind) {
    if (kind === state.kind) return;
    stopBed();
    state = { ...state, kind };
    if (kind !== "off") {
      const ac = audio();
      if (ac) {
        const out = ac.createGain();
        out.gain.value = 0;
        out.connect(placeIn(ac));
        bed = BUILD[kind](ac, out);
        for (const s of bed.sources) s.start();
        out.gain.linearRampToValueAtTime(LEVEL[kind] * state.volume, ac.currentTime + 1.2);
      }
    }
    emit();
  },
  /** 0 indoors, 1 outdoors: eased, so walking through a door opens the sound up rather than switching it. */
  setPlace(outside: number) {
    if (Math.abs(outside - placeGoal) < 0.01) return;
    placeGoal = outside;
    if (!place || !ctx) return;
    const t = ctx.currentTime;
    place.filter.frequency.setTargetAtTime(1500 + outside * 16500, t, 0.35);
    place.gain.gain.setTargetAtTime(0.78 + 0.22 * outside, t, 0.35);
  },
  setVolume(volume: number) {
    state = { ...state, volume: Math.max(0, Math.min(1, volume)) };
    const ac = ctx;
    if (ac && bed && state.kind !== "off") {
      bed.gain.gain.cancelScheduledValues(ac.currentTime);
      bed.gain.gain.setTargetAtTime(LEVEL[state.kind] * state.volume, ac.currentTime, 0.05);
    }
    emit();
  },
};

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useSound() {
  return useSyncExternalStore(subscribe, sound.get, sound.get);
}

export function chime() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  [659.25, 987.77, 1318.5].forEach((f, i) => {
    const o = ac.createOscillator();
    o.type = "sine";
    o.frequency.value = f;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t + i * 0.12);
    g.gain.linearRampToValueAtTime(0.12, t + i * 0.12 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 1.8);
    o.connect(g).connect(ac.destination);
    o.start(t + i * 0.12);
    o.stop(t + i * 0.12 + 1.9);
  });
}

export function purr() {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac, 1.4, true);
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 180;
  const am = ac.createGain();
  am.gain.value = 0;
  const lfo = ac.createOscillator();
  lfo.frequency.value = 26;
  const depth = ac.createGain();
  depth.gain.value = 0.5;
  lfo.connect(depth).connect(am.gain);
  const env = ac.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(0.7, t + 0.15);
  env.gain.linearRampToValueAtTime(0, t + 1.3);
  src.connect(lp).connect(am).connect(env).connect(ac.destination);
  src.start(t);
  lfo.start(t);
  src.stop(t + 1.4);
  lfo.stop(t + 1.4);
}

/* ------------------------------------------------------------- footsteps */

export type StepSurface = "wood" | "rug" | "metal" | "deck" | "grass" | "stone";

let stepNoise: AudioBuffer | null = null;
let stepAt = 0;

/**
 * One footfall: a short burst of noise shaped by what is underfoot (a dull
 * knock on boards, a hollow one on the deck, a soft pat on the rug, a ring
 * from the steel stair), a little different every time. Quiet by design: it
 * is the room answering, not a sound effect.
 */
export function footstep(surface: StepSurface, force = 1) {
  const ac = audio();
  if (!ac || ac.state !== "running") return;
  const t = ac.currentTime;
  // Never two on top of each other, whatever the frame rate does.
  if (t - stepAt < 0.09) return;
  stepAt = t;
  stepNoise ??= noiseBuffer(ac, 0.3, false);
  const src = ac.createBufferSource();
  src.buffer = stepNoise;
  const detune = 0.86 + Math.random() * 0.3;
  const band = ac.createBiquadFilter();
  const level = { wood: 0.17, deck: 0.2, rug: 0.09, metal: 0.11, grass: 0.1, stone: 0.13 }[surface] * force;
  const len = { wood: 0.075, deck: 0.09, rug: 0.06, metal: 0.05, grass: 0.11, stone: 0.07 }[surface];
  if (surface === "grass") {
    // A swish of blades under the heel.
    band.type = "highpass";
    band.frequency.value = 1500 * detune;
    band.Q.value = 0.4;
  } else if (surface === "stone") {
    // Flags and gravel: a drier, brighter knock with a crunch on top.
    band.type = "bandpass";
    band.frequency.value = 1100 * detune;
    band.Q.value = 0.9;
  } else if (surface === "metal") {
    band.type = "bandpass";
    band.frequency.value = 2300 * detune;
    band.Q.value = 2.4;
  } else if (surface === "rug") {
    band.type = "lowpass";
    band.frequency.value = 420 * detune;
    band.Q.value = 0.5;
  } else {
    band.type = "bandpass";
    band.frequency.value = (surface === "deck" ? 260 : 380) * detune;
    band.Q.value = 1.1;
  }
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.05);
  src.connect(band).connect(g).connect(ac.destination);
  src.start(t, Math.random() * 0.15);
  src.stop(t + len + 0.08);
  // Under it, the weight of the foot.
  if (surface !== "metal" && surface !== "grass") {
    const o = ac.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(110 * detune, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.07);
    const og = ac.createGain();
    og.gain.setValueAtTime(0, t);
    og.gain.linearRampToValueAtTime(level * 0.55, t + 0.005);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(og).connect(ac.destination);
    o.start(t);
    o.stop(t + 0.12);
  } else {
    const o = ac.createOscillator();
    o.type = "triangle";
    o.frequency.value = 1180 * detune;
    const og = ac.createGain();
    og.gain.setValueAtTime(level * 0.16, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(og).connect(ac.destination);
    o.start(t);
    o.stop(t + 0.18);
  }
}

/** Close everything when Zen is left, so no audio thread idles in the tab. */
export function shutdownAudio() {
  sound.play("off");
  const ac = ctx;
  ctx = null;
  if (ac) window.setTimeout(() => void ac.close().catch(() => undefined), 800);
}
