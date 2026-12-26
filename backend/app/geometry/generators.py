"""One generator per product. Each returns printable parts plus an assembled scene."""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import trimesh
from shapely.geometry import Point, Polygon, box
from shapely.ops import unary_union

from .errors import DesignError
from .fonts import bake, clean_text
from .layout import keychain_layout, legend_shape, slot_centres
from .mesh import check, extrude, loft, rounded_rect, rounded_ring, subtract, union
from .params import max_length, params


@dataclass
class Generated:
    product: str
    label: str
    # role -> mesh laid out the way it goes on the print bed
    print_parts: dict[str, trimesh.Trimesh]
    # role -> mesh in its assembled position, for the preview
    assembly: dict[str, trimesh.Trimesh]
    report: dict = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


def _finish(g: Generated, bodies: dict[str, int | None]) -> Generated:
    g.report = {role: check(m, role, bodies.get(role)) for role, m in g.print_parts.items()}
    return g


# ------------------------------------------------------------ name keychain


def name_keychain(text: str, font: str = "fredoka-one", scale: float | None = None) -> Generated:
    f = bake(font)
    text = clean_text(text, f)
    if not any(c.isalnum() for c in text):
        raise DesignError("empty_text", "Enter a name to personalize.")
    lay = keychain_layout(text, f, scale)
    p = lay.dims
    plate = subtract(
        extrude(lay.plate, 0, p["plate"]),
        [extrude(lay.pockets, p["plate"] - p["pocket"], p["plate"] + 1)],
    )
    letters = trimesh.util.concatenate([extrude(s, 0, p["letter"]) for _, s in lay.letters])
    raised = letters.copy()
    raised.apply_translation([0, 0, p["plate"] - p["pocket"]])
    islands = sum(len(getattr(s, "geoms", [s])) for _, s in lay.letters)
    return _finish(
        Generated("name-keychain", text, {"plate": plate, "letters": letters}, {"plate": plate, "letters": raised}, warnings=lay.warnings),
        {"plate": 1, "letters": islands},
    )


# ------------------------------------------------------------ MX keycap


def keycap(legend: str | None, font: dict) -> tuple[trimesh.Trimesh, trimesh.Trimesh | None]:
    """(cap, insert), cap standing on its open side at z=0."""
    k = params()["keycap"]
    w, h, wall = k["width"], k["height"], k["wall"]
    roof = h - k["top_plate"]
    width_at = lambda z: w * (1 - (1 - k["taper"]) * z / h)  # noqa: E731
    outer_b = rounded_ring(w, k["corner_r"])
    outer = loft(outer_b, outer_b * k["taper"], 0, h)
    ri = max(k["corner_r"] - wall, 0.4)
    z_below = -1.0
    inner = loft(
        rounded_ring(width_at(z_below) - 2 * wall, ri), rounded_ring(width_at(roof) - 2 * wall, ri), z_below, roof
    )
    boss_z = roof - k["stem_h"]
    boss = extrude(Point(0, 0).buffer(k["stem_d"] / 2, quad_segs=24), boss_z, roof + 0.5)
    arm, slim = k["cross_len"] / 2, k["cross_w"] / 2
    cross = extrude(unary_union([box(-arm, -slim, arm, slim), box(-slim, -arm, slim, arm)]), boss_z - 1, boss_z + k["cross_depth"])
    cap = subtract(union([subtract(outer, [inner]), boss]), [cross])
    if not legend:
        return cap, None
    shape = legend_shape(legend, font)
    pocket = extrude(shape.buffer(k["legend_clearance"], quad_segs=16), h - k["legend_pocket"], h + 1)
    return subtract(cap, [pocket]), extrude(shape, 0, k["legend_thick"])


def _legend(ch: str, font: dict) -> str:
    c = clean_text(ch, font).upper()
    if len(c) != 1 or not (c.isascii() and c.isalnum()):
        raise DesignError("unsupported_character", "Keycaps come in A to Z and 0 to 9 only.")
    return c


def _flip(mesh: trimesh.Trimesh, height: float) -> trimesh.Trimesh:
    """Top face onto the bed."""
    m = mesh.copy()
    m.apply_transform(trimesh.transformations.rotation_matrix(np.pi, [1, 0, 0]))
    m.apply_translation([0, 0, height])
    return m


def _switches(xs: list[float], plate_top: float) -> trimesh.Trimesh:
    """Bought-in MX switch envelope: preview only, never exported for printing."""
    s = params()["switch"]
    out = []
    for x in xs:
        a = rounded_ring(s["housing"], 1.0)
        up = loft(a, a * (s["housing_top"] / s["housing"]), plate_top, plate_top + s["housing_h"])
        low = extrude(rounded_rect(s["lower"], s["lower"], 0.8), plate_top - s["lower_h"], plate_top)
        for m in (up, low):
            m.apply_translation([x, 0, 0])
            out.append(m)
    return trimesh.util.concatenate(out)


# ------------------------------------------------------------ single clicker


