import { difference, offset, pathData, transform, union } from "./clip";
import { cleanText, getFont, glyph, P } from "./font";
import { maxLength } from "./keychain";
import partsData from "./data/parts.json";
import { DesignError, type BuiltDesign, type FlatLayer, type Poly, type Pt, type Ring, type Solid } from "./types";

/**
 * The clicker range is the shop's own CAD, imported by scripts/import_cad.py.
 * Nothing here is modelled: modules, the keyring tab and the keycap are instanced
 * meshes, and a letter is that CAD's outline, or the same letter in another of the
 * shop's fonts, set into the key. This file
 * only decides where the pieces go, and must match clicker_layout() in the Python
 * service — parity.test.ts checks that it does.
 */
interface PartsData {
  module: {
    size: [number, number, number]; pitch: number; plate_z: number; floor: number; well: number;
    outline: Ring; well_outline: Ring; pocket_outline: Ring;
  };
  tab: { hole: Pt; hole_z: [number, number]; reach: number; rim: number; outline: Ring };
  keycap: { size: [number, number, number]; top_z: number; base_outline: Ring; top_outline: Ring };
  letter: { thickness: number; z: number; shapes: Record<string, { outer: Ring; holes: Ring[] }[]> };
}

export const PARTS = partsData as unknown as PartsData;
const K = P.keycap;
const SW = P.switch;

export const alphabet = Object.keys(PARTS.letter.shapes).sort().join("");

const ring = (r: Ring): Poly => ({ outer: r, holes: [] });
const at = (polys: Poly[], [x, y]: Pt): Poly[] => transform(polys, 1, x, y);

export interface ClickerLayout {
  n: number;
  length: number;
  depth: number;
  height: number;
  xs: number[];
  hole: Pt;
  plateZ: number;
  seatZ: number;
  minX: number;
  maxX: number;
}

/** Mirror of clicker_layout(). Centred on the origin, length along +X, keyring at −X. */
export function clickerLayout(n: number): ClickerLayout {
  const { module: mod, tab, keycap } = PARTS;
  const width = mod.size[0];
  const minX = -width / 2 - tab.reach;
  const maxX = width / 2 + mod.pitch * (n - 1);
  const shift = -(minX + maxX) / 2;
  return {
    n,
    length: maxX - minX,
    depth: mod.size[1],
    height: mod.plate_z + K.seat_above_plate + keycap.size[2],
    xs: Array.from({ length: n }, (_, i) => shift + mod.pitch * i),
    hole: [tab.hole[0] + shift, tab.hole[1]],
    plateZ: mod.plate_z,
    seatZ: mod.plate_z + K.seat_above_plate,
    minX: minX + shift,
    maxX: maxX + shift,
  };
}

/** Most keys that still fit the bed. */
export function maxKeys(): number {
  let n = 1;
  while (clickerLayout(n + 1).length <= maxLength) n += 1;
  return n;
}

/** On a keycap, Fredoka One is the shop's own CAD letters. */
const CAD_FONT = "fredoka-one";
const area = (r: Ring) => Math.abs(r.reduce((a, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return a + x * v - u * y; }, 0)) / 2;
const legends = new Map<string, Poly[]>();

/** One keycap letter, centred on the cap. Mirror of legend() in backend/app/geometry/parts.py. */
export function letterShape(ch: string, fontKey: string = CAD_FONT): Poly[] {
  const shapes = PARTS.letter.shapes[ch];
  if (!shapes) throw new DesignError("unsupported_character", `We don't have a ${ch} keycap yet.`);
  const font = getFont(fontKey);
  if (font.key === CAD_FONT) return shapes.map((s) => ({ outer: s.outer, holes: s.holes }));
  if (font.keycaps === false) throw new DesignError("unsupported_character", `${font.label} is too thin for a keycap. Choose another font.`);
  const id = `${font.key}|${ch}`, hit = legends.get(id);
  if (hit) return hit;
  const k = P.legend, grow = (k.grow as Record<string, number>)[font.key] ?? 0, room = 2 * grow;
  const polys = glyph(font, ch), xs = polys.flatMap((p) => p.outer.map((q) => q[0])), ys = polys.flatMap((p) => p.outer.map((q) => q[1]));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min((k.cap - room) / font.cap, (k.max_w - room) / (x1 - x0), (k.max_h - room) / (y1 - y0));
  const placed = transform(polys, s, (-(x0 + x1) / 2) * s, (-(y0 + y1) / 2) * s);
  const out = (grow ? offset(placed, grow) : placed).map((p) => ({ outer: p.outer, holes: p.holes.filter((h) => area(h) >= k.min_hole) }));
  legends.set(id, out);
  return out;
}

