import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { loadMap, paintPins, paintUS, paintWorld, GLOBE_PALETTE, PAPER_PALETTE, pinsFor, type MapData } from "./atlas";
import type { Campus } from "./campuses";
import { makeCanvasTexture } from "./canvases";
import { live } from "./live";
import type { Vec3 } from "./stage";

/*
 * The two maps in the map room, both painted from the same outline data and
 * the same list: the student's own colleges, pinned.
 *
 *   The globe   a sphere with the world on it, red pins at each campus, turning
 *               slowly on its tilted axis.
 *   The table   the lower 48 on paper, every pin named.
 *
 * Both start as blank paper and fill in as the outlines arrive (a 44 KB file,
 * fetched once); they repaint when the student's list changes.
 */

/** A position on a unit sphere, in three's SphereGeometry convention. */
function onSphere(lat: number, lon: number, r: number): Vec3 {
  const phi = ((lon + 180) / 360) * Math.PI * 2;
  const theta = ((90 - lat) / 180) * Math.PI;
  return [-r * Math.cos(phi) * Math.sin(theta), r * Math.cos(theta), r * Math.sin(phi) * Math.sin(theta)];
}

function useMapData() {
  const [data, setData] = useState<MapData | null>(null);
  useEffect(() => {
    let live = true;
    loadMap().then(
      (d) => live && setData(d),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return data;
}

/** The names on the student's list, and a counter that moves when the list does. */
function useList() {
  const [state, setState] = useState<{ rev: number; names: string[] }>({ rev: -1, names: [] });
  useFrame(() => {
    const l = live.get();
    if (l.rev === state.rev) return;
    setState({ rev: l.rev, names: (l.d?.colleges ?? []).map((c) => c.name) });
  });
  return state;
}

export const Globe = memo(function Globe({ pos, radius = 0.22 }: { pos: Vec3; radius?: number }) {
  const data = useMapData();
  const list = useList();
  const pins = useMemo<Campus[]>(() => pinsFor(list.names), [list.names]);
  const tex = useMemo(() => {
    const t = makeCanvasTexture(2048, 1024);
    t.tex.anisotropy = 8;
    t.ctx.fillStyle = GLOBE_PALETTE.ocean as string;
    t.ctx.fillRect(0, 0, 2048, 1024);
    return t;
  }, []);
  useEffect(() => {
    if (!data) return;
    paintWorld(tex.ctx, 2048, 1024, data, GLOBE_PALETTE);
    tex.tex.needsUpdate = true;
  }, [data, tex]);
  useEffect(() => () => tex.tex.dispose(), [tex]);
  const spin = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (spin.current) spin.current.rotation.y += Math.min(dt, 0.05) * 0.18;
  });
  const marker = useMemo(() => new THREE.MeshStandardMaterial({ color: "#e24a3b", roughness: 0.4, emissive: new THREE.Color("#7a1208"), emissiveIntensity: 0.6 }), []);
  return (
    <group position={pos} rotation-z={0.41} userData={{ pfDynamic: true, pfSkip: true }}>
      <group ref={spin} userData={{ pfDynamic: true, pfSkip: true }}>
        <mesh userData={{ pfNoTwin: true }}>
          <sphereGeometry args={[radius, 48, 32]} />
          <meshStandardMaterial map={tex.tex} roughness={0.5} metalness={0.05} envMapIntensity={0.6} />
        </mesh>
        {pins.map((c) => {
          const p = onSphere(c.lat, c.lon, radius * 1.005);
          return (
            <mesh key={c.name} position={p} material={marker} userData={{ pfNoTwin: true, pfNoCast: true }}>
              <sphereGeometry args={[radius * 0.045, 10, 8]} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
});

/** The map on the table top: a plane of the given size, lying flat at `pos`. */
export const MapTop = memo(function MapTop({ pos, size }: { pos: Vec3; size: [number, number] }) {
  const data = useMapData();
  const list = useList();
  const W = 2048;
  const H = Math.round((W * size[1]) / size[0]);
  const tex = useMemo(() => {
    const t = makeCanvasTexture(W, H);
    t.tex.anisotropy = 8;
    t.ctx.fillStyle = PAPER_PALETTE.ocean as string;
    t.ctx.fillRect(0, 0, W, H);
    return t;
  }, [H]);
  useEffect(() => {
    if (!data) return;
    const proj = paintUS(tex.ctx, W, H, data, PAPER_PALETTE);
    paintPins(tex.ctx, proj, pinsFor(list.names), PAPER_PALETTE, W / 1400);
    tex.tex.needsUpdate = true;
  }, [data, list.names, tex, H]);
  useEffect(() => () => tex.tex.dispose(), [tex]);
  return (
    <mesh position={pos} rotation-x={-Math.PI / 2} userData={{ pfNoCast: true, pfNoTwin: true }}>
      <planeGeometry args={size} />
      <meshStandardMaterial map={tex.tex} roughness={0.9} envMapIntensity={0.3} />
    </mesh>
  );
});
