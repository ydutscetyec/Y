#!/usr/bin/env python3
"""Turn the shop's own CAD in assets/cad/ into the parts the site builds from.

    python scripts/import_cad.py            rewrite backend/app/geometry/parts/
    python scripts/import_cad.py --check    fail if that copy is out of date (CI)

Everything the clicker range is made of comes out of this script: the switch module,
the keyring tab and the round keycap are carried through as meshes, and the 26 letters
become 2-D outlines that get extruded 0.6 mm onto a keycap. Nothing is re-modelled, so
what a customer previews and what the printer gets are the shop's own geometry.

Every dimension below is measured from the files and checked, not typed in. If a CAD
change moves something the site depends on, the matching check fails here rather than
silently shipping a part that no longer fits a switch.

Reading the STEP file needs cadquery-ocp (a dev dependency; see backend/requirements-dev.txt).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import trimesh
from shapely.geometry import Polygon

ROOT = Path(__file__).resolve().parent.parent
CAD = ROOT / "assets/cad"
OUT = ROOT / "backend/app/geometry/parts"

# What the site relies on. A CAD change that moves any of these should be noticed.
EXPECT = {
    "module_size": (25.0, 25.0, 17.0),
    "pitch": 23.5,          # neighbours overlap by one 1.5 mm wall
    "switch_pocket": 14.0,  # plate cut-out the switch presses into
    "keycap_size": (21.2, 21.2, 7.0),
    "letter_thickness": 0.6,
    "letters": 26,
}
TOL = 0.01  # mm; coarser than a 0.4 mm nozzle can place anyway


def fail(msg: str) -> None:
    sys.exit(f"import_cad: {msg}")


def near(a: float, b: float, tol: float = TOL) -> bool:
    return abs(a - b) <= tol


# --------------------------------------------------------------------------- STL side


def load_base() -> tuple[trimesh.Trimesh, trimesh.Trimesh]:
    """The one-key base splits into the switch module and the keyring tab."""
    scene = trimesh.load(CAD / "Name_Clicker_Base_1.stl")
    parts = sorted(scene.split(only_watertight=False), key=lambda p: -p.volume)
    if len(parts) != 2:
        fail(f"Name_Clicker_Base_1.stl holds {len(parts)} bodies, expected a module and a tab")
    module, tab = (trimesh.Trimesh(p.vertices, p.faces, process=True) for p in parts)
    for name, mesh in (("module", module), ("tab", tab)):
        if not mesh.is_watertight:
            fail(f"the {name} in Name_Clicker_Base_1.stl is not watertight")
    return module, tab


def section_rings(mesh: trimesh.Trimesh, z: float) -> list[Polygon]:
    """Closed loops of material where a horizontal plane cuts the mesh.

    Built from the cut's own 3-D polylines rather than trimesh's planar view, so the
    coordinates stay in the part's frame and positions can be read straight off.
    """
    cut = mesh.section(plane_origin=[0, 0, z], plane_normal=[0, 0, 1])
    if cut is None:
        return []
    loops = []
    for line in cut.discrete:
        if len(line) < 4:
            continue
        poly = Polygon(line[:, :2]).buffer(0)
        if poly.geom_type == "Polygon" and poly.area > 1e-6:
            loops.append(poly)
    depth = [sum(1 for j, other in enumerate(loops) if j != i and other.contains(poly))
             for i, poly in enumerate(loops)]
    out = []
    for i, poly in enumerate(loops):
        if depth[i] % 2:
            continue  # an odd depth means this loop is a hole in something else
        holes = [loops[j] for j in range(len(loops))
                 if depth[j] == depth[i] + 1 and poly.contains(loops[j])]
        out.append(Polygon(poly.exterior.coords, [h.exterior.coords for h in holes]))
    return out


def measure_module(module: trimesh.Trimesh) -> dict:
    size = module.extents
    if not all(near(a, b) for a, b in zip(size, EXPECT["module_size"])):
        fail(f"module is {size.round(3).tolist()} mm, expected {list(EXPECT['module_size'])}")

    # The switch pocket is the square hole in the boss that fills the lower cavity.
    boss = [p for p in section_rings(module, 4.0) if p.area > 200]
    if len(boss) != 1 or len(boss[0].interiors) != 1:
        fail("could not find the switch boss at z = 4 mm")
    hole = np.array(boss[0].interiors[0].bounds)
    pocket = float(hole[2] - hole[0])
    if not near(pocket, EXPECT["switch_pocket"]):
        fail(f"switch pocket is {pocket:.3f} mm, expected {EXPECT['switch_pocket']}")

    # Plate line: the first height above the boss where only the outer wall is left.
    # That rim is what a switch's shoulder rests on, so it sets where the keycap sits.
    plate_z = None
    for z in np.arange(4.0, 17.0, 0.05):
        if len(section_rings(module, float(z))) == 1:
            plate_z = round(float(z), 2)
            break
    if plate_z is None:
        fail("the module never opens out above the switch boss")

    wall = [p for p in section_rings(module, plate_z + 2.0)]
    if len(wall) != 1 or len(wall[0].interiors) != 1:
        fail(f"expected a single wall ring above z = {plate_z} mm")
    well = np.array(wall[0].interiors[0].bounds)
    well_w = float(well[2] - well[0])
    pocket_ring = [[round(float(x), 3), round(float(y), 3)] for x, y in boss[0].interiors[0].coords[:-1]]

    # Floor: the lowest height at which the cavity has opened up.
    floor = None
    for z in np.arange(0.05, 4.0, 0.05):
        if len(section_rings(module, float(z))) > 1:
            floor = round(float(z), 2)
            break
    if floor is None:
        fail("the module has no cavity above its floor")

    return {
        "size": [round(float(v), 3) for v in size],
        "plate_z": plate_z,
        "floor": floor,
        "pocket": round(pocket, 3),
        "pocket_outline": pocket_ring,
        "well": round(well_w, 3),
        "wall": round((float(size[0]) - well_w) / 2, 3),
    }


def measure_tab(tab: trimesh.Trimesh) -> dict:
    """The keyring hole is the single bore through the tab."""
    bounds = tab.bounds
    found = []
    for z in np.arange(float(bounds[0][2]) + 0.1, float(bounds[1][2]), 0.1):
        for ring in section_rings(tab, float(z)):
            for inner in ring.interiors:
                b = np.array(inner.bounds)
                found.append((float(z), (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b[2] - b[0]))
    if not found:
        fail("no keyring hole in the tab")
    diameters = [f[3] for f in found]
    if max(diameters) - min(diameters) > TOL:
        fail("the keyring hole is not a straight bore")
    mid = found[len(found) // 2]
    return {
        "hole_d": round(float(np.mean(diameters)), 3),
        "hole_z": [round(found[0][0], 2), round(found[-1][0], 2)],
        # in the source frame; rotated into the site frame by caller
        "hole_src": [round(float(mid[1]), 3), round(float(mid[2]), 3)],
        "reach": round(float(bounds[1][1] - 12.5), 3),
        "bounds": [[round(float(v), 3) for v in bounds[0]], [round(float(v), 3) for v in bounds[1]]],
    }


# -------------------------------------------------------------------------- STEP side


def read_step(path: Path) -> list[dict]:
    try:
        from OCP.BRep import BRep_Tool
        from OCP.BRepGProp import BRepGProp
        from OCP.BRepMesh import BRepMesh_IncrementalMesh
        from OCP.GProp import GProp_GProps
        from OCP.IFSelect import IFSelect_ReturnStatus
        from OCP.STEPControl import STEPControl_Reader
        from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED, TopAbs_SOLID
        from OCP.TopExp import TopExp_Explorer
        from OCP.TopLoc import TopLoc_Location
        from OCP.TopoDS import TopoDS
    except ImportError:
        fail("reading the STEP file needs cadquery-ocp: pip install -r backend/requirements-cad.txt")

    reader = STEPControl_Reader()
    if reader.ReadFile(str(path)) != IFSelect_ReturnStatus.IFSelect_RetDone:
        fail(f"could not read {path.name}")
    reader.TransferRoots()
    shape = reader.OneShape()
    BRepMesh_IncrementalMesh(shape, 0.02, False, 0.2, True)

    solids = []
    walk = TopExp_Explorer(shape, TopAbs_SOLID)
    while walk.More():
        solids.append(TopoDS.Solid(walk.Current()))
        walk.Next()

    out = []
    for solid in solids:
        points: list[tuple[float, float, float]] = []
        faces: list[tuple[int, int, int]] = []
        walk = TopExp_Explorer(solid, TopAbs_FACE)
        while walk.More():
            face = TopoDS.Face(walk.Current())
            walk.Next()
            loc = TopLoc_Location()
            tri = BRep_Tool.Triangulation_s(face, loc)
            if tri is None:
                continue
            placed = loc.Transformation()
            base = len(points)
            for i in range(1, tri.NbNodes() + 1):
                p = tri.Node(i).Transformed(placed)
                points.append((p.X(), p.Y(), p.Z()))
            flip = face.Orientation() == TopAbs_REVERSED
            for i in range(1, tri.NbTriangles() + 1):
                a, b, c = tri.Triangle(i).Get()
                if flip:
                    b, c = c, b
                faces.append((base + a - 1, base + b - 1, base + c - 1))
        props = GProp_GProps()
        BRepGProp.VolumeProperties_s(solid, props)
        mesh = trimesh.Trimesh(np.array(points), np.array(faces), process=True)
        out.append({"mesh": mesh, "volume": props.Mass()})
    return out


def split_alphabet(bodies: list[dict]) -> tuple[trimesh.Trimesh, dict[str, trimesh.Trimesh]]:
    """Keycaps are the 26 identical big solids; letters are the thin ones on top of them.

    The sheet is laid out A-Z row by row, so a body's grid cell is its letter.
    """
    caps = [b for b in bodies if near(b["mesh"].extents[2], EXPECT["keycap_size"][2], 0.05)]
    letters = [b for b in bodies if near(b["mesh"].extents[2], EXPECT["letter_thickness"], 0.02)]
    if len(caps) != EXPECT["letters"] or len(letters) != EXPECT["letters"]:
        fail(f"A-Z_Round.step holds {len(caps)} keycaps and {len(letters)} letters, expected 26 of each")

    for b in caps:
        size = b["mesh"].extents
        if not all(near(a, e, 0.05) for a, e in zip(size, EXPECT["keycap_size"])):
            fail(f"a keycap is {size.round(3).tolist()} mm, expected {list(EXPECT['keycap_size'])}")

    cells = sorted({round(float(b["mesh"].bounds[0][0]), 1) for b in caps})
    rows = sorted({round(float(b["mesh"].bounds[0][1]), 1) for b in caps}, reverse=True)

    def cell_of(body: dict, pad_x: float, pad_y: float) -> tuple[int, int]:
        lo = body["mesh"].bounds[0]
        col = min(range(len(cells)), key=lambda i: abs(lo[0] - cells[i] - pad_x))
        row = min(range(len(rows)), key=lambda i: abs(lo[1] - rows[i] - pad_y))
        return row, col

    ordered = sorted(letters, key=lambda b: cell_of(b, 2.0, 4.0))
    by_cell = {cell_of(b, 0.0, 0.0): b for b in caps}
    if len(by_cell) != EXPECT["letters"]:
        fail("two keycaps landed in the same grid cell")

    named: dict[str, trimesh.Trimesh] = {}
    for letter, body in zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", ordered):
        cell = cell_of(body, 2.0, 4.0)
        cap = by_cell.get(cell)
        if cap is None:
            fail(f"the letter in cell {cell} has no keycap under it")
        centre = cap["mesh"].bounds[0][:2] + np.array(EXPECT["keycap_size"][:2]) / 2
        mesh = body["mesh"].copy()
        mesh.apply_translation([-centre[0], -centre[1], -cap["mesh"].bounds[0][2]])
        named[letter] = mesh

    keycap = caps[0]["mesh"].copy()
    lo = keycap.bounds[0]
    keycap.apply_translation([-(lo[0] + EXPECT["keycap_size"][0] / 2), -(lo[1] + EXPECT["keycap_size"][1] / 2), -lo[2]])
    return keycap, named


def flat_outline(mesh: trimesh.Trimesh, z: float, tol: float = 0.008) -> list[dict]:
    """The polygon a flat face makes, as one outer ring and its holes."""
    on_plane = np.abs(mesh.vertices[:, 2] - z) < 1e-4
    faces = mesh.faces[on_plane[mesh.faces].all(axis=1)]
    if not len(faces):
        fail(f"no flat face at z = {z} mm")
    edges = np.sort(faces[:, [0, 1, 1, 2, 2, 0]].reshape(-1, 2), axis=1)
    uniq, counts = np.unique(edges, axis=0, return_counts=True)
    border = uniq[counts == 1]

    neighbours: dict[int, list[int]] = {}
    for a, b in border:
        neighbours.setdefault(int(a), []).append(int(b))
        neighbours.setdefault(int(b), []).append(int(a))
    if any(len(v) != 2 for v in neighbours.values()):
        fail(f"the face at z = {z} mm has a frayed outline")

    rings: list[Polygon] = []
    seen: set[int] = set()
    for start in neighbours:
        if start in seen:
            continue
        ring, node, prev = [start], neighbours[start][0], start
        seen.add(start)
        while node != start:
            seen.add(node)
            ring.append(node)
            a, b = neighbours[node]
            node, prev = (b if a == prev else a), node
        poly = Polygon(mesh.vertices[ring][:, :2]).buffer(0).simplify(tol)
        if poly.area > 1e-6:
            rings.append(poly)

    rings.sort(key=lambda p: -p.area)
    outer, holes = rings[0], rings[1:]
    for hole in holes:
        if not outer.contains(hole):
            fail(f"the face at z = {z} mm has two separate islands")
    shape = Polygon(outer.exterior.coords, [h.exterior.coords for h in holes])
    return [{
        "outer": [[round(float(x), 3), round(float(y), 3)] for x, y in shape.exterior.coords[:-1]],
        "holes": [[[round(float(x), 3), round(float(y), 3)] for x, y in h.coords[:-1]] for h in shape.interiors],
    }]


def silhouette(mesh: trimesh.Trimesh, tol: float = 0.01) -> list[list[float]]:
    """What the part covers seen from above."""
    from shapely.ops import unary_union

    flat = mesh.triangles[:, :, :2]
    e1, e2 = flat[:, 1] - flat[:, 0], flat[:, 2] - flat[:, 0]
    keep = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) > 1e-9
    tris = [Polygon(t) for t in flat[keep]]

    shape = unary_union(tris).buffer(0.001).buffer(-0.001).simplify(tol)
    if shape.geom_type != "Polygon":
        shape = max(shape.geoms, key=lambda g: g.area)
    return [[round(float(x), 3), round(float(y), 3)] for x, y in shape.exterior.coords[:-1]]


# ----------------------------------------------------------------------------- output

# Length runs along +X with the keyring at −X, so a name reads left to right.
# The CAD tiles along −Y, so everything but the keycaps and letters turns a quarter turn.
TURN = trimesh.transformations.rotation_matrix(np.pi / 2, [0, 0, 1])


def verify_tiling(module: trimesh.Trimesh, tab: trimesh.Trimesh, pitch: float) -> None:
    """Re-tile the single module and check it against the shop's own 2- and 3-key files."""
    for count, name in ((2, "Name_Clicker_Base_2.stl"), (3, "Name_Clicker_Base_3.stl")):
        theirs = trimesh.load(CAD / name)
        built = [tab] + [module.copy().apply_translation([0, -pitch * i, 0]) for i in range(count)]
        mine_lo = np.min([m.bounds[0] for m in built], axis=0)
        mine_hi = np.max([m.bounds[1] for m in built], axis=0)
        if not np.allclose(mine_lo, theirs.bounds[0], atol=TOL) or not np.allclose(mine_hi, theirs.bounds[1], atol=TOL):
            fail(f"tiling at {pitch} mm does not reproduce {name}")
        if abs(sum(m.volume for m in built) - theirs.volume) > 0.5:
            fail(f"tiled volume does not match {name}")


