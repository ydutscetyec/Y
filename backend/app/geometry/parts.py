"""The shop's own clicker CAD, as imported by scripts/import_cad.py.

Nothing here models anything. The switch module, the keyring tab and the round keycap
are the meshes out of `assets/cad`, and a letter is that CAD's own outline, or the same
letter in another of the shop's fonts, extruded to its own thickness. A customer's preview and the file that goes to the printer are both
built from these, so the only thing that varies between orders is which letters.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import trimesh
from shapely import affinity
from shapely.geometry import Polygon

from .errors import DesignError
from .fonts import bake, glyph_shape
from .params import params

HERE = Path(__file__).parent / "parts"
ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
CAD_FONT = "fredoka-one"


@lru_cache
def parts() -> dict:
    return json.loads((HERE / "parts.json").read_text(encoding="utf-8"))


@lru_cache
def _cached(name: str) -> trimesh.Trimesh:
    mesh = trimesh.load(HERE / f"{name}.stl", process=True)
    if not mesh.is_watertight:
        raise DesignError("bad_mesh", f"The imported {name} is not a closed solid.")
    return mesh


def part(name: str) -> trimesh.Trimesh:
    """A fresh copy of an imported part, so callers can move it about."""
    return _cached(name).copy()


@lru_cache
def letter(ch: str) -> Polygon:
    """One letter's outline, in keycap coordinates, lying at z = 0."""
    shapes = parts()["letter"]["shapes"].get(ch)
    if shapes is None:
        raise DesignError("unsupported_character", f"We don't have a {ch} keycap yet.")
    s = shapes[0]
    return Polygon(s["outer"], s["holes"])


@lru_cache
def legend(ch: str, font_key: str) -> Polygon:
    """One keycap letter in a font. Fredoka One is the shop's own CAD letters.

    Mirrored by letterShape() in frontend/src/lib/geometry/clicker.ts.
    """
    if font_key == CAD_FONT:
        return letter(ch)
    letter(ch)  # which keycaps exist is still decided by the CAD
    k, font = params()["legend"], bake(font_key)
    if not font.get("keycaps", True):
        raise DesignError("unknown_font", f"{font['label']} is too thin for a keycap. Choose another font.")
    grow = k["grow"].get(font_key, 0)
    shape = glyph_shape(font, ch)
    x0, y0, x1, y1 = shape.bounds
    room = 2 * grow
    s = min((k["cap"] - room) / font["cap"], (k["max_w"] - room) / (x1 - x0), (k["max_h"] - room) / (y1 - y0))
    shape = affinity.affine_transform(shape, [s, 0, 0, s, -(x0 + x1) / 2 * s, -(y0 + y1) / 2 * s])
    if grow:
        shape = shape.buffer(grow, quad_segs=params()["text"]["round_segments"])
    return Polygon(shape.exterior, [h for h in shape.interiors if Polygon(h).area >= k["min_hole"]])


@lru_cache
def holder_parts() -> dict:
    """Lengths and outlines of the roll-on holder, written by scripts/build_holder.cjs with its meshes."""
    return json.loads((HERE / "holder.json").read_text(encoding="utf-8"))


def letter_set() -> str:
    return "".join(sorted(parts()["letter"]["shapes"]))
