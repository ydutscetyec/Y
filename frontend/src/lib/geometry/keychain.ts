import { bounds, circle, difference, distance, distanceToPoint, leftEdgeAt, offset, pathData, rect, transform, union } from "./clip";
import { cleanText, getFont, glyph, P, type BakedFont } from "./font";
import { DesignError, type BuiltDesign, type Poly, type Pt } from "./types";

/** Mirror of keychain_params() in backend/app/geometry/params.py. */
export function keychainParams(scale = P.keychain.scale) {
  const k = P.keychain, t = Math.sqrt(scale);
  return {
    ...k,
    cap: k.cap * scale,
    outline: k.outline * scale,
    plate: k.plate * t,
    letter: k.letter * t,
    pocket: k.pocket * t,
    ring_wall: k.ring_wall * t,
    tab_overlap: k.tab_overlap * t,
  };
}

export const maxLength = P.print.bed_x - 2 * P.print.margin;

function placeLetters(text: string, font: BakedFont, k: ReturnType<typeof keychainParams>): Poly[][] {
  const s = k.cap / font.cap;
  const track = k.track_em * font.upem * s;
  const placed: Poly[][] = [];
  let pen = 0;
  for (const ch of text) {
    const adv = font.glyphs[ch].adv * s + track;
    let shape = glyph(font, ch);
    if (!shape.length) {
      pen += adv;
      continue;
    }
    shape = transform(shape, s, pen, 0);
    const prev = placed.at(-1);
    if (prev) {
      const gap = distance(prev, shape);
      if (gap < k.letter_gap) {
        const push = k.letter_gap - gap;
        shape = transform(shape, 1, push, 0);
        pen += push;
      }
    }
    placed.push(shape);
    pen += adv;
  }
  return placed;
}

const solidBack = (polys: Poly[]): Poly[] => polys.map((p) => ({ outer: p.outer, holes: [] }));

/** Mirror of keychain_layout() in backend/app/geometry/layout.py. */
export function keychainLayout(text: string, font: BakedFont, scale?: number) {
  const k = keychainParams(scale);
  let letters = placeLetters(text, font, k);
  if (!letters.length) throw new DesignError("empty_text", "Enter a name to personalize.");
  const b0 = bounds(letters.flat());
  letters = letters.map((l) => transform(l, 1, -b0.minX, -b0.minY));

  let plate = union(letters.flatMap((l) => offset(l, k.outline)));
  // Closing by a larger radius contains every smaller one, so each try starts from
  // the original outline. Chaining them doubles the vertex count at every step.
  const loose = plate;
  // A gap of g needs at least g/2, so skip the steps that cannot work.
  const gap = loose.length > 1 ? Math.min(...loose.slice(1).map((p) => distance([p], loose.filter((q) => q !== p)))) : 0;
  const first = Math.max(1, Math.ceil(gap / 2 / k.close_step));
  for (let a = first * k.close_step; plate.length > 1 && a <= k.close_limit; a += k.close_step) plate = offset(offset(loose, a), -a);
  if (plate.length > 1) throw new DesignError("plate_split", "The gap between words is too wide for one backplate.");

  const tabR = k.hole_r + k.ring_wall;
  const b1 = bounds(plate);
  const cy = (b1.minY + b1.maxY) / 2;
  const start = (leftEdgeAt(plate, cy) ?? b1.minX) - tabR + k.tab_overlap;
  let cx = NaN;
  for (let nudge = 0; nudge <= tabR; nudge += 0.25) {
    const joined = union([...plate, circle([start + nudge, cy], tabR, 256)]);
    if (joined.length === 1) {
      plate = joined;
      cx = start + nudge;
      break;
    }
  }
  if (Number.isNaN(cx)) throw new DesignError("tab_detached", "The keyring tab can't reach this name. Try different letters.");
  plate = solidBack(plate);

  const pocketsEach = letters.map((l) => offset(l, k.clearance));
  if (pocketsEach.some((q) => distanceToPoint(q, [cx, cy]) < k.hole_r + 0.8)) {
    const clear = Math.min(...pocketsEach.map((q) => bounds(q).minX)) - k.hole_r - 0.8;
    const bridge = [circle([clear, cy], tabR, 256), circle([cx, cy], tabR, 256), rect(clear, cy - tabR, cx, cy + tabR)];
    plate = solidBack(union([...plate, ...bridge]));
    cx = clear;
  }
  plate = difference(plate, [circle([cx, cy], k.hole_r, 256)]);

  const b = bounds(plate);
  const move = (p: Poly[]) => transform(p, 1, -b.minX, -b.minY);
  const length = b.maxX - b.minX;
  if (length > maxLength)
    throw new DesignError("too_long", `This name would be ${length.toFixed(0)} mm long. The longest we can print is ${maxLength} mm.`);
  return {
    k,
    plate: move(plate),
    pockets: move(union(pocketsEach.flat())),
    letters: letters.map(move),
    hole: [cx - b.minX, cy - b.minY] as Pt,
    size: [length, b.maxY - b.minY] as Pt,
    rim: tabR,
  };
}

export function buildKeychain(rawText: string, fontKey: string, scale?: number): BuiltDesign {
  const font = getFont(fontKey);
  const text = cleanText(rawText, font);
  if (!/[\p{L}\p{N}]/u.test(text)) throw new DesignError("empty_text", "Enter a name to personalize.");
  const lay = keychainLayout(text, font, scale);
  const { k } = lay;
  const [w, h] = lay.size;
  // centre on the origin
  const c = (p: Poly[]) => transform(p, 1, -w / 2, -h / 2);
  const plate = c(lay.plate);
  const letters = c(lay.letters.flat());
  const seat = k.plate - k.pocket;
  return {
    generator: "name-keychain",
    text,
    size: [w, h, seat + k.letter],
    bounds: { minX: -w / 2, minY: -h / 2, maxX: w / 2, maxY: h / 2 },
    solids: [
      { kind: "extrude", role: "plate", polys: plate, z0: 0, z1: seat, soft: "bottom" },
      { kind: "extrude", role: "plate", polys: difference(plate, c(lay.pockets)), z0: seat, z1: k.plate, soft: "top" },
      { kind: "extrude", role: "letters", polys: letters, z0: seat, z1: seat + k.letter, soft: "top" },
    ],
    flat: [
      { role: "plate", d: pathData(plate), lift: k.plate },
      { role: "letters", d: pathData(letters), lift: k.letter - k.pocket },
    ],
    ring: { hole: [lay.hole[0] - w / 2, lay.hole[1] - h / 2], z: k.plate / 2, dir: [-1, 0], rim: lay.rim },
    travel: 0,
  };
}
