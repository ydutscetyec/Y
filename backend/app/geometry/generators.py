"""One generator per product. Each returns printable parts plus an assembled scene."""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import trimesh

from .errors import DesignError
from .fonts import bake, clean_text
from .layout import clicker_layout, keychain_layout
from .mesh import check, extrude, loft, rounded_rect, rounded_ring, subtract, union
from .params import max_length, params
from .parts import legend, letter_set, part
from .parts import parts as parts_data


@dataclass
class Key:
    """One keycap the way it prints, with its letter already in place in it."""
    letter: str
    button: trimesh.Trimesh
    legend: trimesh.Trimesh
    at: tuple[float, float]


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
    # the lettered keys one by one, for the two-color file
    keys: list[Key] = field(default_factory=list)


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


# ------------------------------------------------------------ clicker range


def _legend(ch: str, font: dict) -> str:
    """Which keycaps exist is decided by the CAD, not by the font."""
    c = clean_text(ch, font).upper()
    if len(c) != 1 or c not in letter_set():
        raise DesignError("unsupported_character", f"Clicker keycaps come in {letter_set()[0]} to {letter_set()[-1]} only.")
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


def clicker_body(n: int) -> trimesh.Trimesh:
    """n switch modules plus the keyring tab, welded into one printable solid.

    Neighbours overlap by a wall thickness and the tab meets the first module on a
    shared face, so this is a boolean union of the shop's own modules rather than
    anything re-modelled. The result already stands the way it prints.
    """
    lay = clicker_layout(n)
    pieces = []
    for x in lay.xs:
        piece = part("base_module")
        piece.apply_translation([x, 0, 0])
        pieces.append(piece)
    # The tab is modelled against a module at the origin, so it follows the first one.
    tab = part("ring_tab")
    tab.apply_translation([lay.xs[0], 0, 0])
    return union([*pieces, tab])


def _assemble(product: str, text: str, font: str) -> Generated:
    f = bake(font)
    k = params()["keycap"]
    chars = [_legend(ch, f) for ch in text]
    n = max(len(chars), 1)
    lay = clicker_layout(n)
    if lay.length > max_length():
        raise DesignError(
            "too_long",
            f"{n} keys would be {lay.length:.0f} mm long. The longest we can print is {max_length():.0f} mm.",
        )

    body = clicker_body(n)
    cap_h = parts_data()["keycap"]["size"][2]
    top_z = parts_data()["letter"]["z"]
    deep, proud = params()["legend"]["depth"], params()["legend"]["raise"]

    def moved(mesh: trimesh.Trimesh, to: list[float]) -> trimesh.Trimesh:
        m = mesh.copy()
        m.apply_translation(to)
        return m

    # A letter is set into its cap and stands a little above it: the cap has a pocket, the
    # letter fills it exactly and goes on past the face. A raised letter can't lie on the
    # bed, so lettered caps print face up. The skirt and the stem both start on the bed and
    # the roof only spans the 5 mm between them, so that needs no supports. A blank cap
    # still prints face down, for the bed's own finish.
    caps, legends, bed_caps, bed_legends, keys = [], [], [], [], []
    for i, x in enumerate(lay.xs):
        cap = part("keycap_round")
        bed = [(i % 5) * (lay.depth - 1), -(i // 5) * (lay.depth - 1), 0]
        if i < len(chars):
            shape = legend(chars[i], font)
            cap = subtract(cap, [extrude(shape, top_z - deep, top_z + 1)])
            letter = extrude(shape, top_z - deep, top_z + proud)
            legends.append(moved(letter, [x, 0, lay.seat_z]))
            bed_legends.append(moved(letter, bed))
            keys.append(Key(chars[i], cap, letter, (bed[0], bed[1])))
        caps.append(moved(cap, [x, 0, lay.seat_z]))
        bed_caps.append(moved(cap if chars else _flip(cap, cap_h), bed))

    cat = trimesh.util.concatenate
    print_parts = {"body": body, "button": cat(bed_caps)}
    scene = {"body": body, "button": cat(caps), "switch": _switches(lay.xs, lay.plate_z)}
    bodies: dict[str, int | None] = {"body": 1, "button": n}
    if legends:
        print_parts["legend"] = cat(bed_legends)
        scene["legend"] = cat(legends)
        bodies["legend"] = len(legends)
    return _finish(Generated(product, "".join(chars) or "plain", print_parts, scene, keys=keys), bodies)


def clicker(initial: str | None = None, font: str = "fredoka-one") -> Generated:
    """One switch module with the keyring tab, optionally lettered."""
    return _assemble("clicker", (initial or "")[:1], font)


def name_clicker(text: str, font: str = "fredoka-one") -> Generated:
    f = bake(font)
    text = clean_text(text, f).upper()
    if not text:
        raise DesignError("empty_text", "Enter a name to personalize.")
    if " " in text:
        raise DesignError("unsupported_character", "Name clickers can't have spaces. Each key holds one letter.")
    return _assemble("name-clicker", text, font)
