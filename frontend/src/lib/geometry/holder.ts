import { bounds, circle, difference, offset, pathData, roundedRect, transform, union } from "./clip";
import { cleanText, getFont, glyph, P, type BakedFont } from "./font";
import holderData from "./data/holder.json";
import { DesignError, type BuiltDesign, type FlatLayer, type PartName, type Poly, type Pt, type Ring, type Solid } from "./types";

/**
 * A case for a 10 ml roll-on bottle, lying on its back: closed end left, cap right, name up.
 * Body, cap and heart are the shop's own parts at the measured bottle size, made once by
 * scripts/build_holder.cjs. Only the name is laid out here, and it must match holder_layout()
 * in the Python service; parity.test.ts checks that it does.
 */
export type HolderTop = "heart" | "side";
interface HolderData {
  width: number;
  tops: Record<HolderTop, { body: number; total: number; corner: number }>;
  heart: { outline: Ring; top: number; hole: Pt; hole_r: number; rim: number };
  tab: { outline: Ring; hole: Pt; hole_r: number; rim: number; thickness: number };
}
const DATA = holderData as unknown as HolderData;
const H = P.holder;

const ringArea = (r: Ring) => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0)) / 2;

/** Seven petals around an open middle that shows the holder's color. */
function flower(cx: number, size: number): Poly[] {
  const petals = Array.from({ length: 7 }, (_, i) => (i / 7) * 2 * Math.PI).map((a) => circle([cx + 0.34 * size * Math.cos(a), 0.34 * size * Math.sin(a)], 0.158 * size, 64));
  return difference(union([circle([cx, 0], 0.235 * size, 64), ...petals]), [circle([cx, 0], 0.13 * size, 64)]);
}

/** Mirror of holder_layout() in backend/app/geometry/layout.py. */
export function holderLayout(text: string, font: BakedFont, top: HolderTop, withFlower: boolean) {
  const made = DATA.tops[top], look = H.tops[top];
  let pen = 0;
  const shapes: Poly[] = [];
  for (const ch of text) {
    shapes.push(...transform(glyph(font, ch), 1, pen, 0));
    pen += font.glyphs[ch].adv;
  }
  if (!shapes.length) throw new DesignError("empty_text", "Enter a name to personalize.");
  const b = bounds(shapes);
  const long = made.body - 2 * H.end_gap, across = DATA.width - 2 * made.corner - 2 * H.side_gap;
  const size = withFlower ? Math.min(H.flower.size, across * H.flower.share) : 0, extra = withFlower ? size + H.flower.gap : 0;
  const grow = (H.grow as Record<string, number>)[font.key] ?? 0;
  const k = Math.min((long - extra - 2 * grow) / (b.maxX - b.minX), (across - 2 * grow) / (b.maxY - b.minY), (look.cap - 2 * grow) / font.cap);
  const cap = k * font.cap + 2 * grow;
  if (cap < H.min_cap) throw new DesignError("too_long", "This name is too long to read on the holder. Try a shorter name or a narrower font.");
  const mid = made.body / 2;
  // scaled first: the polygon tools work on a grid made for millimetres
  let word = union(transform(shapes, k, mid - extra / 2 - ((b.minX + b.maxX) / 2) * k, (-(b.minY + b.maxY) / 2) * k));
  if (grow) word = offset(word, grow);
  const name = word.map((p) => ({ outer: p.outer, holes: p.holes.filter((h) => ringArea(h) >= H.min_hole) }));
  if (withFlower) name.push(...flower(mid - extra / 2 + ((b.maxX - b.minX) * k) / 2 + grow + H.flower.gap + size / 2, size));
  return { name, body: made.body, total: made.total, length: top === "heart" ? DATA.heart.top : made.total, width: DATA.width, cap };
}

export function buildHolder(rawText: string, fontKey: string, choices: Record<string, string> = {}): BuiltDesign {
  const font = getFont(fontKey), text = cleanText(rawText, font);
  if (!/[\p{L}\p{N}]/u.test(text)) throw new DesignError("empty_text", "Enter a name to personalize.");
  const top: HolderTop = choices.top === "side" ? "side" : "heart";
  const lay = holderLayout(text, font, top, choices.flower === "flower");
  const dx = -lay.length / 2, W = lay.width, half = W / 2, corner = DATA.tops[top].corner;
  const at = (polys: Poly[]) => transform(polys, 1, dx, 0);
  const box = (x0: number, x1: number): Poly[] => at([roundedRect(x1 - x0, W, Math.min(corner, 1.5), [(x0 + x1) / 2, 0], 4)]);
  const name = at(lay.name);
  const place = (role: "body" | "cap" | "heart", part: PartName): Solid => ({ kind: "part", role, part, at: [dx, 0, 0] });
  const solids: Solid[] = [
    place("body", `holder_body_${top}`),
    place("cap", `holder_cap_${top}`),
    ...(top === "heart" ? [place("heart", "holder_heart_front"), place("heart", "holder_heart_back")] : []),
    { kind: "extrude", role: "letters", polys: name, z0: W - H.depth, z1: W + H.raise, soft: "top" },
  ];
  const mount = top === "heart" ? DATA.heart : DATA.tab;
  const holed: Poly = { outer: mount.outline, holes: [[...circle(mount.hole, mount.hole_r, 40).outer].reverse()] };
  const flat: FlatLayer[] = [
    { role: top === "heart" ? "heart" : "cap", d: pathData(at([holed])), lift: 1.6 },
    { role: "cap", d: pathData(box(lay.body, lay.total)), lift: 2.4 },
    { role: "body", d: pathData(box(0, lay.body)), lift: 2.4 },
    { role: "letters", d: pathData(name), lift: H.raise },
  ];
  const reach = top === "side" ? Math.max(...DATA.tab.outline.map((q) => q[1])) : half;
  return {
    generator: "roll-on-holder", text,
    size: [lay.length, half + reach, W + H.raise],
    bounds: { minX: dx, maxX: -dx, minY: -half, maxY: reach },
    solids, flat,
    ring: { hole: [mount.hole[0] + dx, mount.hole[1]], z: half, dir: top === "heart" ? [1, 0] : [0, 1], rim: mount.rim },
    travel: 0,
  };
}
