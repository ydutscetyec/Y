"""Mesh helpers: extrusion, lofts, booleans, validation."""
from __future__ import annotations

import math

import numpy as np
import trimesh
from shapely.geometry import MultiPolygon, Polygon, box

from .errors import DesignError
from .params import params


def polygons(shape) -> list[Polygon]:
    return list(shape.geoms) if isinstance(shape, MultiPolygon) else [shape]


def extrude(shape, z0: float, z1: float) -> trimesh.Trimesh:
    parts = []
    for p in polygons(shape):
        m = trimesh.creation.extrude_polygon(p, z1 - z0)
        m.apply_translation([0, 0, z0])
        parts.append(m)
    return parts[0] if len(parts) == 1 else trimesh.util.concatenate(parts)


def rounded_rect(w: float, d: float, r: float) -> Polygon:
    seg = params()["text"]["round_segments"]
    return box(-w / 2 + r, -d / 2 + r, w / 2 - r, d / 2 - r).buffer(r, quad_segs=seg)


def rounded_ring(w: float, r: float, seg: int = 8) -> np.ndarray:
    """CCW rounded square; constant vertex count so rings can be lofted."""
    c, pts = w / 2 - r, []
    for i, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        for k in range(seg + 1):
            a = math.pi / 2 * (i + k / seg)
            pts.append((sx * c + r * math.cos(a), sy * c + r * math.sin(a)))
    return np.array(pts)


def loft(bottom: np.ndarray, top: np.ndarray, z0: float, z1: float) -> trimesh.Trimesh:
    n = len(bottom)
    v = np.vstack([np.c_[bottom, np.full(n, z0)], np.c_[top, np.full(n, z1)], [[0, 0, z0], [0, 0, z1]]])
    f = []
    for i in range(n):
        j = (i + 1) % n
        f += [[i, j, n + j], [i, n + j, n + i], [2 * n, j, i], [2 * n + 1, n + i, n + j]]
    return trimesh.Trimesh(v, np.array(f), process=True)


def union(meshes: list[trimesh.Trimesh]) -> trimesh.Trimesh:
    return meshes[0] if len(meshes) == 1 else trimesh.boolean.union(meshes, engine="manifold")


def subtract(base: trimesh.Trimesh, cuts: list[trimesh.Trimesh]) -> trimesh.Trimesh:
    return trimesh.boolean.difference([base, *cuts], engine="manifold")


def check(mesh: trimesh.Trimesh, name: str, bodies: int | None = None) -> dict:
    """Refuse to hand over a mesh a slicer would choke on."""
    pieces = mesh.body_count
    if not mesh.is_watertight or not mesh.is_winding_consistent or mesh.volume <= 0:
        raise DesignError("bad_mesh", f"The {name} mesh is not a closed solid.")
    if bodies is not None and pieces != bodies:
        raise DesignError("bad_mesh", f"The {name} came out as {pieces} pieces, expected {bodies}.")
    size = mesh.extents
    pr = params()["print"]
    if size[0] > pr["bed_x"] - pr["margin"] or size[1] > pr["bed_y"] - pr["margin"]:
        raise DesignError("too_large", f"The {name} is {size[0]:.0f} x {size[1]:.0f} mm and won't fit the print bed.")
    cm3 = mesh.volume / 1000
    return {
        "watertight": True,
        "bodies": int(pieces),
        "size_mm": [round(float(s), 2) for s in size],
        "volume_cm3": round(float(cm3), 3),
        "solid_grams": round(float(cm3 * pr["density_g_cm3"]), 2),
        "triangles": int(len(mesh.faces)),
    }
