#!/usr/bin/env python3
"""Copy the production dimensions and font outlines to the browser engine.

    python scripts/export_geometry.py           write frontend/src/lib/geometry/data
    python scripts/export_geometry.py --check   fail if that copy is out of date (CI)

Also writes parity.json: reference measurements taken from the Python layout that
the frontend tests compare the browser layout against.
"""
import base64
import json
import sys
from pathlib import Path

import numpy as np
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.geometry.fonts import bake, clean_text, font_registry  # noqa: E402
from app.geometry.layout import clicker_layout, holder_layout, keychain_layout, max_keys  # noqa: E402
from app.geometry.params import params  # noqa: E402
from app.geometry.parts import CAD_FONT, holder_parts, legend, letter_set, part, parts  # noqa: E402

OUT = ROOT / "frontend/src/lib/geometry/data"
NAMES = ["Lisha", "Ylly", "Vyne", "TAWIL", "Wynter", "J", "Jovely", "MARIA", "Ma'am Tan", "Sir Lau", "Ñino", "Jean-Luc", "Christopher", "BOB 8"]


def r(v):
    return round(float(v), 3)


def parity():
    keychains = []
    # every font, so a new one cannot quietly disagree between the two engines
    for key in font_registry():
        f = bake(key)
        for name in NAMES if key == "fredoka-one" else NAMES[:4]:
            lay = keychain_layout(clean_text(name, f), f)
            keychains.append({
                "font": key,
                "text": name,
                "size": [r(v) for v in lay.size],
                "area": r(lay.plate.area),
                "pocketArea": r(lay.pockets.area),
                "hole": [r(v) for v in lay.hole],
                "letters": [[r(v) for v in s.bounds] for _, s in lay.letters],
            })
    clickers = []
    for n in (1, 2, 3, 7, max_keys()):
        lay = clicker_layout(n)
        clickers.append({
            "n": n,
            "length": r(lay.length),
            "height": r(lay.height),
            "xs": [r(x) for x in lay.xs],
            "hole": [r(v) for v in lay.hole],
            "seatZ": r(lay.seat_z),
            "bounds": [r(lay.min_x), r(lay.max_x)],
        })
    legends = {
        key: {ch: {"bounds": [r(v) for v in legend(ch, key).bounds], "area": r(legend(ch, key).area), "holes": len(legend(ch, key).interiors)} for ch in letter_set()}
        for key, f in font_registry().items() if key != CAD_FONT and f.get("keycaps", True)
    }
    holders = []
    for key in font_registry():
        f = bake(key)
        for name, top, flower in (("Lisha", "heart", True), ("Ma'am Tan", "side", False), ("Jean-Luc", "side", True)):
            lay = holder_layout(clean_text(name, f), f, top, flower)
            holders.append({
                "font": key, "text": name, "top": top, "flower": flower, "length": r(lay.length), "cap": r(lay.cap), "pieces": len(lay.name),
                "holes": sum(len(s.interiors) for s in lay.name), "area": r(sum(s.area for s in lay.name)),
                "bounds": [r(v) for v in unary_union(lay.name).bounds],
            })
    return {"holders": holders, "keychains": keychains, "clickers": clickers, "legends": legends, "maxKeys": max_keys()}


def meshes() -> dict:
    """The imported parts the 3-D preview instances, packed small enough to ship.

    Only the parts that appear once per design are here. The switch module is drawn
    from its traced profiles instead, because tiled copies share a wall and would
    leave two coincident faces fighting over every joint.

    Positions are float32 and indices are the narrowest integer that fits, both
    base64'd. Normals are computed per face in the browser, which is what gives the
    printed look, so they are not shipped.
    """
    out = {}
    holder = [f"holder_{k}" for k in ("body_heart", "body_side", "cap_heart", "cap_side", "heart_front", "heart_back")]
    for name in ("ring_tab", "keycap_round", *holder):
        # the holder comes with a lighter copy, cut less finely, for looking at
        mesh = part(f"{name}_view" if name in holder else name)
        v = np.asarray(mesh.vertices, dtype=np.float32)
        f = np.asarray(mesh.faces)
        wide = len(v) > 65535
        idx = f.astype(np.uint32 if wide else np.uint16).ravel()
        out[name] = {
            "vertices": len(v),
            "triangles": len(f),
            "bits": 32 if wide else 16,
            "position": base64.b64encode(v.ravel().tobytes()).decode(),
            "index": base64.b64encode(idx.tobytes()).decode(),
        }
    return out


