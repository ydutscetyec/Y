import { lineKey } from "@/lib/catalog/line-key";
import type { CartLine } from "./store";

const keyOf = (l: CartLine) => lineKey(l.productSlug, l.variantKey, l.design);
const find = (lines: CartLine[], key: string) => lines.find((l) => keyOf(l) === key);

/** Puts what changed here (from `base` to `mine`) on top of what the account has now. */
export function rebase(base: CartLine[], mine: CartLine[], theirs: CartLine[]): CartLine[] {
  const kept = theirs
    .filter((t) => find(mine, keyOf(t)) || !find(base, keyOf(t))) // removed here
    .map((t) => { const m = find(mine, keyOf(t)); return m && m.quantity !== find(base, keyOf(t))?.quantity ? { ...t, quantity: m.quantity } : t; });
  return [...kept, ...mine.filter((m) => !find(kept, keyOf(m)) && !find(base, keyOf(m)))]; // added here
}
export const sameLines = (a: CartLine[], b: CartLine[]) => a.length === b.length && a.every((l) => find(b, keyOf(l))?.quantity === l.quantity);
