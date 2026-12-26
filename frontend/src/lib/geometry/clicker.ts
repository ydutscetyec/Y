import { bounds, circle, difference, offset, pathData, rect, roundedRect, transform, union } from "./clip";
import { cleanText, getFont, glyph, P, type BakedFont } from "./font";
import { maxLength } from "./keychain";
import { DesignError, type BuiltDesign, type FlatLayer, type Poly, type Pt, type Solid } from "./types";

const K = P.keycap;
const SW = P.switch;

/** Mirror of legend_shape(): one character centred on a keycap. */
export function legendShape(ch: string, font: BakedFont): Poly[] {
  let shape = transform(glyph(font, ch), K.legend_cap / font.cap, 0, 0);
  let b = bounds(shape);
  if (b.maxX - b.minX > K.legend_max_w) {
    shape = transform(shape, K.legend_max_w / (b.maxX - b.minX), 0, 0);
    b = bounds(shape);
  }
  return transform(shape, 1, -(b.minX + b.maxX) / 2, -(b.minY + b.maxY) / 2);
}

function keyLegend(ch: string): string {
  if (!/^[A-Z0-9]$/.test(ch)) throw new DesignError("unsupported_character", "Keycaps come in A to Z and 0 to 9 only.");
  return ch;
}

/** Switch, cap and legend at one position. `deck` is the top of the switch plate. */
function key(at: Pt, deck: number, legend: Poly[] | null, index: number): { solids: Solid[]; flat: FlatLayer[] } {
  const z = deck + K.seat_above_plate;
  const top = K.width * K.taper;
  const solids: Solid[] = [
    { kind: "loft", role: "switch", width: SW.housing, topWidth: SW.housing_top, radius: 1, at, z0: deck, z1: deck + SW.housing_h },
    { kind: "loft", role: "button", width: K.width, topWidth: top, radius: K.corner_r, at, z0: z, z1: z + K.height, key: index },
  ];
  const flat: FlatLayer[] = [
    { role: "button", d: pathData([roundedRect(K.width, K.width, K.corner_r, at)]), lift: 1.6, tone: "skirt" },
    { role: "button", d: pathData([roundedRect(top, top, K.corner_r * K.taper, at)]), lift: 0 },
  ];
  if (legend) {
    const polys = transform(legend, 1, at[0], at[1]);
    const proud = K.legend_thick - K.legend_pocket;
    solids.push({ kind: "extrude", role: "legend", polys, z0: z + K.height - 0.1, z1: z + K.height + proud, key: index, soft: "top" });
    flat.push({ role: "legend", d: pathData(polys), lift: 0.7 });
  }
  return { solids, flat };
}

export function buildClicker(rawText: string, fontKey: string): BuiltDesign {
  const font = getFont(fontKey);
  const c = P.clicker;
  const text = cleanText(rawText, font).toUpperCase().slice(0, 1);
  const legend = text ? legendShape(keyLegend(text), font) : null;
  const outline = roundedRect(c.width, c.depth, c.corner_r);
  const ty = c.depth / 2 + c.tab_reach - c.tab_r;
  const tab = union([circle([0, ty], c.tab_r, 96), rect(-c.tab_r, c.depth / 2 - 2, c.tab_r, ty)]);
  const hole = circle([0, ty], c.hole_r, 64);
  const well = roundedRect(c.upper_pocket, c.upper_pocket, 0.8);
  const half = c.pocket / 2;
  const k = key([0, 0], c.ledge_z, legend, 0);
  const base = difference(union([outline, ...tab]), [hole]);
  const topZ = c.ledge_z + K.seat_above_plate + K.height;
  return {
    generator: "clicker",
    text,
    size: [c.width, c.depth + c.tab_reach, topZ],
    bounds: { minX: -c.width / 2, maxX: c.width / 2, minY: -c.depth / 2, maxY: c.depth / 2 + c.tab_reach },
    solids: [
      { kind: "extrude", role: "body", polys: base, z0: 0, z1: c.floor, soft: "bottom" },
      { kind: "extrude", role: "body", polys: difference(base, [rect(-half, -half, half, half)]), z0: c.floor, z1: c.tab_z },
      { kind: "extrude", role: "body", polys: difference([outline], [rect(-half, -half, half, half)]), z0: c.tab_z, z1: c.ledge_z },
      { kind: "extrude", role: "body", polys: difference([outline], [well]), z0: c.ledge_z, z1: c.height, soft: "top" },
      ...k.solids,
    ],
    flat: [
      { role: "body", d: pathData(difference(tab, [hole])), lift: 2.2 },
      { role: "body", d: pathData([outline]), lift: 2.6 },
      { role: "body", d: pathData([well]), lift: 0, tone: "recess" },
      ...k.flat,
    ],
    ring: { hole: [0, ty], z: c.tab_z / 2, dir: [0, 1], rim: c.tab_r },
    travel: K.travel,
  };
}

