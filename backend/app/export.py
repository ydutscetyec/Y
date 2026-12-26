"""Turns generated meshes into STL, GLB and zip bytes. Everything stays in memory:
Render's disk is wiped on every deploy, so nothing is written to it."""
from __future__ import annotations

import io
import json
import re
import zipfile

import numpy as np
import trimesh
from trimesh.visual.material import PBRMaterial

from .geometry.generators import Generated
from .geometry.params import params

HARDWARE = {"switch": "#23262E"}


def linear(hex_color: str) -> list[float]:
    """sRGB hex to the linear 0..1 factors glTF materials are defined in."""
    channels = [int(hex_color.lstrip("#")[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels]


def safe_name(label: str) -> str:
    return re.sub(r"[^A-Za-z0-9]+", "-", label).strip("-") or "design"


def stl_files(g: Generated) -> dict[str, tuple[str, bytes]]:
    base = safe_name(g.label)
    return {role: (f"{base}_{role}.stl", m.export(file_type="stl")) for role, m in g.print_parts.items()}


def glb(g: Generated, colors: dict[str, str]) -> bytes:
    """Assembled preview. One named node per part, metres and Y-up as glTF requires."""
    scene = trimesh.Scene()
    to_gltf = trimesh.transformations.rotation_matrix(-np.pi / 2, [1, 0, 0]) @ np.diag([0.001, 0.001, 0.001, 1.0])
    for role, mesh in g.assembly.items():
        m = mesh.copy()
        m.apply_transform(to_gltf)
        rgb = linear(colors.get(role) or HARDWARE.get(role, "#999999"))
        m.unmerge_vertices()  # crisp printed edges
        m.visual = trimesh.visual.TextureVisuals(
            material=PBRMaterial(name=role, baseColorFactor=[*rgb, 1.0], metallicFactor=0.0, roughnessFactor=0.55)
        )
        scene.add_geometry(m, node_name=role, geom_name=role)
    return scene.export(file_type="glb")


def manifest(g: Generated) -> dict:
    return {
        "product": g.product,
        "label": g.label,
        "params_version": params()["version"],
        "units": "mm",
        "parts": g.report,
        "warnings": g.warnings,
    }


def zip_bundle(g: Generated, colors: dict[str, str]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for name, data in stl_files(g).values():
            z.writestr(name, data)
        z.writestr(f"{safe_name(g.label)}_preview.glb", glb(g, colors))
        z.writestr("manifest.json", json.dumps({**manifest(g), "colors": colors}, indent=2))
    return buf.getvalue()
