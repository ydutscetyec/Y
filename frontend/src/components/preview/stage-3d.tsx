"use client";

import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { params } from "@/lib/geometry";
import type { BuiltDesign } from "@/lib/geometry/types";
import { StudioLighting } from "./lighting";
import { DesignModel, type HexMap } from "./model";

export type View = "angle" | "front" | "side" | "back";
const VIEWS: Record<View, [number, number, number]> = {
  angle: [-0.26, 0.8, 0.66],
  front: [0, 1, 0.002],
  side: [0, 0.16, 1],
  back: [0, -1, 0.002],
};

/** Frames the whole product for a view and glides there. Any drag hands control back to the visitor. */
function Rig({ design, view, nonce, ring }: { design: BuiltDesign; view: View; nonce: number; ring: boolean }) {
  const { camera, size, invalidate, controls } = useThree();
  const goal = useRef<{ pos: THREE.Vector3; look: THREE.Vector3 } | null>(null);
  const first = useRef(true);
  const reach = ring ? params.ring.outer_r * 2 - 3 : 0;
  const { bounds: b } = design;
  const [dx, dy] = design.ring.dir;

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const h = design.size[2], minX = b.minX + Math.min(0, dx) * reach, maxX = b.maxX;
    const minZ = -b.maxY - Math.max(0, dy) * reach, maxZ = -b.minY;
    const look = new THREE.Vector3((minX + maxX) / 2, design.size[2] / 2, (minZ + maxZ) / 2);
    const dir = new THREE.Vector3(...VIEWS[view]);
    // a ring tab on the far side would hide behind a thick body: look from higher up
    if (view === "angle" && dy > 0 && h > 20) dir.y = 1.5;
    dir.normalize();
    const vHalf = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const w = maxX - minX, d = Math.max(maxZ - minZ, view === "side" ? 0 : 10);
    const tall = Math.abs(dir.y) * d + Math.sqrt(1 - dir.y * dir.y) * h;
    const dist = Math.max(w / 2 / (vHalf * (size.width / size.height)), tall / 2 / vHalf, 26) * 1.2 + (tall + h) / 3;
    goal.current = { pos: look.clone().addScaledVector(dir, dist), look };
    if (first.current) {
      first.current = false;
      cam.position.copy(goal.current.pos);
      cam.lookAt(look);
      (controls as unknown as { target?: THREE.Vector3 } | null)?.target?.copy(look);
    }
    invalidate();
    // re-frame when the outline changes size, not when only a color does
  }, [view, nonce, size.width, size.height, b.minX, b.maxX, b.minY, b.maxY, reach, controls]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = controls as unknown as THREE.EventDispatcher<{ start: object }> | null;
    const stop = () => (goal.current = null);
    c?.addEventListener("start", stop);
    return () => c?.removeEventListener("start", stop);
  }, [controls]);

  useFrame((_, dt) => {
    const g = goal.current, c = controls as unknown as { target: THREE.Vector3; update: () => void } | null;
    if (!g || !c) return;
    const k = 1 - Math.exp(-7 * Math.min(dt, 0.05));
    // swing around the product instead of cutting through it
    const from = camera.position.clone().sub(c.target), to = g.pos.clone().sub(g.look);
    c.target.lerp(g.look, k);
    const a = new THREE.Spherical().setFromVector3(from), z = new THREE.Spherical().setFromVector3(to);
    let turn = z.theta - a.theta;
    if (Math.sin(a.phi) < 0.02 || Math.sin(z.phi) < 0.02) turn = Math.sin(a.phi) < 0.02 ? turn : 0;
    else turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const s = new THREE.Spherical(a.radius + (z.radius - a.radius) * k, a.phi + (z.phi - a.phi) * k, a.theta + turn * k);
    s.makeSafe();
    camera.position.setFromSpherical(s).add(c.target);
    c.update();
    if (Math.abs(z.phi - s.phi) < 0.002 && Math.abs(z.radius - s.radius) < 0.05 && c.target.distanceTo(g.look) < 0.05 && Math.abs(turn) < 0.003) goal.current = null;
    else invalidate();
  });
  return null;
}

/**
 * Shadows are drawn when the product changes, not on every frame. Turning the camera doesn't
 * move them, and redrawing the shadow map twice a frame was most of the work on a phone.
 * A key being pressed asks for its own update (Key in model.tsx).
 */
function StillShadows({ design, ring }: { design: BuiltDesign; ring: boolean }) {
  const { gl, invalidate } = useThree();
  useLayoutEffect(() => { gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true; invalidate(); }, [gl, design, ring, invalidate]);
  return null;
}

export default function Stage3D({ design, colors, showRing, view, nonce, onPress, onRelease, onLost, label, zoom = true }: {
  design: BuiltDesign; colors: HexMap; showRing: boolean; view: View; nonce: number; onPress?: (key: number) => void;
  onRelease?: (key: number) => void; onLost?: () => void; label: string; zoom?: boolean;
}) {
  // closing the canvas also "loses" its context; only a loss while on screen is a crash
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const small = useMemo(() => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches, []);
  return (
    <Canvas
      shadows="percentage"
      frameloop="demand"
      dpr={small ? [1, 1.75] : [1, 2]}
      camera={{ fov: 28, near: 1, far: 3000, position: [-60, 180, 150] }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.toneMappingExposure = 0.98;
        gl.domElement.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (alive.current) onLost?.(); });
      }}
      aria-label={label}
      role="img"
      style={{ touchAction: zoom ? "none" : "pan-y" }}
    >
      <StudioLighting />
      <StillShadows design={design} ring={showRing} />
      <group rotation={[-Math.PI / 2, 0, 0]}>
        <DesignModel design={design} colors={colors} showRing={showRing} onPress={onPress} onRelease={onRelease} />
      </group>
      {/* "frames" counts from the last time the product or a color changed */}
      <ContactShadows frames={2} position={[0, -0.05, 0]} scale={320} blur={1.8} far={36} opacity={0.4} resolution={small ? 256 : 512} color="#081b49" />
      <OrbitControls makeDefault enablePan={false} enableZoom={zoom} minDistance={45} maxDistance={900} dampingFactor={0.12} rotateSpeed={0.8} />
      <Rig design={design} view={view} nonce={nonce} ring={showRing} />
    </Canvas>
  );
}
