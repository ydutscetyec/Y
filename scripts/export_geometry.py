#!/usr/bin/env python3
"""Copy the production dimensions and font outlines to the browser engine.

    python scripts/export_geometry.py           write frontend/src/lib/geometry/data
    python scripts/export_geometry.py --check   fail if that copy is out of date (CI)

Also writes parity.json: reference measurements taken from the Python layout that
the frontend tests compare the browser layout against.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.geometry.fonts import bake, clean_text, font_registry  # noqa: E402
from app.geometry.layout import keychain_layout, legend_shape, slot_centres  # noqa: E402
from app.geometry.params import params  # noqa: E402

OUT = ROOT / "frontend/src/lib/geometry/data"
NAMES = ["Lisha", "Ylly", "Vyne", "TAWIL", "Wynter", "J", "Jovely", "MARIA", "Ma'am Tan", "Sir Lau", "Ñino", "Jean-Luc", "Christopher", "BOB 8"]


def r(v):
    return round(float(v), 3)


def parity():
    f = bake("fredoka-one")
    keychains = []
    for name in NAMES:
        lay = keychain_layout(clean_text(name, f), f)
        keychains.append({
            "text": name,
            "size": [r(v) for v in lay.size],
            "area": r(lay.plate.area),
            "pocketArea": r(lay.pockets.area),
            "hole": [r(v) for v in lay.hole],
            "letters": [[r(v) for v in s.bounds] for _, s in lay.letters],
        })
    legends = [{"char": c, "bounds": [r(v) for v in legend_shape(c, f).bounds]} for c in "AIWM08"]
    slots = [{"n": n, "length": r(slot_centres(n)[0]), "xs": [r(x) for x in slot_centres(n)[1]]} for n in (1, 3, 10)]
    return {"keychains": keychains, "legends": legends, "slots": slots}


def main():
    dump = lambda d: json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n"  # noqa: E731
    files = {"params.json": json.dumps(params(), indent=2) + "\n", "parity.json": dump(parity())}
    for key in font_registry():
        files[f"{key}.json"] = dump(bake(key))
    stale = []
    for name, text in files.items():
        path = OUT / name
        if not path.exists() or path.read_text(encoding="utf-8") != text:
            stale.append(name)
    if "--check" in sys.argv:
        if stale:
            sys.exit(f"Out of date: {', '.join(stale)}. Run python scripts/export_geometry.py")
        print("Browser geometry data is up to date")
        return
    OUT.mkdir(parents=True, exist_ok=True)
    for name in stale:
        (OUT / name).write_text(files[name], encoding="utf-8")
    print("Wrote", ", ".join(stale) or "nothing (already current)")


if __name__ == "__main__":
    main()
