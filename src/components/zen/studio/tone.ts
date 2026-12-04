import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Anim } from "./anim";

/**
 * A material and the two colours it takes: night first, day second. Every
 * frame the pair is lerped by `anim.day`, but only while the time of day is
 * actually changing, so a settled room costs nothing.
 */
export type Tone = [THREE.Material & { color: THREE.Color }, string, string];

export function useTones(anim: Anim, tones: Tone[]) {
  const pairs = useMemo(() => tones.map(([m, a, b]) => [m, new THREE.Color(a), new THREE.Color(b)] as const), [tones]);
  const last = useRef(-1);
  useFrame(() => {
    const day = anim.day;
    if (Math.abs(last.current - day) < 0.001) return;
    last.current = day;
    for (const [m, a, b] of pairs) m.color.lerpColors(a, b, day);
  });
}
