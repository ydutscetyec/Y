"use client";

import { ContactShadows, OrthographicCamera, PerspectiveCamera } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useState } from "react";
import * as THREE from "three";
import { StudioLighting } from "@/components/preview/lighting";
import { DesignModel, type HexMap } from "@/components/preview/model";
import { starterCatalog } from "@/lib/catalog/starter";
import { buildDesign, type GeneratorKey } from "@/lib/geometry";

interface Item { g: GeneratorKey; text: string; font?: string; choices?: Record<string, string>; c: Record<string, string>; at?: number[]; rot?: number[]; ring?: boolean; explode?: number; s?: number }
interface Scene { items: Item[]; cam: number[]; look?: number[]; fov?: number; ortho?: number; shadow?: number | false; float?: boolean }

const hex = Object.fromEntries(starterCatalog().colors.map((c) => [c.slug, c.hex]));

function Aim({ look, onReady }: { look: number[]; onReady: () => void }) {
  const { camera, gl, scene } = useThree();
  useEffect(() => {
    camera.lookAt(new THREE.Vector3(...look));
    camera.updateProjectionMatrix();
    const t = setTimeout(() => { gl.render(scene, camera); onReady(); }, 900);
    return () => clearTimeout(t);
  });
  return null;
}

export function RenderLab() {
  const [scene, setScene] = useState<Scene | null>(null);
  useEffect(() => {
    const set = (s: Scene) => { document.body.dataset.ready = ""; setScene(s); };
    (window as unknown as { shoot: typeof set }).shoot = set;
  }, []);
  if (!scene) return null;
  const look = scene.look ?? [0, 0, 0];
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 999 }}>
      <Canvas key={JSON.stringify(scene)} shadows="percentage" dpr={2} gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }} onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 0.98; }}>
        {scene.ortho
          ? <OrthographicCamera makeDefault position={scene.cam as never} zoom={scene.ortho} near={1} far={2000} />
          : <PerspectiveCamera makeDefault position={scene.cam as never} fov={scene.fov ?? 24} near={5} far={2000} />}
        <Aim look={look} onReady={() => (document.body.dataset.ready = "1")} />
        <StudioLighting />
        {scene.items.map((i, n) => {
          const d = buildDesign({ generator: i.g, text: i.text, font: i.font ?? "fredoka-one", choices: i.choices });
          const colors: HexMap = Object.fromEntries(Object.entries(i.c).map(([k, v]) => [k, hex[v] ?? v]));
          return (
            <group key={n} position={(i.at ?? [0, 0, 0]) as never} rotation={(i.rot ?? [0, 0, 0]) as never} scale={i.s ?? 1}>
              <group rotation={[-Math.PI / 2, 0, 0]}>
                <DesignModel design={d} colors={colors} showRing={i.ring ?? false} explode={i.explode} />
              </group>
            </group>
          );
        })}
        {scene.shadow !== false && <ContactShadows position={[0, scene.shadow ?? -0.02, 0]} scale={420} blur={1.6} far={40} opacity={0.42} resolution={1024} color="#081b49" frames={1} />}
      </Canvas>
    </div>
  );
}
