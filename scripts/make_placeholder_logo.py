#!/usr/bin/env python3
"""TEMPORARY logo: a keycap with a Y, plus the name in Manrope. Replace the files in
frontend/public/brand with the real Y Technologies logo (see docs/BRANDING.md)."""
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent / "frontend"
font = instantiateVariableFont(TTFont(ROOT / "src/fonts/manrope-latin-wght-normal.woff2"), {"wght": 760})
gs, cmap = font.getGlyphSet(), font.getBestCmap()
size = 25 / font["head"].unitsPerEm
x, d = 52.0, ""
for ch in "Technologies":
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    gs[cmap[ord(ch)]].draw(TransformPen(pen, (size, 0, 0, -size, x, 30.6)))
    d += pen.getCommands()
    x += gs[cmap[ord(ch)]].width * size - 0.45
w = round(x + 1)
Y = "M14.2 10.6 21 19.4 27.8 10.6M21 19.4V28"
def svg(cap, skirt, y, word, width=w):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} 42" role="img" aria-label="Y Technologies"><!-- temporary placeholder logo -->'
            f'<rect x="1" y="3" width="40" height="38" rx="8" fill="{skirt}"/><rect x="4.5" y="3" width="33" height="31.5" rx="6.5" fill="{cap}"/>'
            f'<path d="{Y}" fill="none" stroke="{y}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
            + (f'<path d="{d}" fill="{word}"/>' if word else "") + "</svg>\n")
out = ROOT / "public/brand"
(out / "logo.svg").write_text(svg("#193879", "#081B49", "#fff", "#10265B"))
(out / "logo-white.svg").write_text(svg("#fff", "#B9C6E2", "#10265B", "#fff"))
(ROOT / "src/app/icon.svg").write_text(svg("#193879", "#081B49", "#fff", None, 42))
print("logo width", w)
