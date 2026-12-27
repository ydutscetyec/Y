import type { FilamentColor } from "@/lib/catalog/types";
import type { DesignConfig, Role } from "@/lib/geometry/types";

const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function mix(hex: string, other: string, amount: number): string {
  const a = parse(hex), b = parse(other);
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * amount).toString(16).padStart(2, "0")).join("")}`;
}
export const darken = (hex: string, k: number) => mix(hex, "#0a0d18", k);
export const lighten = (hex: string, k: number) => mix(hex, "#ffffff", k);
export const isLight = (hex: string) => { const [r, g, b] = parse(hex); return r * 0.299 + g * 0.587 + b * 0.114 > 150; };

export function hexMap(colors: DesignConfig["colors"], table: Pick<FilamentColor, "slug" | "hex">[]): Partial<Record<Role, string>> & Record<string, string> {
  return Object.fromEntries(Object.entries(colors).map(([role, slug]) => [role, table.find((c) => c.slug === slug)?.hex ?? "#c4cbd8"]));
}
