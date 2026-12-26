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

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.geometry.fonts import bake, clean_text, font_registry  # noqa: E402
from app.geometry.layout import clicker_layout, keychain_layout, max_keys  # noqa: E402
from app.geometry.params import params  # noqa: E402
from app.geometry.parts import part, parts  # noqa: E402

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
    return {"keychains": keychains, "clickers": clickers, "maxKeys": max_keys()}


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
    for name in ("ring_tab", "keycap_round"):
        mesh = part(name)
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


# How far a re-bake may drift from the committed copy and still count as current.
# Outlines and layouts come out of floating point, and a different machine can land a
# coordinate a hair either side of a rounding boundary. Byte equality would fail CI for
# a difference far smaller than the printer can place; these are in font units for
# glyphs (one unit is about 16 microns on a printed letter) and millimetres elsewhere.
DRIFT = {"parity.json": 0.02, "meshes.json": 0.002}
GLYPH_DRIFT = 1.0


def matches(fresh, saved, tol: float) -> bool:
    """Same shape, and every number within tol."""
    if isinstance(fresh, (int, float)) and isinstance(saved, (int, float)) and not isinstance(fresh, bool):
        return abs(float(fresh) - float(saved)) <= tol
    if isinstance(fresh, dict) and isinstance(saved, dict):
        return fresh.keys() == saved.keys() and all(matches(fresh[k], saved[k], tol) for k in fresh)
    if isinstance(fresh, list) and isinstance(saved, list):
        return len(fresh) == len(saved) and all(matches(a, b, tol) for a, b in zip(fresh, saved))
    return fresh == saved


def current(name: str, text: str) -> bool:
    path = OUT / name
    if not path.exists():
        return False
    on_disk = path.read_text(encoding="utf-8")
    if on_disk == text:
        return True
    # params and parts are copied through, so they must match exactly; the rest is baked
    tol = 0.0 if name in ("params.json", "parts.json") else DRIFT.get(name, GLYPH_DRIFT)
    try:
        return matches(json.loads(text), json.loads(on_disk), tol)
    except json.JSONDecodeError:
        return False


def main():
    dump = lambda d: json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n"  # noqa: E731
    files = {
        "params.json": json.dumps(params(), indent=2) + "\n",
        "parts.json": dump(parts()),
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
