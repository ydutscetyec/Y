import { describe, expect, it } from "vitest";
import { area, bounds } from "./clip";
import { legendShape, slotCentres } from "./clicker";
import parity from "./data/parity.json";
import { cleanText, getFont } from "./font";
import { buildDesign, DesignError } from "./index";
import { keychainLayout } from "./keychain";

/** Browser preview versus the Python generator that makes the STL. 0.02 mm is a twentieth of the nozzle. */
const TOL = 0.02;
const font = getFont("fredoka-one");
const near = (a: number, b: number, tol = TOL) => expect(Math.abs(a - b), `${a} vs ${b}`).toBeLessThanOrEqual(tol);

describe("browser layout matches the production generator", () => {
  it.each(parity.keychains)("keychain $text", (ref) => {
    const lay = keychainLayout(cleanText(ref.text, font), font);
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

  it.each(parity.legends)("keycap legend $char", ({ char, bounds: ref }) => {
    const b = bounds(legendShape(char, font));
    [b.minX, b.minY, b.maxX, b.maxY].forEach((v, i) => near(v, ref[i]));
  });

  it.each(parity.slots)("name clicker with $n keys", ({ n, length, xs }) => {
    const s = slotCentres(n);
    near(s.length, length);
    s.xs.forEach((x, i) => near(x, xs[i]));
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
    ["name-clicker", "ABCDEFGHIJK", "too_long"],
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