def build() -> tuple[dict, dict[str, trimesh.Trimesh]]:
    module, tab = load_base()
    mod = measure_module(module)
    tabm = measure_tab(tab)
    verify_tiling(module, tab, EXPECT["pitch"])

    bodies = read_step(CAD / "A-Z_Round.step")
    keycap, letters = split_alphabet(bodies)

    module_site = module.copy().apply_transform(TURN)
    tab_site = tab.copy().apply_transform(TURN)
    turn = lambda ring: [[-y, x] for x, y in ring]  # noqa: E731  same quarter turn, in 2-D
    hole = [round(-tabm["hole_src"][1], 3), round(tabm["hole_src"][0], 3)]
    mod["pocket_outline"] = turn(mod["pocket_outline"])

    cap_top = round(float(keycap.bounds[1][2]), 3)
    letter_polys = {}
    for ch, mesh in letters.items():
        top = float(mesh.bounds[1][2])
        letter_polys[ch] = flat_outline(mesh, top)

    parts = {
        "_source": "generated by scripts/import_cad.py from assets/cad — do not edit",
        "frame": "millimetres; length along +X, keyring at -X, keycaps face +Z, module 0 centred on the origin",
        "module": {
            **mod,
            "pitch": EXPECT["pitch"],
            "outline": silhouette(module_site),
            "well_outline": flat_outline(module_site, float(module_site.bounds[1][2]))[0]["holes"][0],
        },
        "tab": {
            "hole": hole,
            "hole_d": tabm["hole_d"],
            "hole_z": tabm["hole_z"],
            "reach": tabm["reach"],
            # how far the tab reaches past the hole, so the preview knows which part
            # of the split ring is hidden behind it
            "rim": round(abs(float(tab_site.bounds[0][0]) - hole[0]), 3),
            "outline": silhouette(tab_site),
        },
        "keycap": {
            "size": [round(float(v), 3) for v in keycap.extents],
            "top_z": cap_top,
            "base_outline": silhouette(keycap),
            "top_outline": flat_outline(keycap, cap_top)[0]["outer"],
        },
        "letter": {"thickness": EXPECT["letter_thickness"], "z": cap_top, "shapes": letter_polys},
    }
    meshes = {"base_module": module_site, "ring_tab": tab_site, "keycap_round": keycap}
    return parts, meshes


