import { describe, expect, it } from "vitest";
import { checkDesign, defaultDesign, groupChoices, lineKey, shortLabel, showsRing, startingPrice } from "./design";
import { depositFor, priceOf, textCharge } from "./pricing";
import { starterCatalog } from "./starter";
import type { Product } from "./types";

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

describe("a product the shop added itself", () => {
  const p: Product = {
    ...clicker, slug: "panda", generator: "preset", basePrice: 12000, presets: [],
    variants: [{ key: "sleepy", name: "Sleepy", priceDelta: -1000 }, { key: "awake", name: "Awake", priceDelta: 1500 }, { key: "wink", name: "Winking", priceDelta: -5000, unavailable: true }],
    options: [
      { key: "ears", kind: "color", label: "Ears", config: { default: "white", choices: ["white", "red"] } },
      { key: "gift-box", kind: "accessory", label: "Gift box", config: { default: "none", choices: [{ key: "none", label: "No box", amount: 0 }, { key: "kraft", label: "Kraft box", amount: 2000 }, { key: "tin", label: "Tin", amount: 4000, unavailable: true }] } },
    ],
  };
  const issues = (over: object, variant: string | null = "awake") => checkDesign(p, { ...defaultDesign(p), ...over }, cat.colors, variant).issues.map((i) => i.message);
  it("adds the version and every choice to the price", () => expect(priceOf(p, { ...defaultDesign(p), choices: { "gift-box": "kraft" } }, "awake").unit).toBe(15500));
  it("starts at the cheapest version that is in stock", () => expect(startingPrice(p)).toBe(11000));
  it("starts with the first choice of every list", () => expect(defaultDesign(p).choices).toEqual({ "gift-box": "none" }));
  it("accepts what is offered", () => expect(issues({ choices: { "gift-box": "kraft" }, colors: { ears: "red" } })).toEqual([]));
  it("refuses what isn't", () => {
    expect(issues({ colors: { ears: "grape" } })).toEqual(["The ears doesn't come in Grape. Pick another color."]);
    expect(issues({ choices: { "gift-box": "gold" } })).toEqual(["Choose a gift box."]);
    expect(issues({ choices: { "gift-box": "tin" } })[0]).toContain("Tin is out of stock");
    expect(issues({}, "wink")[0]).toContain("Winking is out of stock");
  });
  it("keeps different choices on separate cart lines", () => {
    const d = defaultDesign(p);
    expect(lineKey("panda", "awake", d)).not.toBe(lineKey("panda", "awake", { ...d, choices: { "gift-box": "kraft" } }));
  });
});

describe("deposit", () => {
  it("matches the brief: 50% of 500 is 250", () => expect(depositFor(50000, s)).toEqual({ due: 25000, balance: 25000 }));
  it("rounds up to a whole peso", () => expect(depositFor(3500, s)).toEqual({ due: 1800, balance: 1700 }));
  it("never exceeds the total", () => expect(depositFor(3500, { depositPercent: 1, minimumOnlineAmount: 10000 })).toEqual({ due: 3500, balance: 0 }));
});

describe("design checks", () => {
  const ok = defaultDesign(keychain);
  const ringed: Product = { ...keychain, options: [...keychain.options, { key: "accessory", kind: "accessory", label: "Keychain ring", config: { default: "split-ring", choices: [{ key: "split-ring", label: "25 mm split ring", amount: 0 }, { key: "none", label: "No ring", amount: 0 }] } }] };
  it("accepts every product default and preset", () => {
    for (const p of cat.products)
      for (const preset of [undefined, ...p.presets]) expect(checkDesign(p, defaultDesign(p, preset), cat.colors).issues).toEqual([]);
  });
  it("rejects unavailable colors", () => {
    const colors = cat.colors.map((c) => (c.slug === "white" ? { ...c, isAvailable: false } : c));
    expect(checkDesign(keychain, ok, colors).issues[0].message).toMatch(/White is out of stock/);
  });
  it("rejects unknown colors, fonts and accessories", () => {
    const bad = checkDesign(ringed, { ...ok, font: "comic", accessory: "gold", colors: { letters: "neon", plate: "white" } }, cat.colors);
    expect(bad.issues.map((i) => i.field).sort()).toEqual(["accessory", "color", "font"]);
  });
  it("has no ring unless the product offers one", () => {
    const old = { ...ok, accessory: "split-ring" }; // a cart or saved design from when it did
    expect(showsRing(keychain, old)).toBe(false);
    expect(checkDesign(keychain, old, cat.colors)).toMatchObject({ issues: [], design: { accessory: "none" } });
    for (const x of keychain.presets) expect(defaultDesign(keychain, x).accessory).toBe("none");
    expect(defaultDesign(ringed).accessory).toBe("split-ring");
    expect([showsRing(ringed, old), showsRing(ringed, { accessory: "none" }), showsRing(undefined, old)]).toEqual([true, false, false]);
  });
  it("starts with a ring the shop still has, and draws only the one it has a model of", () => {
    const rings = [{ key: "silver", label: "Silver ring", amount: 0 }, { key: "red", label: "Clip, Red", group: "Clip", amount: 500 }, { key: "blue", label: "Clip, Blue", group: "Clip", amount: 500 }, { key: "none", label: "No ring", amount: 0 }];
    const p: Product = { ...keychain, options: [...keychain.options, { key: "accessory", kind: "accessory", label: "Keychain ring", config: { default: "silver", choices: rings } }] };
    for (const x of [undefined, ...p.presets]) expect(defaultDesign(p, x).accessory).toBe("silver"); // the presets still name the old ring
    expect(checkDesign(p, { ...ok, accessory: "split-ring" }, cat.colors).issues.map((i) => i.message)).toEqual(["Choose an available keychain ring."]);
    expect([showsRing(p, { accessory: "silver" }), showsRing(p, { accessory: "split-ring" })]).toEqual([false, false]);
    expect(groupChoices(rings).map((g) => [g.name, g.list.map(shortLabel)])).toEqual([["Silver ring", ["Silver ring"]], ["Clip", ["Red", "Blue"]], ["No ring", ["No ring"]]]);
    expect(priceOf(p, { ...ok, accessory: "blue" }).unit - priceOf(p, { ...ok, accessory: "none" }).unit).toBe(500);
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
