import * as THREE from "three";

/**
 * Semi-gloss PETG with visible print texture: 0.2 mm layer lines on walls and 0.42 mm
 * top-surface lines at 45 degrees. Lines fade out before they are finer than a pixel, so
 * they never shimmer when zoomed out.
 */
export function filament(hex: string, texture = true): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.46, clearcoat: 0.18, clearcoatRoughness: 0.45, sheen: 0 });
  if (!texture) return m;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMm; varying vec3 vNmm;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMm = position; vNmm = normal;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMm; varying vec3 vNmm;")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          float wall = 1.0 - smoothstep(0.3, 0.75, abs(vNmm.z));
          float layer = vMm.z / 0.2, road = (vMm.x + vMm.y) / (0.42 * 1.4142);
          float a = wall * (1.0 - smoothstep(0.25, 0.7, fwidth(layer))) * 0.20;
          float b = step(0.9, vNmm.z) * (1.0 - smoothstep(0.2, 0.6, fwidth(road))) * 0.045;
          vec3 zAxis = normalize((viewMatrix * vec4(vZ, 0.0)).xyz), dAxis = normalize((viewMatrix * vec4(vD, 0.0)).xyz);
          normal = normalize(normal + zAxis * sin(layer * 6.2832) * a + dAxis * sin(road * 6.2832) * b);
        }`,
      )
      .replace("varying vec3 vNmm;", "varying vec3 vNmm; varying vec3 vZ; varying vec3 vD;");
    s.vertexShader = s.vertexShader
      .replace("varying vec3 vNmm;", "varying vec3 vNmm; varying vec3 vZ; varying vec3 vD;")
      .replace("vNmm = normal;", "vNmm = normal; vZ = mat3(modelMatrix) * vec3(0.0, 0.0, 1.0); vD = mat3(modelMatrix) * vec3(0.7071, 0.7071, 0.0);");
  };
  m.customProgramCacheKey = () => "filament";
  return m;
}

export const hardware = {
  switch: () => new THREE.MeshPhysicalMaterial({ color: "#2b2f38", roughness: 0.35, clearcoat: 0.3 }),
  ring: () => new THREE.MeshStandardMaterial({ color: "#c9ced6", metalness: 1, roughness: 0.24 }),
};
