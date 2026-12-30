import { describe, expect, it } from "vitest";
import { area, bounds } from "./clip";
import { alphabet, clickerLayout, letterShape, maxKeys, PARTS } from "./clicker";
import holderData from "./data/holder.json";
import { holderLayout, type HolderTop } from "./holder";
import params from "./data/params.json";
import parity from "./data/parity.json";
import { cleanText, fontOptions, getFont } from "./font";
import { buildDesign, DesignError } from "./index";
import { keychainLayout } from "./keychain";

/** Browser preview versus the Python generator that makes the STL. 0.02 mm is a twentieth of the nozzle. */
const TOL = 0.02;
const near = (a: number, b: number, tol = TOL) => expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(tol);

describe("browser layout matches the production generator", () => {
  it.each(parity.keychains)("keychain $text in $font", (ref) => {
    const f = getFont(ref.font);
    const lay = keychainLayout(cleanText(ref.text, f), f);
    lay.size.forEach((v, i) => near(v, ref.size[i]));
    lay.hole.forEach((v, i) => near(v, ref.hole[i]));
    expect(lay.letters).toHaveLength(ref.letters.length);
    lay.letters.forEach((l, i) => {
      const b = bounds(l);
      [b.minX, b.minY, b.maxX, b.maxY].forEach((v, k) => near(v, ref.letters[i][k]));
    });
    near(area(lay.plate) / ref.area, 1, 0.001);
    near(area(lay.pockets) / ref.pocketArea, 1, 0.001);
  });

  it.each(parity.clickers)("clicker with $n keys", (ref) => {
    const lay = clickerLayout(ref.n);
    near(lay.length, ref.length);
    near(lay.height, ref.height);
    near(lay.seatZ, ref.seatZ);
    near(lay.minX, ref.bounds[0]);
    near(lay.maxX, ref.bounds[1]);
    lay.hole.forEach((v, i) => near(v, ref.hole[i]));
    expect(lay.xs).toHaveLength(ref.xs.length);
    lay.xs.forEach((x, i) => near(x, ref.xs[i]));
  });

  it.each(parity.holders)("holder $top, $text in $font", (ref) => {
    const f = getFont(ref.font), lay = holderLayout(cleanText(ref.text, f), f, ref.top as HolderTop, ref.flower), b = bounds(lay.name);
    near(lay.length, ref.length);
    near(lay.cap, ref.cap);
    expect(lay.name).toHaveLength(ref.pieces);
    expect(lay.name.reduce((n, q) => n + q.holes.length, 0)).toBe(ref.holes);
    [b.minX, b.minY, b.maxX, b.maxY].forEach((v, i) => expect(Math.abs(v - ref.bounds[i]), `edge ${i}`).toBeLessThan(0.05));
    expect(Math.abs(area(lay.name) / ref.area - 1)).toBeLessThan(0.01);
  });

  it("agrees with the service on how many keys fit the bed", () => {
    expect(maxKeys()).toBe(parity.maxKeys);
  });
});

describe("clicker parts come from the shop's CAD", () => {
  it("has a keycap for every letter and nothing else", () => {
    expect(alphabet).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  });

  // Measured off assets/cad: I is the narrowest letter and W the widest, so if the
  // outlines were ever swapped or rescaled these would move.
  it.each([
    ["I", 2.779, 12.894],
    ["W", 15.412, 12.927],
    ["O", 12.868, 13.153],
  ])("letter %s is %s mm wide", (ch, w, h) => {
    const b = bounds(letterShape(ch));
    near(b.maxX - b.minX, w);
    near(b.maxY - b.minY, h);
  });

  it.each(Object.entries(parity.legends))("draws %s letters the way the print file does", (font, letters) => {
    for (const [ch, ref] of Object.entries(letters)) {
      const shape = letterShape(ch, font), b = bounds(shape);
      expect(shape, `${ch} is one piece`).toHaveLength(1);
      expect(shape[0].holes, `${ch} holes`).toHaveLength(ref.holes);
      [b.minX, b.minY, b.maxX, b.maxY].forEach((v, i) => expect(Math.abs(v - ref.bounds[i]), `${ch} edge ${i}`).toBeLessThan(0.05));
      expect(Math.abs(area(shape) / ref.area - 1), `${ch} area`).toBeLessThan(0.02);
    }
  });

  it("leaves the default letters as the shop's CAD", () => {
    for (const ch of alphabet) expect(letterShape(ch, "fredoka-one")).toEqual(letterShape(ch));
    expect(letterShape("A", "lobster")).not.toEqual(letterShape("A"));
  });

  it.each(fontOptions.filter((f) => f.keycaps).map((f) => f.key))("keeps every %s letter on the keycap's top face", (font) => {
    const face = bounds([{ outer: PARTS.keycap.top_outline, holes: [] }]);
    for (const ch of alphabet) {
      const b = bounds(letterShape(ch, font));
      expect(b.minX, `${ch} overhangs the left edge`).toBeGreaterThan(face.minX);
      expect(b.maxX, `${ch} overhangs the right edge`).toBeLessThan(face.maxX);
      expect(b.minY, `${ch} overhangs the bottom edge`).toBeGreaterThan(face.minY);
      expect(b.maxY, `${ch} overhangs the top edge`).toBeLessThan(face.maxY);
    }
  });
});

