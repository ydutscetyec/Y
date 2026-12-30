import type { Product } from "./types";

export interface Photo { url: string; alt: string; variant?: string }

/** Products that ship with a render, shown until a photo is uploaded. */
const RENDERED = new Set([
  "customized-name-keychain", "clicker", "customized-name-clicker", "customized-roll-on-holder",
  "coffee-cups-clicker", "matcha-whisk-clicker", "ghost-clicker", "bee-clicker", "dumpling-clicker",
]);

export function photosOf(p: Pick<Product, "slug" | "name" | "images">): Photo[] {
  if (p.images.length) return p.images;
  return RENDERED.has(p.slug) ? [{ url: `/renders/card-${p.slug}.webp`, alt: `${p.name}, 3D render` }] : [];
}

/** Uploads come in two sizes, "…-l.webp" and "…-s.webp". Older ones have only the large one. */
export const thumbOf = (url: string) => url.replace(/(-[0-9a-f]{12})-l\.(webp|jpg|png)$/, "$1-s.$2");

/** The chosen version's own photo if it has one, otherwise the main photo. */
export function photoFor(p: Pick<Product, "slug" | "name" | "images">, variantKey?: string | null): Photo | null {
  const all = photosOf(p);
  return all.find((x) => x.variant && x.variant === variantKey) ?? all.find((x) => !x.variant) ?? all[0] ?? null;
}