/** Mirror of slot_centres(). */
export function slotCentres(n: number): { length: number; xs: number[] } {
  const p = P.name_clicker;
  const length = (n - 1) * p.pitch + 2 * p.end_margin;
  return { length, xs: Array.from({ length: n }, (_, i) => -length / 2 + p.end_margin + i * p.pitch) };
}

export function buildNameClicker(rawText: string, fontKey: string): BuiltDesign {
  const font = getFont(fontKey);
  const p = P.name_clicker;
  const text = cleanText(rawText, font).toUpperCase();
  if (!text) throw new DesignError("empty_text", "Enter a name to personalize.");
  if (text.includes(" "))
    throw new DesignError("unsupported_character", "Name clickers can't have spaces. Each key holds one letter or number.");
  const chars = [...text].map(keyLegend);
  const { length, xs } = slotCentres(chars.length);
  const overall = length + 2 * p.tab_r - p.tab_overlap;
  if (overall > maxLength)
    throw new DesignError("too_long", `${chars.length} keys would be ${overall.toFixed(0)} mm long. The longest we can print is ${maxLength} mm.`);

  const outline = roundedRect(length, p.depth, p.corner_r);
  const tx = -length / 2 - p.tab_r + p.tab_overlap;
  const hole = circle([tx, 0], p.hole_r, 96);
  const half = p.cutout / 2;
  const slots = xs.map((x) => rect(x - half, -half, x + half, half));
  const deck = difference(union([outline, circle([tx, 0], p.tab_r, 128)]), [hole]);
  const wall = difference([outline], offset([outline], -p.wall));
  const ribs = xs.slice(1).map((x, i) => rect((x + xs[i]) / 2 - p.rib_w / 2, -p.depth / 2 + p.wall - 0.2, (x + xs[i]) / 2 + p.rib_w / 2, p.depth / 2 - p.wall + 0.2));
  const high = p.wall_h + p.plate;

  const keys = chars.map((ch, i) => key([xs[i], 0], high, legendShape(ch, font), i));
  const minX = tx - p.tab_r;
  return {
    generator: "name-clicker",
    text,
    size: [overall, p.depth, high + K.seat_above_plate + K.height],
    bounds: { minX, maxX: length / 2, minY: -p.depth / 2, maxY: p.depth / 2 },
    solids: [
      { kind: "extrude", role: "body", polys: wall, z0: 0, z1: p.wall_h, soft: "bottom" },
      ...(ribs.length ? [{ kind: "extrude" as const, role: "body" as const, polys: ribs, z0: p.wall_h - p.rib_h, z1: p.wall_h }] : []),
      { kind: "extrude", role: "body", polys: difference(deck, slots), z0: p.wall_h, z1: high, soft: "top" },
      ...keys.flatMap((k) => k.solids),
    ],
    flat: [{ role: "body", d: pathData(deck), lift: 2.6 }, ...keys.flatMap((k) => k.flat)],
    ring: { hole: [tx, 0], z: high - p.plate / 2, dir: [-1, 0], rim: p.tab_r },
    travel: K.travel,
  };
}
