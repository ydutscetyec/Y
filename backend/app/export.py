"""Turns generated meshes into STL, GLB and zip bytes. Everything stays in memory:
Render's disk is wiped on every deploy, so nothing is written to it."""
from __future__ import annotations

import io
import json
import re
import zipfile
from xml.sax.saxutils import quoteattr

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


CORE = "http://schemas.microsoft.com/3dmanufacturing"
CONTENT_TYPES = """<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
 <Default Extension="config" ContentType="text/xml"/>
</Types>
"""
RELS = f"""<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="{CORE}/2013/01/3dmodel"/>
</Relationships>
"""


def _mesh_xml(m: trimesh.Trimesh) -> str:
    v = "".join(f'<vertex x="{x:.5f}" y="{y:.5f}" z="{z:.5f}"/>' for x, y, z in m.vertices)
    t = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in m.faces)
    return f"<mesh><vertices>{v}</vertices><triangles>{t}</triangles></mesh>"


def keys_3mf(g: Generated, colors: dict[str, str]) -> tuple[str, bytes] | None:
    """Every key with its letter in it, face up on one plate, in two colors. Or a holder with its name.

    Each key is one object made of two parts, so the slicer keeps them together.
    Filament 1 is the button and filament 2 the letter: Metadata/model_settings.config
    is where Creality Print, OrcaSlicer and Bambu Studio keep that. No printer or print
    settings are written, so opening the file never replaces the shop's own profile.
    """
    if not g.keys:
        return None
    t = g.two_color
    at = np.array([k.at for k in g.keys])
    middle = np.array([params()["print"]["bed_x"], params()["print"]["bed_y"]]) / 2 - (at.min(axis=0) + at.max(axis=0)) / 2
    shades = [colors.get(t.base) or "#FFFFFF", colors.get(t.inlay) or "#000000"]
    objects, items, config = [], [], []
    for i, k in enumerate(g.keys):
        button, letter, key = 3 * i + 2, 3 * i + 3, 3 * i + 4  # 1 is the list of colors
        names = (t.base_name, f"{t.inlay_name} {k.letter}")
        for pid, name, mesh, color in ((button, names[0], k.button, 0), (letter, names[1], k.legend, 1)):
            objects.append(f'<object id="{pid}" name={quoteattr(name)} type="model" pid="1" pindex="{color}">{_mesh_xml(mesh)}</object>')
        title = quoteattr(f"{t.item} {i + 1} {k.letter}")
        objects.append(f'<object id="{key}" name={title} type="model"><components><component objectid="{button}"/><component objectid="{letter}"/></components></object>')
        x, y = at[i] + middle
        items.append(f'<item objectid="{key}" transform="1 0 0 0 1 0 0 0 1 {x:.4f} {y:.4f} 0" printable="1"/>')
        parts = "".join(
            f'\n  <part id="{pid}" subtype="normal_part">\n   <metadata key="name" value={quoteattr(name)}/>'
            f'\n   <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n   <metadata key="extruder" value="{slot}"/>\n  </part>'
            for pid, name, slot in ((button, names[0], 1), (letter, names[1], 2))
        )
        config.append(f' <object id="{key}">\n  <metadata key="name" value={title}/>\n  <metadata key="extruder" value="1"/>{parts}\n </object>')
    bases = "".join(f'<base name={quoteattr(n)} displaycolor="{c.upper()}FF"/>' for n, c in zip((t.base_name, t.inlay_name), shades))
    model = (
        f'<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="{CORE}/core/2015/02">\n'
        f' <metadata name="Title">{safe_name(g.label)} {t.file.replace("_", " ")}</metadata>\n <metadata name="Application">Y Technologies model generator {params()["version"]}</metadata>\n'
        f' <resources>\n<basematerials id="1">{bases}</basematerials>\n' + "\n".join(objects) + "\n </resources>\n <build>" + "".join(items) + "</build>\n</model>\n"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CONTENT_TYPES)
        z.writestr("_rels/.rels", RELS)
        z.writestr("3D/3dmodel.model", model)
        z.writestr("Metadata/model_settings.config", '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n' + "\n".join(config) + "\n</config>\n")
    return f"{safe_name(g.label)}_{t.file}.3mf", buf.getvalue()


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
        keys = keys_3mf(g, colors)
        for role, (name, data) in stl_files(g).items():
            # with the two-color file there, the loose halves of a key are only for other slicers
            z.writestr(f"separate-parts/{name}" if keys and role in (g.two_color.base, g.two_color.inlay) else name, data)
        if keys:
            z.writestr(*keys)
        z.writestr(f"{safe_name(g.label)}_preview.glb", glb(g, colors))
        z.writestr("manifest.json", json.dumps({**manifest(g), "colors": colors}, indent=2))
    return buf.getvalue()
