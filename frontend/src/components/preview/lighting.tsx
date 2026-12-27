"use client";

import { Environment, Lightformer } from "@react-three/drei";
import { memo } from "react";

/**
 * A small photo studio built from light cards, so nothing is downloaded.
 *
 * memo matters here: <Environment> photographs the light cards again, in six directions,
 * whenever it re-renders. Without it every color press and every typed letter paid for that.
 */
export const StudioLighting = memo(function StudioLighting({ shadows = true, intensity = 1 }: { shadows?: boolean; intensity?: number }) {
  return (
    <>
      <ambientLight intensity={0.35 * intensity} />
      <directionalLight
        position={[-60, 130, 70]} intensity={2.1 * intensity} castShadow={shadows}
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.12} shadow-radius={5}
        shadow-camera-left={-130} shadow-camera-right={130} shadow-camera-top={130} shadow-camera-bottom={-130} shadow-camera-near={1} shadow-camera-far={400}
      />
      <Environment resolution={256} frames={1} environmentIntensity={0.62 * intensity}>
        <color attach="background" args={["#8f99ad"]} />
        <Lightformer form="rect" intensity={5} position={[0, 6, 1]} rotation={[-Math.PI / 2, 0, 0]} scale={[9, 5, 1]} />
        <Lightformer form="rect" intensity={2.6} position={[-6, 2, 2]} rotation={[0, Math.PI / 2, 0]} scale={[6, 3, 1]} />
        <Lightformer form="rect" intensity={1.8} position={[6, 1, -2]} rotation={[0, -Math.PI / 2, 0]} scale={[5, 2, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[0, 1, 7]} rotation={[0, Math.PI, 0]} scale={[8, 2, 1]} />
      </Environment>
    </>
  );
});
