import { describe, expect, it } from "vitest";
import { checkDesign, defaultDesign, lineKey } from "./design";
import { depositFor, priceOf, textCharge } from "./pricing";
import { starterCatalog } from "./starter";

const cat = starterCatalog();
const [keychain, clicker, nameClicker] = cat.products;
const s = { depositPercent: 50, minimumOnlineAmount: 100 };

describe("pricing", () => {
  it("matches the worked example in the brief: (100 + 20) x 2 = 240", () => {
    const p = { ...keychain, basePrice: 10000, options: keychain.options.map((o) => (o.kind === "text" ? { ...o, config: { ...o.config, charge: { mode: "tiers" as const, tiers: [{ upTo: 15, amount: 2000 }] } } } : o)) };
    expect(priceOf(p, defaultDesign(p)).unit * 2).toBe(24000);
  });
  it("charges by name length", () => {
    const at = (text: string) => priceOf(keychain, { ...defaultDesign(keychain), text }).unit;
    expect([at("Mika"), at("Bernard"), at("Christopher")]).toEqual([3500, 4000, 5000]);
  });
  it("charges P40 for the first key and P35 for each one after", () => {
    const at = (text: string) => priceOf(nameClicker, { ...defaultDesign(nameClicker), text }).unit;
    expect([at("A"), at("LEO"), at("JOSHUA")]).toEqual([4000, 11000, 21500]);
  });
  it("charges nothing for a blank clicker", () => expect(textCharge({ mode: "tiers", tiers: [{ upTo: 1, amount: 500 }] }, 0)).toBe(0));
});

describe("deposit", () => {
  it("matches the brief: 50% of 500 is 250", () => expect(depositFor(50000, s)).toEqual({ due: 25000, balance: 25000 }));
  it("rounds up to a whole peso", () => expect(depositFor(3500, s)).toEqual({ due: 1800, balance: 1700 }));
  it("never exceeds the total", () => expect(depositFor(3500, { depositPercent: 1, minimumOnlineAmount: 10000 })).toEqual({ due: 3500, balance: 0 }));
});

describe("design checks", () => {
  const ok = defaultDesign(keychain);
  it("accepts every product default and preset", () => {
    for (const p of cat.products)
      for (const preset of [undefined, ...p.presets]) expect(checkDesign(p, defaultDesign(p, preset), cat.colors).issues).toEqual([]);
  });
  it("rejects unavailable colors", () => {
    const colors = cat.colors.map((c) => (c.slug === "white" ? { ...c, isAvailable: false } : c));
    expect(checkDesign(keychain, ok, colors).issues[0].message).toMatch(/White is out of stock/);
  });
  it("rejects unknown colors, fonts and accessories", () => {
    const bad = checkDesign(keychain, { ...ok, font: "comic", accessory: "gold", colors: { letters: "neon", plate: "white" } }, cat.colors);
    expect(bad.issues.map((i) => i.field).sort()).toEqual(["accessory", "color", "font"]);
  });
  it("drops keys the product does not have", () => {
    const dirty = { ...ok, price: 1, colors: { ...ok.colors, body: "red" } } as typeof ok;
    expect(checkDesign(keychain, dirty, cat.colors).design).toEqual(ok);
  });
  it("uppercases keys and ignores the legend color on a blank one", () => {
    expect(checkDesign(clicker, { ...defaultDesign(clicker), text: "r" }, cat.colors).design.text).toBe("R");
    expect(checkDesign(clicker, { ...defaultDesign(clicker), text: "" }, cat.colors).design.colors.legend).toBeUndefined();
  });
  it("keeps different configurations on separate cart lines", () => {
    const a = lineKey("k", "standard", ok);
    expect(lineKey("k", "standard", { ...ok, colors: { plate: ok.colors.plate, letters: ok.colors.letters } })).toBe(a);
    expect(lineKey("k", "standard", { ...ok, colors: { ...ok.colors, letters: "red" } })).not.toBe(a);
  });
});
