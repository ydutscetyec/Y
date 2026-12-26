import fredoka from "./data/fredoka-one.json";
import params from "./data/params.json";
import { DesignError, type Poly, type Ring } from "./types";

export interface BakedFont {
  key: string;
  label: string;
  upem: number;
  cap: number;
  glyphs: Record<string, { adv: number; polys: Ring[][] }>;
}

/** Add a font: bake it with scripts/export_geometry.py, then list it here. */
const FONTS: Record<string, BakedFont> = { "fredoka-one": fredoka as unknown as BakedFont };

export const fontOptions = Object.values(FONTS).map(({ key, label }) => ({ key, label }));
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
