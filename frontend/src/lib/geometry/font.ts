import bangers from "./data/bangers.json";
import bebas from "./data/bebas-neue.json";
import bungee from "./data/bungee.json";
import caveat from "./data/caveat.json";
import chewy from "./data/chewy.json";
import dancing from "./data/dancing-script.json";
import fredoka from "./data/fredoka-one.json";
import lilita from "./data/lilita-one.json";
import lobster from "./data/lobster.json";
import luckiest from "./data/luckiest-guy.json";
import pacifico from "./data/pacifico.json";
import titan from "./data/titan-one.json";
import yeseva from "./data/yeseva-one.json";
import params from "./data/params.json";
import { DesignError, type Poly, type Ring } from "./types";

export interface BakedFont {
  key: string;
  label: string;
  /** one line for the picker, e.g. "Handwritten script" */
  note: string;
  upem: number;
  cap: number;
  /** false for scripts too thin to be a clicker's letters */
  keycaps?: boolean;
  glyphs: Record<string, { adv: number; polys: Ring[][] }>;
}

/** Add a font: drop the file in backend/app/geometry/fonts, add it to fonts.json,
 * run scripts/export_geometry.py, then list it here and tick it in the admin dashboard. */
const FONTS: Record<string, BakedFont> = Object.fromEntries(
  [fredoka, chewy, luckiest, bangers, titan, lilita, bungee, lobster, pacifico, yeseva, caveat, dancing, bebas].map((f) => [(f as unknown as BakedFont).key, f as unknown as BakedFont]),
);

export const fontOptions = Object.values(FONTS).map(({ key, label, note, keycaps }) => ({ key, label, note, keycaps: keycaps !== false }));
export const P = params;

export function getFont(key: string): BakedFont {
  return FONTS[key] ?? FONTS["fredoka-one"];
}

export function glyph(font: BakedFont, ch: string): Poly[] {
  return font.glyphs[ch].polys.map(([outer, ...holes]) => ({ outer, holes }));
}

const ZERO_WIDTH = /[\u200B\u200C\u200D\u2060\uFEFF\u00AD]/g;

/** Same rules as clean_text() in backend/app/geometry/fonts.py. */
export function cleanText(text: string, font: BakedFont): string {
  let out = "";
  const bad = new Set<string>();
  for (const ch of text.normalize("NFC").replace(ZERO_WIDTH, "")) {
    if (font.glyphs[ch]) {
      out += ch;
      continue;
    }
    const base = ch.normalize("NFKD").replace(/\p{M}/gu, "");
    if ([...base].length === 1 && font.glyphs[base]) out += base;
    else bad.add(ch);
  }
  if (bad.size) throw new DesignError("unsupported_character", `These characters can't be printed: ${[...bad].join(" ")}`);
  return out.split(/\s+/).filter(Boolean).join(" ");
}
