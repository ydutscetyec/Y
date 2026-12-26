"use client";

import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { lineKey } from "@/lib/catalog/line-key";
import type { DesignConfig } from "@/lib/geometry/types";

export interface CartLine { productSlug: string; variantKey: string | null; design: DesignConfig; quantity: number }
export const keyOf = (l: CartLine) => lineKey(l.productSlug, l.variantKey, l.design);

interface CartState {
  lines: CartLine[];
  open: boolean;
  setOpen: (open: boolean) => void;
  add: (line: CartLine) => void;
  replace: (oldKey: string, line: CartLine) => void;
  setQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  load: (lines: CartLine[]) => void;
}

function merged(lines: CartLine[], line: CartLine): CartLine[] {
  const k = keyOf(line);
  const i = lines.findIndex((l) => keyOf(l) === k);
  return i < 0 ? [...lines, line] : lines.map((l, n) => (n === i ? { ...l, quantity: l.quantity + line.quantity } : l));
}

/** Holds designs and quantities only. Prices always come from the catalogue. */
export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      open: false,
      setOpen: (open) => set({ open }),
      add: (line) => set((s) => ({ lines: merged(s.lines, line) })),
      replace: (oldKey, line) =>
        set((s) => {
          const at = s.lines.findIndex((l) => keyOf(l) === oldKey);
          if (at < 0) return { lines: merged(s.lines, line) };
          const rest = s.lines.filter((_, i) => i !== at);
          if (rest.some((l) => keyOf(l) === keyOf(line))) return { lines: merged(rest, line) };
          return { lines: s.lines.map((l, i) => (i === at ? line : l)) };
        }),
      setQuantity: (key, quantity) => set((s) => ({ lines: s.lines.map((l) => (keyOf(l) === key ? { ...l, quantity } : l)) })),
      remove: (key) => set((s) => ({ lines: s.lines.filter((l) => keyOf(l) !== key) })),
      load: (lines) => set({ lines }),
    }),
    { name: "yt-cart", version: 1, partialize: (s) => ({ lines: s.lines }) },
  ),
);

const noop = () => () => {};
/** False on the server and during hydration, so markup matches before the saved cart appears. */
export const useMounted = () => useSyncExternalStore(noop, () => true, () => false);

const draftKey = (slug: string) => `yt-draft-${slug}`;
/** The design being worked on survives a refresh or a trip through sign in. */
export const draft = {
  save(slug: string, value: { design: DesignConfig; variantKey: string | null; quantity: number }) {
    try { localStorage.setItem(draftKey(slug), JSON.stringify(value)); } catch { /* storage full or blocked */ }
  },
  read(slug: string): { design: DesignConfig; variantKey: string | null; quantity: number } | null {
    try { return JSON.parse(localStorage.getItem(draftKey(slug)) ?? "null"); } catch { return null; }
  },
  clear(slug: string) {
    try { localStorage.removeItem(draftKey(slug)); } catch { /* same */ }
  },
};
