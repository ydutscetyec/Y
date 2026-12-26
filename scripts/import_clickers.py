#!/usr/bin/env python3
"""Read the bought-in clicker plates in assets/clickers and report what is on them.

    python scripts/import_clickers.py                 list every plate
    python scripts/import_clickers.py <file.3mf>      one plate, in detail
    python scripts/import_clickers.py <file.3mf> --stl OUT   write each object as STL

These are slicer projects, not models: the parts sit flat and apart on a print bed,
sometimes with the designer's own supports and several copies of a piece. This script
does the mechanical half of turning one into a product — applying each object's
placement, naming it, and saying how big it is, how heavy it is in triangles, and which
extruder, and therefore which colour, it was assigned.

Deciding which objects are the product, how they assemble and which colour each takes is
a judgement per design; this only lays the parts out so that decision can be made.

The files themselves are licensed to the shop and are not in git. See
assets/clickers/README.md for who made each one and on what terms.
"""
from __future__ import annotations

import re
import sys
import zipfile
from pathlib import Path

import numpy as np
import trimesh

ROOT = Path(__file__).resolve().parent.parent
PLATES = ROOT / "assets/clickers"


def _settings(z: zipfile.ZipFile) -> str:
    for name in ("Metadata/model_settings.config", "Metadata/creality.config"):
        try:
            return z.read(name).decode("utf-8", "ignore")
        except KeyError:
            continue
    return ""


def _labels(text: str) -> dict[str, tuple[str, int | None]]:
    """model object id -> (name, extruder), from the slicer's own settings.

    The slicer numbers its objects differently from the 3MF model, so the link is the
    part id it records inside each one rather than the object id itself.
    """
    out: dict[str, tuple[str, int | None]] = {}
    for oid, body in re.findall(r'<object id="(\d+)"[^>]*>(.*?)</object>', text, re.S):
        name = re.search(r'key="name"\s+value="([^"]*)"', body)
        extruder = re.search(r'key="extruder"\s+value="(\d+)"', body)
        label = (name.group(1) if name else f"object {oid}", int(extruder.group(1)) if extruder else None)
        out[oid] = label
        for part in re.findall(r'<part id="(\d+)"', body):
            out[part] = label
    return out


def objects(path: Path) -> list[dict]:
    """Every object on the plate, placed where the slicer put it."""
    with zipfile.ZipFile(path) as z:
        labels = _labels(_settings(z))
    scene = trimesh.load(path, force="scene")
    found = []
    for key, geom in scene.geometry.items():
        nodes = [n for n in scene.graph.nodes_geometry if scene.graph[n][1] == key]
        placed = geom.copy()
        if nodes:
            placed.apply_transform(scene.graph[nodes[0]][0])
        oid = re.sub(r"\D", "", key) or "0"
        # don't invent an extruder: a plate whose ids we can't match reports it unknown
        name, extruder = labels.get(oid, (key, None))
        found.append({
            "id": oid,
            "name": name,
            "extruder": extruder,
            "mesh": placed,
            "size": [round(float(v), 2) for v in placed.extents],
            "volume_cm3": round(float(placed.volume) / 1000, 3),
            "triangles": int(len(placed.faces)),
            "watertight": bool(placed.is_watertight),
        })
    return sorted(found, key=lambda o: -o["volume_cm3"])


def describe(path: Path, detail: bool) -> None:
    found = objects(path)
    total = sum(o["triangles"] for o in found)
    print(f"\n{path.name}  —  {len(found)} objects, {total:,} triangles")
    if not detail:
        return
    for o in found:
        flag = "" if o["watertight"] else "   NOT a closed solid"
        ex = o["extruder"] if o["extruder"] is not None else "?"
        print(f"  extruder {ex}  {o['name'][:30]:32} {str(o['size']):22}"
              f" {o['volume_cm3']:8.3f} cm3 {o['triangles']:8,} tris{flag}")
    print("  note: a plate holds supports and spare copies too; not every object is the product")


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not PLATES.exists() or not any(PLATES.glob("*.3mf")):
        sys.exit(f"No plates in {PLATES}. They are licensed files kept out of git; see that folder's README.")
    if not args:
        for p in sorted(PLATES.glob("*.3mf")):
            describe(p, detail=False)
        print("\nPass a file name for the objects on one plate.")
        return

    path = Path(args[0])
    if not path.exists():
        path = PLATES / args[0]
    describe(path, detail=True)

    if "--stl" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--stl") + 1])
        out.mkdir(parents=True, exist_ok=True)
        for o in objects(path):
            safe = re.sub(r"[^A-Za-z0-9._-]+", "-", o["name"]).strip("-") or o["id"]
            o["mesh"].export(out / f"{o['id']}-{safe}.stl")
        print(f"  wrote {len(objects(path))} STL files to {out}")


if __name__ == "__main__":
    main()
