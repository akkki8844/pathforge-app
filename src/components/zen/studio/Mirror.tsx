import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import type { Anim } from "./anim";
import type { Vec3 } from "./stage";

/*
 * A real mirror.
 *
 * It renders the room again from the mirrored point of view, at low
 * resolution and every other frame, and only while someone is near enough,
 * and looking, for it to matter. The rest of the time the wardrobe shows the
 * dark glossy panel built into it, so the second render never costs a frame
 * the student is not looking at it.
 */

const ahead = new THREE.Vector3();
const toMirror = new THREE.Vector3();

export const Mirror = memo(function Mirror({
  anim,
  pos,
  size,
  rotY = 0,
}: {
  anim: Anim;
  pos: Vec3;
  size: [number, number];
  /** The glass faces local +z, turned about the vertical by this. */
  rotY?: number;
}) {
  const reflector = useMemo(() => {
    const r = new Reflector(new THREE.PlaneGeometry(size[0], size[1]), {
      textureWidth: 256,
      textureHeight: Math.round(256 * (size[1] / size[0])),
      color: 0xe9eef9,
      clipBias: 0.002,
    });
    r.userData.pfSkip = true;
    r.userData.pfNoTwin = true;
    r.castShadow = false;
    r.receiveShadow = false;
    r.visible = false;
    // Refresh every other frame; the mirror is drawn every frame with the last picture.
    const draw = r.onBeforeRender;
    let n = 0;
    r.onBeforeRender = (...args) => {
      if ((n++ & 1) === 0) draw.apply(r, args);
    };
    return r;
  }, [size]);
  const normal = useMemo(() => new THREE.Vector3(Math.sin(rotY), 0, Math.cos(rotY)), [rotY]);
  const last = useRef(false);
  useFrame((state) => {
    const cam = state.camera;
    toMirror.set(cam.position.x - pos[0], cam.position.y - pos[1], cam.position.z - pos[2]);
    const dist = toMirror.length();
    cam.getWorldDirection(ahead);
    // In front of the glass, within a few metres, and looking toward it.
    const inFront = toMirror.dot(normal) > 0.1;
    const looking = ahead.dot(toMirror) < -0.25 * dist;
    const on = anim.scan > 8 && inFront && dist < 5.5 && looking;
    if (on !== last.current) {
      last.current = on;
      reflector.visible = on;
    }
  });
  return <primitive object={reflector} position={pos} rotation-y={rotY} />;
});
