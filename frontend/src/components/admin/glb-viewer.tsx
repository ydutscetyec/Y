"use client";

import { Bounds, OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useEffect, useState } from "react";
import * as THREE from "three";
import { StudioLighting } from "@/components/preview/lighting";

function Model({ url }: { url: string }) {
  const { scene } = useGLTF(url, false, false);
  return <primitive object={scene} scale={1000} />;
}

/** Loads the generator's own GLB, so what you inspect is the mesh that will be printed. */
export default function GlbViewer({ src }: { src: string }) {
  const [url, setUrl] = useState<string | null>(null), [error, setError] = useState(false);
  useEffect(() => {
    let made = "";
    fetch(src).then((r) => (r.ok ? r.blob() : Promise.reject())).then((b) => setUrl((made = URL.createObjectURL(b)))).catch(() => setError(true));
    return () => { if (made) { useGLTF.clear(made); URL.revokeObjectURL(made); } };
  }, [src]);
  if (error) return <p className="p-8 text-center text-muted">The model couldn&apos;t be loaded. Generate it again.</p>;
  return (
    <div className="h-[60vh] bg-soft">
      {url && (
        <Canvas camera={{ fov: 28, position: [-60, 150, 150], near: 1, far: 3000 }} dpr={[1, 2]} frameloop="demand" onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; }}>
          <StudioLighting shadows={false} />
          <Suspense fallback={null}><Bounds fit clip margin={1.25}><Model url={url} /></Bounds></Suspense>
          <OrbitControls makeDefault />
        </Canvas>
      )}
    </div>
  );
}
