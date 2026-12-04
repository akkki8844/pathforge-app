import { memo, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Anim } from "./anim";
import type { Vec3 } from "./stage";

/*
 * Small lights made of light.
 *
 * A real light costs every fragment in the room, so the house's many little
 * ones (sconces, path lights, strings of bulbs) are glow sprites instead: soft
 * additive points that sit on the lamp, brighter as the day goes, flickering
 * a touch. The bloom pass does the rest.
 */

const VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uTime;
  uniform float uSize;
  varying float vTw;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vTw = 0.86 + 0.14 * sin(uTime * (1.2 + aSeed * 2.4) + aSeed * 40.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(uSize / -mv.z, uSize * 0.5);
  }
`;
const FRAG = /* glsl */ `
  uniform float uAmount;
  uniform vec3 uColor;
  varying float vTw;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float core = smoothstep(0.32, 0.0, d);
    float halo = smoothstep(1.0, 0.0, d);
    float a = (core + halo * halo * 0.5) * uAmount * vTw;
    if (a < 0.01) discard;
    gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.96, 0.88), core), a);
  }
`;

function makeMaterial(color: THREE.ColorRepresentation) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSize: { value: 80 }, uAmount: { value: 0 }, uColor: { value: new THREE.Color(color) } },
  });
}

function pointsOf(spots: Vec3[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(spots.flat(), 3));
  g.setAttribute("aSeed", new THREE.Float32BufferAttribute(spots.map((_, i) => ((i * 0.6180339) % 1)), 1));
  return g;
}

/** How much of the glow to show: a hint by day, full at night once the lights are up. */
const level = (anim: Anim, dayHint: number) => (dayHint + (1 - anim.day) * anim.strip * 1.1) * THREE.MathUtils.smoothstep(anim.scan, 0.5, 3);

export const Glow = memo(function Glow({
  anim,
  spots,
  size = 80,
  color = "#ffb56b",
  dayHint = 0.06,
}: {
  anim: Anim;
  spots: Vec3[];
  size?: number;
  color?: THREE.ColorRepresentation;
  dayHint?: number;
}) {
  const geometry = useMemo(() => pointsOf(spots), [spots]);
  const material = useMemo(() => makeMaterial(color), [color]);
  useFrame((state) => {
    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uSize.value = size * state.gl.getPixelRatio();
    u.uAmount.value = level(anim, dayHint);
  });
  return <points geometry={geometry} material={material} frustumCulled={false} userData={{ pfSkip: true }} />;
});

/** Strands of bulbs sagging between pairs of points. */
export const Festoon = memo(function Festoon({
  anim,
  strands,
  sag = 0.09,
  bulbs = 14,
  size = 90,
  color = "#ffb56b",
}: {
  anim: Anim;
  strands: Array<[Vec3, Vec3]>;
  sag?: number;
  bulbs?: number;
  size?: number;
  color?: THREE.ColorRepresentation;
}) {
  const { points, wires } = useMemo(() => {
    const pos: Vec3[] = [];
    const wire: number[] = [];
    for (const [a, b] of strands) {
      const va = new THREE.Vector3(...a);
      const vb = new THREE.Vector3(...b);
      const drop = va.distanceTo(vb) * sag;
      let prev: THREE.Vector3 | null = null;
      for (let i = 0; i <= bulbs; i++) {
        const t = i / bulbs;
        const p = va.clone().lerp(vb, t);
        p.y -= Math.sin(t * Math.PI) * drop;
        if (prev) wire.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
        if (i % 2 === 1 || i === 0 || i === bulbs) pos.push([p.x, p.y - 0.04, p.z]);
      }
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(wire, 3));
    return { points: pointsOf(pos), wires: wg };
  }, [strands, sag, bulbs]);
  const material = useMemo(() => makeMaterial(color), [color]);
  const wireMat = useMemo(() => new THREE.LineBasicMaterial({ color: "#20222c" }), []);
  useFrame((state) => {
    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uSize.value = size * state.gl.getPixelRatio();
    u.uAmount.value = level(anim, 0.08);
  });
  return (
    <group>
      <lineSegments geometry={wires} material={wireMat} userData={{ pfSkip: true, pfTwin: true }} />
      <points geometry={points} material={material} frustumCulled={false} userData={{ pfSkip: true }} />
    </group>
  );
});
