import type { Product } from "./types";

export interface Photo { url: string; alt: string; variant?: string }

/** Products that ship with a render, shown until a photo is uploaded. */
const RENDERED = new Set([
  "customized-name-keychain", "clicker", "customized-name-clicker",
  "coffee-cups-clicker", "matcha-whisk-clicker", "ghost-clicker", "bee-clicker", "dumpling-clicker",
]);

export function photosOf(p: Pick<Product, "slug" | "name" | "images">): Photo[] {
  if (p.images.length) return p.images;
  return RENDERED.has(p.slug) ? [{ url: `/renders/card-${p.slug}.webp`, alt: `${p.name}, 3D render` }] : [];
}

/** The chosen version's own photo if it has one, otherwise the main photo. */
export function photoFor(p: Pick<Product, "slug" | "name" | "images">, variantKey?: string | null): Photo | null {
  const all = photosOf(p);
  return all.find((x) => x.variant && x.variant === variantKey) ?? all.find((x) => !x.variant) ?? all[0] ?? null;
}