# Is the committed browser copy still the one the service would produce?
#
# Not byte for byte. Flattening a curve and simplifying it run through floating point
# and through GEOS, and another machine can keep a different number of points on the
# same curve. That is a difference no printer could place, and failing CI over it would
# only teach people to ignore CI. So each letter is compared as a shape: the same
# advance, the same islands and counters, and the same size and area within a whisker.
# A font swapped, rescaled, re-charactered or baked to different dimensions still fails.
BBOX_DRIFT = 2.0        # font units; one is about 16 microns on a printed letter
AREA_DRIFT = 0.02       # 2%
PARITY_DRIFT = 0.01     # 1%, with a floor so near-zero figures don't trip it
PARITY_FLOOR = 0.05     # mm


def _ring_area(ring) -> float:
    a = 0.0
    for i, (x, y) in enumerate(ring):
        u, v = ring[(i + 1) % len(ring)]
        a += x * v - u * y
    return abs(a) / 2


def _glyph_shape(g) -> tuple:
    """What has to hold for two bakes of a letter to be the same letter."""
    xs = [x for poly in g["polys"] for ring in poly for x, _ in ring]
    ys = [y for poly in g["polys"] for ring in poly for _, y in ring]
    area = sum(_ring_area(poly[0]) - sum(_ring_area(r) for r in poly[1:]) for poly in g["polys"])
    box = (min(xs), min(ys), max(xs), max(ys)) if xs else (0, 0, 0, 0)
    return g["adv"], len(g["polys"]), tuple(len(poly) for poly in g["polys"]), box, area


def _same_glyph(fresh, saved) -> bool:
    a_adv, a_n, a_rings, a_box, a_area = _glyph_shape(fresh)
    b_adv, b_n, b_rings, b_box, b_area = _glyph_shape(saved)
    if (a_adv, a_n, a_rings) != (b_adv, b_n, b_rings):
        return False
    if any(abs(p - q) > BBOX_DRIFT for p, q in zip(a_box, b_box)):
        return False
    return abs(a_area - b_area) <= AREA_DRIFT * max(a_area, b_area, 1.0)


def _same_font(fresh: dict, saved: dict) -> bool:
    if {k: fresh[k] for k in ("key", "label", "note", "upem", "cap")} != {k: saved[k] for k in ("key", "label", "note", "upem", "cap")}:
        return False
    if fresh["glyphs"].keys() != saved["glyphs"].keys():
        return False
    return all(_same_glyph(fresh["glyphs"][c], saved["glyphs"][c]) for c in fresh["glyphs"])


def _close(fresh, saved) -> bool:
    """Numbers within a relative whisker, everything else identical."""
    if isinstance(fresh, bool) or isinstance(saved, bool):
        return fresh == saved
    if isinstance(fresh, (int, float)) and isinstance(saved, (int, float)):
        return abs(fresh - saved) <= max(PARITY_FLOOR, PARITY_DRIFT * max(abs(fresh), abs(saved)))
    if isinstance(fresh, dict) and isinstance(saved, dict):
        return fresh.keys() == saved.keys() and all(_close(fresh[k], saved[k]) for k in fresh)
    if isinstance(fresh, list) and isinstance(saved, list):
        return len(fresh) == len(saved) and all(_close(a, b) for a, b in zip(fresh, saved))
    return fresh == saved


def current(name: str, text: str) -> bool:
    path = OUT / name
    if not path.exists():
        return False
    on_disk = path.read_text(encoding="utf-8")
    if on_disk == text:
        return True
    # params, parts and meshes are read or copied straight through, so they must match
    if name in ("params.json", "parts.json", "holder.json", "meshes.json"):
        return False
    try:
        fresh, saved = json.loads(text), json.loads(on_disk)
    except json.JSONDecodeError:
        return False
    if name == "parity.json":
        return _close(fresh, saved)
    return _same_font(fresh, saved)


def main():
    dump = lambda d: json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n"  # noqa: E731
    files = {
        "params.json": json.dumps(params(), indent=2) + "\n",
        "parts.json": dump(parts()),
        "holder.json": dump(holder_parts()),
        "meshes.json": dump(meshes()),
        "parity.json": dump(parity()),
    }
    for key in font_registry():
        files[f"{key}.json"] = dump(bake(key))

    if "--check" in sys.argv:
        stale = [n for n, text in files.items() if not current(n, text)]
        if stale:
            sys.exit(f"Out of date: {', '.join(stale)}. Run python scripts/export_geometry.py")
        print("Browser geometry data is up to date")
        return

    # writing is byte-exact, so the committed copy is always this machine's bake
    stale = [n for n, text in files.items() if not (OUT / n).exists() or (OUT / n).read_text(encoding="utf-8") != text]
    OUT.mkdir(parents=True, exist_ok=True)
    for name in stale:
        (OUT / name).write_text(files[name], encoding="utf-8")
    print("Wrote", ", ".join(stale) or "nothing (already current)")


if __name__ == "__main__":
    main()
