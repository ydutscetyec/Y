import { describe, expect, it } from "vitest";
import { rebase, sameLines } from "./rebase";
import type { CartLine } from "./store";

const line = (text: string, quantity = 1): CartLine => ({ productSlug: "clicker", variantKey: "standard", quantity, design: { generator: "clicker", text, font: "fredoka-one", colors: {}, accessory: "none" } });
const show = (l: CartLine[]) => l.map((x) => `${x.design.text}${x.quantity}`).join(" ");

describe("cart sync", () => {
  it("keeps what was added while the saved cart was loading", () => expect(show(rebase([], [line("A")], []))).toBe("A1"));
  it("keeps it next to what another device added", () => expect(show(rebase([line("A")], [line("A"), line("B")], [line("A"), line("C")]))).toBe("A1 C1 B1"));
  it("doesn't bring back what was removed here", () => expect(show(rebase([line("A"), line("B")], [line("B")], [line("A"), line("B")]))).toBe("B1"));
  it("doesn't bring back what was removed or ordered elsewhere", () => expect(show(rebase([line("A")], [line("A")], []))).toBe(""));
  it("keeps a quantity changed here", () => expect(show(rebase([line("A", 1)], [line("A", 4)], [line("A", 1)]))).toBe("A4"));
  it("takes a quantity changed elsewhere", () => expect(show(rebase([line("A", 1)], [line("A", 1)], [line("A", 3)]))).toBe("A3"));
  it("folds a visitor's cart in once", () => expect(show(rebase([line("A")], [line("A")], [line("A"), line("Z")]))).toBe("A1 Z1"));
  it("sees when nothing has to be saved", () => { expect(sameLines([line("A")], [line("A")])).toBe(true); expect(sameLines([line("A", 2)], [line("A")])).toBe(false); });
});