describe("every part of a design reaches the 3-D scene", () => {
  // The renderer puts keyed solids inside a pressable key and only draws a button
  // and its legend there. Anything else given a key is dropped from the scene, which
  // is how the switch once vanished and left an empty socket when a key went down.
  it.each([
    ["name-keychain", 0],
    ["clicker", 2],
    ["name-clicker", 4],
  ] as const)("%s keys only hold a button and its legend", (generator, pressable) => {
    const { solids } = buildDesign({ generator, text: "AB", font: "fredoka-one" });
    const keyed = solids.filter((s) => s.key !== undefined);
    expect(keyed).toHaveLength(pressable);
    for (const s of keyed) expect(["button", "legend"]).toContain(s.role);
  });

  it("sets the letters into the caps, standing a little above the face", () => {
    const { solids } = buildDesign({ generator: "name-clicker", text: "AB", font: "lobster" });
    const cap = solids.find((s) => s.role === "button" && s.kind === "part")!, face = (cap as { at: number[] }).at[2] + 7;
    for (const s of solids.filter((s) => s.role === "legend")) {
      if (s.kind !== "extrude") throw new Error("a letter is an extrusion");
      expect(s.z1 - face).toBeCloseTo(params.legend.raise, 6);
      expect(face - s.z0).toBeCloseTo(params.legend.depth, 6);
    }
  });

  it("draws every holder part, and a heart only on the heart top", () => {
    const roles = (top: string) => new Set(buildDesign({ generator: "roll-on-holder", text: "Rol", font: "caveat", choices: { top, flower: "none" } }).solids.map((s) => s.role));
    expect(roles("heart")).toEqual(new Set(["body", "cap", "heart", "letters"]));
    expect(roles("side")).toEqual(new Set(["body", "cap", "letters"]));
  });

  it("doesn't mix up holders that differ only in their top or flower", () => {
    const n = (choices: Record<string, string>) => { const d = buildDesign({ generator: "roll-on-holder", text: "Rol", font: "caveat", choices }); return [d.size[0], d.flat.at(-1)!.d.length]; };
    expect(n({ top: "heart", flower: "none" })).not.toEqual(n({ top: "side", flower: "none" }));
    expect(n({ top: "heart", flower: "none" })[1]).toBeLessThan(n({ top: "heart", flower: "flower" })[1]);
    expect(n({ top: "heart", flower: "none" })[0]).toBeCloseTo(holderData.heart.top, 3);
  });

  it("keeps the switch in place while the cap travels", () => {
    const { solids } = buildDesign({ generator: "name-clicker", text: "AB", font: "fredoka-one" });
    const switches = solids.filter((s) => s.role === "switch");
    expect(switches).toHaveLength(2);
    for (const s of switches) expect(s.key).toBeUndefined();
  });
});

describe("designs the generator would refuse are refused in the browser", () => {
  const cases = [
    ["name-keychain", "", "empty_text"],
    ["name-keychain", "...", "empty_text"],
    ["name-keychain", "Мария", "unsupported_character"],
    ["name-keychain", "Bernadette Christopher", "too_long"],
    ["name-clicker", "JO SE", "unsupported_character"],
    ["name-clicker", "A-B", "unsupported_character"],
    ["name-clicker", "ROL7", "unsupported_character"],
    ["name-clicker", "ABCDEFGHIJK", "too_long"],
    ["roll-on-holder", "...", "empty_text"],
    ["roll-on-holder", "Christopher John", "too_long"],
  ] as const;
  it.each(cases)("%s %j", (generator, text, code) => {
    try {
      buildDesign({ generator, text, font: "fredoka-one" });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(DesignError);
      expect((e as DesignError).code).toBe(code);
    }
  });
});

it("rebuilds a name fast enough to follow typing", () => {
  const t = performance.now();
  for (const text of ["Mik", "Mika", "Mikae", "Mikael", "Mikaela"]) buildDesign({ generator: "name-keychain", text, font: "fredoka-one" });
  expect((performance.now() - t) / 5).toBeLessThan(120);
});