function keyLegend(ch: string): string {
  if (!PARTS.letter.shapes[ch])
    throw new DesignError("unsupported_character", `Clicker keycaps come in ${alphabet[0]} to ${alphabet[alphabet.length - 1]} only.`);
  return ch;
}

function assemble(generator: "clicker" | "name-clicker", chars: string[], font: string): BuiltDesign {
  const { module: mod, tab, keycap, letter } = PARTS;
  const n = Math.max(chars.length, 1);
  const lay = clickerLayout(n);
  if (lay.length > maxLength)
    throw new DesignError("too_long", `${n} keys would be ${lay.length.toFixed(0)} mm long. The longest we can print is ${maxLength} mm.`);

  // Modules share a wall, so the footprint is a real union: one outline, no seams to
  // fight over. The keyring tab and the keycaps appear once each, so those stay as
  // the imported meshes.
  const footprint = union(lay.xs.flatMap((x) => at([ring(mod.outline)], [x, 0])));
  const wells = union(lay.xs.flatMap((x) => at([ring(mod.well_outline)], [x, 0])));
  const pockets = union(lay.xs.flatMap((x) => at([ring(mod.pocket_outline)], [x, 0])));

  const solids: Solid[] = [
    { kind: "part", role: "body", part: "ring_tab", at: [lay.xs[0], 0, 0] },
    { kind: "extrude", role: "body", polys: footprint, z0: 0, z1: mod.floor, soft: "bottom" },
    { kind: "extrude", role: "body", polys: difference(footprint, pockets), z0: mod.floor, z1: lay.plateZ },
    { kind: "extrude", role: "body", polys: difference(footprint, wells), z0: lay.plateZ, z1: mod.size[2], soft: "top" },
    // no key: the switch is bought-in hardware that stays put while the cap travels.
    // Giving it one would file it under a key, and the renderer only draws the cap
    // and its letter there, so the socket would come up empty when a key is pressed.
    ...lay.xs.map((x): Solid => ({
      kind: "loft", role: "switch", width: SW.housing, topWidth: SW.housing_top, radius: 1,
      at: [x, 0], z0: lay.plateZ, z1: lay.plateZ + SW.housing_h,
    })),
    ...lay.xs.map((x, i): Solid => ({ kind: "part", role: "button", part: "keycap_round", at: [x, 0, lay.seatZ], key: i })),
  ];

  const flat: FlatLayer[] = [
    { role: "body", d: pathData(at([ring(tab.outline)], [lay.xs[0], 0])), lift: 2.2 },
    { role: "body", d: pathData(footprint), lift: 2.6 },
    { role: "body", d: pathData(wells), lift: 0, tone: "recess" },
    { role: "button", d: pathData(lay.xs.flatMap((x) => at([ring(keycap.base_outline)], [x, 0]))), lift: 1.6, tone: "skirt" },
    { role: "button", d: pathData(lay.xs.flatMap((x) => at([ring(keycap.top_outline)], [x, 0]))), lift: 0 },
  ];

  chars.forEach((ch, i) => {
    const polys = at(letterShape(ch, font), [lay.xs[i], 0]);
    // Set into the cap and a little above it. The cap is drawn without its pocket, which
    // the letter covers anyway.
    const top = lay.seatZ + letter.z;
    solids.push({ kind: "extrude", role: "legend", polys, z0: top - P.legend.depth, z1: top + P.legend.raise, key: i, soft: "top" });
    flat.push({ role: "legend", d: pathData(polys), lift: P.legend.raise });
  });

  return {
    generator,
    text: chars.join(""),
    size: [lay.length, lay.depth, lay.height],
    bounds: { minX: lay.minX, maxX: lay.maxX, minY: -lay.depth / 2, maxY: lay.depth / 2 },
    solids,
    flat,
    ring: { hole: lay.hole, z: (tab.hole_z[0] + tab.hole_z[1]) / 2, dir: [-1, 0], rim: tab.rim },
    travel: K.travel,
  };
}

export function buildClicker(rawText: string, fontKey: string): BuiltDesign {
  const text = cleanText(rawText, getFont(fontKey)).toUpperCase().slice(0, 1);
  return assemble("clicker", text ? [keyLegend(text)] : [], fontKey);
}

export function buildNameClicker(rawText: string, fontKey: string): BuiltDesign {
  const text = cleanText(rawText, getFont(fontKey)).toUpperCase();
  if (!text) throw new DesignError("empty_text", "Enter a name to personalize.");
  if (text.includes(" "))
    throw new DesignError("unsupported_character", "Name clickers can't have spaces. Each key holds one letter.");
  return assemble("name-clicker", [...text].map(keyLegend), fontKey);
}
