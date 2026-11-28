"use client";

import { Environment, Lightformer, useGLTF } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

// The hero's front door (public/models/door.glb), drawn over the room photo. Animation tool: R3F's frame loop only.
// The closed door exactly fills the arch window (the leaf is 4 x 5, the window is 4:5).
// - Hovering eases it ajar, as if it's been left open for you.
// - `progress` (0 to 1, from the hero's scroll) swings it open into the room.
// - Clicking (or pressing Enter on the window) opens or closes it all the way.

const URL = "/models/door.glb";
const FOV = 30;
const DIST = 2.5 / Math.tan(THREE.MathUtils.degToRad(FOV / 2)); // the 5-unit-tall leaf fills the view
export type Progress = { current: number };
export type DoorInput = { hover: boolean; open: boolean };

function Door({ progress, input }: { progress: Progress; input: { current: DoorInput } }) {
  const { scene } = useGLTF(URL);
  const hinge = useRef<THREE.Group>(null);
  const model = useMemo(() => {
    const m = scene.clone(true);
    m.position.set(0, 0, 0);
    return m;
  }, [scene]);

  useFrame((state, dt) => {
    const g = hinge.current;
    if (!g) return;
    const { hover, open } = input.current;
    // a tiny breathing draft when closed, a crack when hovered, wide open with scroll or a click
    const draft = Math.sin(state.clock.elapsedTime * 1.3) * 0.012;
    const target = Math.max(open ? 1.75 : 0, progress.current * 1.75, hover ? 0.32 : 0) + draft;
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, target, open || progress.current > 0.02 ? 2.6 : 4, dt);
  });

  return (
    <group ref={hinge} position={[-2, -2.5, 0]}>
      <primitive object={model} />
    </group>
  );
}

// Keeps the camera framing the leaf exactly when the canvas resizes.
function Framing() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  useEffect(() => {
    camera.position.set(0, 0, DIST);
    camera.lookAt(0, 0, 0);
  }, [camera]);
  return null;
}

export default function DoorScene({ progress, input }: { progress: Progress; input: { current: DoorInput } }) {
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={box} className="h-full w-full">
      <Canvas
        dpr={[1, 1.75]}
        frameloop={visible ? "always" : "never"}
        camera={{ position: [0, 0, DIST], fov: FOV }}
        gl={{ antialias: true, alpha: true }}
        aria-hidden="true"
      >
        <ambientLight intensity={0.22} />
        <directionalLight position={[3, 4, 6]} intensity={1.3} color="#fff0d2" />
        <directionalLight position={[-4, -1, 3]} intensity={0.5} color="#cfe2ea" />
        <Environment resolution={128} frames={1}>
          <Lightformer form="rect" intensity={1.2} color="#ffe2a8" position={[2, 3, 5]} scale={[8, 4, 1]} />
          <Lightformer form="rect" intensity={0.8} color="#cfe2ea" position={[-6, 0, 2]} rotation-y={Math.PI / 2} scale={[6, 3, 1]} />
          <Lightformer form="ring" intensity={1.4} color="#fff6e0" position={[3, 2, 6]} scale={2} />
        </Environment>
        <Suspense fallback={null}>
          <Door progress={progress} input={input} />
        </Suspense>
        <Framing />
      </Canvas>
    </div>
  );
}

useGLTF.preload(URL);