def main() -> None:
    parts, meshes = build()
    files = {"parts.json": json.dumps(parts, indent=1, ensure_ascii=False) + "\n"}
    blobs = {f"{name}.stl": trimesh.exchange.stl.export_stl(mesh) for name, mesh in meshes.items()}

    stale = [n for n, text in files.items() if not (OUT / n).exists() or (OUT / n).read_text("utf-8") != text]
    stale += [n for n, data in blobs.items() if not (OUT / n).exists() or (OUT / n).read_bytes() != data]

    if "--check" in sys.argv:
        if stale:
            sys.exit(f"Out of date: {', '.join(stale)}. Run python scripts/import_cad.py")
        print("Imported parts are up to date with assets/cad")
        return

    OUT.mkdir(parents=True, exist_ok=True)
    for name in stale:
        if name in files:
            (OUT / name).write_text(files[name], encoding="utf-8")
        else:
            (OUT / name).write_bytes(blobs[name])
    print("Wrote", ", ".join(stale) or "nothing (already current)")
    m = parts["module"]
    print(f"  module {m['size']} mm, pitch {m['pitch']} mm, plate at z = {m['plate_z']} mm")
    print(f"  keycap {parts['keycap']['size']} mm, {len(parts['letter']['shapes'])} letters")


if __name__ == "__main__":
    main()
