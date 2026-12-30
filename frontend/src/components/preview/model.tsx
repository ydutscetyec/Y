"use client";

import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { params } from "@/lib/geometry";
import type { BuiltDesign, HardwareRole, Role } from "@/lib/geometry/types";
import { filament, hardware } from "./materials";
import { toGeometry } from "./three-geometry";

export type HexMap = Partial<Record<Role, string>>;

interface Props {
  design: BuiltDesign;
  colors: HexMap;
  showRing?: boolean;
  /** 0 assembled, 1 pulled apart along Z */
  explode?: number;
  onPress?: (key: number) => void;
  onRelease?: (key: number) => void;
}

function Part({ geometry, role, color }: { geometry: THREE.BufferGeometry; role: Role | HardwareRole; color?: string }) {
  const material = useMemo(() => (role === "switch" ? hardware.switch() : filament(color ?? "#cccccc")), [role]); // eslint-disable-line react-hooks/exhaustive-deps
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    if (!color || role === "switch") return;
    (material as THREE.MeshPhysicalMaterial).color.set(color);
    // the canvas only draws on demand, and it can't see a change made directly on a material
    invalidate();
  }, [color, material, role, invalidate]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

/** The ring passes through the hole, tilted so it clears the plate the way a real one hangs. */
function SplitRing({ design }: { design: BuiltDesign }) {
  const { hole, z, dir } = design.ring;
  const { outer_r, wire_r } = params.ring;
  const material = useMemo(() => hardware.ring(), []);
  const r = outer_r - wire_r;
  const tilt = (64 * Math.PI) / 180;
  const along = Math.atan2(dir[1], dir[0]);
  return (
    <group position={[hole[0], hole[1], z]} rotation={[0, 0, along]}>
      <group rotation={[tilt, 0, 0]} position={[r, 0, 0]}>
        {[-0.5, 0.5].map((o) => (
          <mesh key={o} position={[0, 0, o * wire_r]} material={material} castShadow>
            <torusGeometry args={[r, wire_r * 0.62, 14, 96]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function Key({ children, travel, index, onPress, onRelease }: { children: React.ReactNode; travel: number; index: number; onPress?: (k: number) => void; onRelease?: (k: number) => void }) {
  const ref = useRef<THREE.Group>(null);
  const down = useRef(false);
  // the view only draws when asked, and a finger that lies still asks for nothing
  const invalidate = useThree((s) => s.invalidate);
  useFrame((state, dt) => {
    const g = ref.current;
    if (!g) return;
    const target = down.current ? -travel : 0;
    if (Math.abs(g.position.z - target) < 0.01) return;
    g.position.z = THREE.MathUtils.damp(g.position.z, target, down.current ? 38 : 24, dt);
    state.gl.shadowMap.needsUpdate = true;
    state.invalidate();
  });
  if (!onPress) return <group>{children}</group>;
  const press = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    down.current = true;
    invalidate();
    onPress(index);
    const up = () => {
      if (down.current) onRelease?.(index);
      down.current = false;
      invalidate();
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  return (
    <group
      ref={ref}
      onPointerDown={press}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "")}
    >
      {children}
    </group>
  );
}

/** One product in its own millimetre space, face up along +Z, centred on X and Y. */
export function DesignModel({ design, colors, showRing = false, explode = 0, onPress, onRelease }: Props) {
  const { fixed, keys } = useMemo(() => {
    const pick = (role: Role | HardwareRole, key?: number) => design.solids.filter((s) => s.role === role && s.key === key);
    const roles = [...new Set(design.solids.filter((s) => s.key === undefined).map((s) => s.role))];
    const indices = [...new Set(design.solids.flatMap((s) => (s.key === undefined ? [] : [s.key])))];
    return {
      fixed: roles.map((role) => ({ role, geometry: toGeometry(pick(role)) })),
      keys: indices.map((i) => ({
        index: i,
        parts: (["button", "legend"] as const).flatMap((role) => {
          const s = pick(role, i);
          return s.length ? [{ role, geometry: toGeometry(s) }] : [];
        }),
      })),
    };
  }, [design]);
  useEffect(() => () => [...fixed, ...keys.flatMap((k) => k.parts)].forEach((p) => p.geometry.dispose()), [fixed, keys]);

  const lift = { plate: 0, body: 0, switch: 9, letters: 12, button: 20, legend: 20, cap: 0, heart: 0, ring: 0 } as const;
  return (
    <group>
      {fixed.map(({ role, geometry }) => (
        <group key={role} position={[0, 0, lift[role] * explode]}>
          <Part geometry={geometry} role={role} color={colors[role as Role]} />
        </group>
      ))}
      {keys.map((k) => (
        <Key key={k.index} index={k.index} travel={design.travel} onPress={onPress} onRelease={onRelease}>
          {k.parts.map(({ role, geometry }) => (
            <group key={role} position={[0, 0, lift[role] * explode]}>
              <Part geometry={geometry} role={role} color={colors[role]} />
            </group>
          ))}
        </Key>
      ))}
      {showRing && <SplitRing design={design} />}
    </group>
  );
}