def clicker(legend: str | None = None, font: str = "fredoka-one") -> Generated:
    f = bake(font)
    c, k = params()["clicker"], params()["keycap"]
    legend = _legend(legend, f) if legend else None
    outline = rounded_rect(c["width"], c["depth"], c["corner_r"])
    ty = c["depth"] / 2 + c["tab_reach"] - c["tab_r"]
    tab = unary_union([Point(0, ty).buffer(c["tab_r"], quad_segs=32), box(-c["tab_r"], c["depth"] / 2 - 2, c["tab_r"], ty)])
    body = union([extrude(outline, 0, c["height"]), extrude(tab, 0, c["tab_z"])])
    body = subtract(
        body,
        [
            extrude(box(*[v * c["pocket"] / 2 for v in (-1, -1, 1, 1)]), c["floor"], c["ledge_z"] + 0.5),
            extrude(rounded_rect(c["upper_pocket"], c["upper_pocket"], 0.8), c["ledge_z"], c["height"] + 1),
            extrude(Point(0, ty).buffer(c["hole_r"], quad_segs=32), -1, c["tab_z"] + 1),
        ],
    )
    cap, insert = keycap(legend, f)
    z = c["ledge_z"] + k["seat_above_plate"]
    seated = cap.copy()
    seated.apply_translation([0, 0, z])
    parts = {"body": body, "button": _flip(cap, k["height"])}
    scene = {"body": body, "button": seated, "switch": _switches([0], c["ledge_z"])}
    if insert is not None:
        parts["legend"] = insert
        up = insert.copy()
        up.apply_translation([0, 0, z + k["height"] - k["legend_pocket"]])
        scene["legend"] = up
    return _finish(Generated("clicker", legend or "plain", parts, scene), {"body": 1, "button": 1})


# ------------------------------------------------------------ name clicker


def name_clicker_body(n: int) -> trimesh.Trimesh:
    """Switch plate, walls, ribs and tab as one solid, plate face down (print pose)."""
    p = params()["name_clicker"]
    length, xs = slot_centres(n)
    outline = rounded_rect(length, p["depth"], p["corner_r"])
    cx = -length / 2 - p["tab_r"] + p["tab_overlap"]
    plate = Polygon(unary_union([outline, Point(cx, 0).buffer(p["tab_r"], quad_segs=64)]).exterior)
    plate = plate.difference(Point(cx, 0).buffer(p["hole_r"], quad_segs=64))
    half = p["cutout"] / 2
    plate = plate.difference(unary_union([box(x - half, -half, x + half, half) for x in xs]))
    top = p["plate"] + p["wall_h"]
    inner = outline.buffer(-p["wall"], join_style=2)
    parts = [extrude(plate, 0, p["plate"]), extrude(outline.difference(inner), 0, top)]
    y = p["depth"] / 2 - p["wall"] + 0.2
    for a, b in zip(xs, xs[1:]):
        mid = (a + b) / 2
        parts.append(extrude(box(mid - p["rib_w"] / 2, -y, mid + p["rib_w"] / 2, y), 0.2, p["plate"] + p["rib_h"]))
    return union(parts)


def name_clicker(text: str, font: str = "fredoka-one") -> Generated:
    f = bake(font)
    p, k = params()["name_clicker"], params()["keycap"]
    text = clean_text(text, f).upper()
    if not text:
        raise DesignError("empty_text", "Enter a name to personalize.")
    if " " in text:
        raise DesignError("unsupported_character", "Name clickers can't have spaces. Each key holds one letter or number.")
    for ch in text:
        _legend(ch, f)
    n = len(text)
    length, xs = slot_centres(n)
    overall = length + 2 * p["tab_r"] - p["tab_overlap"]
    if overall > max_length():
        raise DesignError("too_long", f"{n} keys would be {overall:.0f} mm long. The longest we can print is {max_length():.0f} mm.")

    body = name_clicker_body(n)
    high = p["plate"] + p["wall_h"]
    # turned over about X: slots stay in order, plate faces up
    placed_body = _flip(body, high)
    caps, inserts, bed_caps, bed_inserts = [], [], [], []
    for i, (ch, x) in enumerate(zip(text, xs)):
        cap, ins = keycap(ch, f)
        bed = [(i % 5) * 22.0, -(i // 5) * 22.0, 0]
        a = _flip(cap, k["height"])
        a.apply_translation(bed)
        b = ins.copy()
        b.apply_translation(bed)
        bed_caps.append(a)
        bed_inserts.append(b)
        cap.apply_translation([x, 0, high + k["seat_above_plate"]])
        ins.apply_translation([x, 0, high + k["seat_above_plate"] + k["height"] - k["legend_pocket"]])
        caps.append(cap)
        inserts.append(ins)
    cat = trimesh.util.concatenate
    return _finish(
        Generated(
            "name-clicker",
            text,
            {"body": body, "button": cat(bed_caps), "legend": cat(bed_inserts)},
            {"body": placed_body, "button": cat(caps), "legend": cat(inserts), "switch": _switches(xs, high)},
        ),
        {"body": 1, "button": n},
    )
