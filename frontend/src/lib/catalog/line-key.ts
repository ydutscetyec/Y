import type { DesignConfig } from "@/lib/geometry/types";

// kept apart from design.ts so the cart badge doesn't pull the geometry engine into every page
/** Same design, same line. Used to merge cart lines and nothing else. */
export function lineKey(productSlug: string, variant: string | null | undefined, d: DesignConfig): string {
  const colors = Object.entries(d.colors).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(",");
  // added only when there are some, so lines already in people's carts keep their key
  const choices = Object.entries(d.choices ?? {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join(",");
  return [productSlug, variant ?? "", d.font, d.accessory, colors, ...(choices ? [choices] : []), d.text].join("|");
}
