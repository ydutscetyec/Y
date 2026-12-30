"""Font outlines as plain polygons.

Glyphs are flattened once ("baked") and used by both the STL generator and the
browser preview, so the two can never disagree about a letter's shape.
"""
from __future__ import annotations

import json
import unicodedata
from functools import lru_cache
from pathlib import Path

import numpy as np
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from shapely.geometry import Polygon
from shapely.ops import unary_union

from .errors import DesignError
from .params import params

FONT_DIR = Path(__file__).parent / "fonts"
CHARSET = (
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
    "\u00d1\u00f1 &-'.!+"
)
# invisible characters that ride along with pasted names
ZERO_WIDTH = {0x200B, 0x200C, 0x200D, 0x2060, 0xFEFF, 0x00AD}


@lru_cache
def font_registry() -> dict:
    return json.loads((FONT_DIR / "fonts.json").read_text(encoding="utf-8"))


class FlatPen(BasePen):
    """Collects flattened contours in font units."""

    def __init__(self, glyph_set, segments: int):
        super().__init__(glyph_set)
        self.contours: list[np.ndarray] = []
        self._cur: list[tuple[float, float]] = []
        self._t = np.linspace(0, 1, segments + 1)[1:]

    def _moveTo(self, pt):
        self._flush()
        self._cur = [pt]

    def _lineTo(self, pt):
        self._cur.append(pt)

    def _curveToOne(self, p1, p2, p3):
        p0, t = self._cur[-1], self._t
        mt = 1 - t
        pts = [
            mt**3 * p0[k] + 3 * mt**2 * t * p1[k] + 3 * mt * t**2 * p2[k] + t**3 * p3[k]
            for k in (0, 1)
        ]
        self._cur.extend(zip(*pts))

    def _closePath(self):
        self._flush()

    _endPath = _closePath

    def _flush(self):
        if len(self._cur) > 2:
            self.contours.append(np.array(self._cur, dtype=float))
        self._cur = []


def _polygon(contours: list[np.ndarray]):
    """Outer shells minus counters."""
    rings = [Polygon(c).buffer(0) for c in contours if len(c) > 2]
    rings = sorted((r for r in rings if r.area > 0), key=lambda r: r.area, reverse=True)
    shells, holes = [], []
    for r in rings:
        inside = any(s.contains(r.representative_point()) for s in shells)
        (holes if inside else shells).append(r)
    body = unary_union(shells)
    return body.difference(unary_union(holes)) if holes else body


@lru_cache
def bake(font_key: str) -> dict:
    """{'cap', 'upem', 'glyphs': {char: {'adv', 'polys': [[outer, hole...]]}}}, font units."""
    reg = font_registry()
    if font_key not in reg:
        raise DesignError("unknown_font", f"Font '{font_key}' is not installed.")
    font = TTFont(FONT_DIR / reg[font_key]["file"])
    upem = font["head"].unitsPerEm
    cap = getattr(font["OS/2"], "sCapHeight", None) or int(0.7 * upem)
    glyph_set, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
    glyphs = {}
    for ch in CHARSET:
        name = cmap.get(ord(ch))
        if not name or name == ".notdef":
            continue
        pen = FlatPen(glyph_set, params()["text"]["curve_segments"])
        glyph_set[name].draw(pen)
        polys = []
        if pen.contours:
            shape = _polygon(pen.contours)
            for g in getattr(shape, "geoms", [shape]):
                # One font unit is about 16 microns on a printed letter, so simplifying
                # by one and rounding to whole units costs nothing that can be seen or
                # printed, and makes what the browser downloads a third of the size.
                g = g.simplify(upem / 1000)
                rings = [g.exterior, *g.interiors]
                polys.append([[[round(x), round(y)] for x, y in r.coords[:-1]] for r in rings])
        glyphs[ch] = {"adv": hmtx[name][0], "polys": polys}
    return {
        "key": font_key,
        "label": reg[font_key]["label"],
        "note": reg[font_key].get("note", ""),
        "upem": upem,
        "cap": cap,
        "glyphs": glyphs,
        # a script whose capitals come in pieces or in hairlines can't be a clicker's letters
        **({} if reg[font_key].get("keycaps", True) else {"keycaps": False}),
    }


def glyph_shape(font: dict, ch: str):
    """Shapely shape in font units, or None for a space."""
    polys = font["glyphs"][ch]["polys"]
    if not polys:
        return None
    return unary_union([Polygon(p[0], p[1:]) for p in polys])


def clean_text(text: str, font: dict) -> str:
    """Drop invisible characters, fall back to unaccented forms, reject the rest.

    A missing glyph must raise: extruding the font's hollow .notdef box was the
    original v1 bug.
    """
    out, bad = [], []
    for ch in unicodedata.normalize("NFC", text):
        if ord(ch) in ZERO_WIDTH:
            continue
        if ch in font["glyphs"]:
            out.append(ch)
            continue
        base = "".join(c for c in unicodedata.normalize("NFKD", ch) if not unicodedata.combining(c))
        if len(base) == 1 and base in font["glyphs"]:
            out.append(base)
        else:
            bad.append(ch)
    if bad:
        listed = " ".join(dict.fromkeys(bad))
        raise DesignError("unsupported_character", f"These characters can't be printed: {listed}")
    return " ".join("".join(out).split())
