"""The shop's own clicker CAD, as imported by scripts/import_cad.py.

Nothing here models anything. The switch module, the keyring tab and the round keycap
are the meshes out of `assets/cad`, and a letter is that CAD's own outline extruded to
its own thickness. A customer's preview and the file that goes to the printer are both
built from these, so the only thing that varies between orders is which letters.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import trimesh
from shapely.geometry import Polygon

from .errors import DesignError

HERE = Path(__file__).parent / "parts"
ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"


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


def letter_set() -> str:
    return "".join(sorted(parts()["letter"]["shapes"]))
