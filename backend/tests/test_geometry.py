import io
import json

import manifold3d
import numpy as np
import pytest
import trimesh

from app.export import glb, stl_files
from app.geometry.errors import DesignError
from app.geometry.generators import clicker, name_clicker, name_keychain
from app.geometry.params import params


def loops(mesh, z):
    """(w, h, cx, cy) of every closed loop at height z, largest first.

    Uses the boolean kernel: trimesh's own section().to_2D() joins neighbouring
    square cutouts into one loop on these meshes.
    """
    solid = manifold3d.Manifold(
        manifold3d.Mesh(vert_properties=np.array(mesh.vertices, np.float32), tri_verts=np.array(mesh.faces, np.uint32))
    )
    boxes = [(np.min(p, 0), np.max(p, 0)) for p in map(np.array, solid.slice(z).to_polygons())]
    out = [(*(hi - lo), *((hi + lo) / 2)) for lo, hi in boxes]
    return sorted(out, key=lambda b: -b[0] * b[1])


@pytest.mark.parametrize(
    "name",
    # Lisha: dotted letter. Ylly/Vyne/TAWIL/Wynter/J: tab used to detach. Rest: apostrophe, space, accents.
    ["Lisha", "Ylly", "Vyne", "TAWIL", "Wynter", "J", "Jovely", "Ma'am Tan", "Sir Lau", "Ñino", "José", "Jean-Luc", "Christopher"],
)
def test_keychain_is_printable(name):
    g = name_keychain(name)
    assert g.report["plate"]["bodies"] == 1
    for mesh in g.print_parts.values():
        assert mesh.is_watertight and mesh.volume > 0
        assert mesh.bounds[0][2] == pytest.approx(0, abs=1e-6)  # sits on the bed


def test_letters_do_not_collide_with_plate():
    g = name_keychain("Bernard")
    overlap = trimesh.boolean.intersection([g.assembly["plate"], g.assembly["letters"]], engine="manifold")
    assert abs(overlap.volume) < 1e-3


def test_back_is_solid_except_the_ring_hole():
    found = loops(name_keychain("BOB").print_parts["plate"], 0.4)
    assert len(found) == 2  # outline and ring hole, no see-through counters
    assert found[1][0] == pytest.approx(4.5, abs=0.02)


def test_ring_hole_survives_awkward_first_letters():
    for name in ("Ylly", "Vyne", "TAWIL", "Jo", "Wynter"):
        found = loops(name_keychain(name).print_parts["plate"], 0.4)
        assert len(found) == 2 and found[1][0] == pytest.approx(4.5, abs=0.02), name


@pytest.mark.parametrize("text,code", [("", "empty_text"), ("...", "empty_text"), ("Мария", "unsupported_character"), ("A😀", "unsupported_character"), ("Bernadette Christopher", "too_long")])
def test_keychain_rejects(text, code):
    with pytest.raises(DesignError) as e:
        name_keychain(text)
    assert e.value.code == code


def test_name_clicker_body_matches_original_generator():
    # make_clicker_body_v1.py printed 142.3 x 20.0 x 11.5 mm, 9.2 cm3 for KRYSTAL
    r = name_clicker("Krystal").report["body"]
    assert r["size_mm"] == pytest.approx([142.3, 20.0, 11.5], abs=0.05)
    assert r["volume_cm3"] == pytest.approx(9.2, abs=0.05)


def test_clicker_body_matches_reference_stl():
    # measured from the reference rail: 24 x 24 (30 with tab) x 17 mm, 5.7 cm3
    r = clicker("R").report["body"]
    assert r["size_mm"] == pytest.approx([24, 30, 17], abs=0.05)
    assert r["volume_cm3"] == pytest.approx(5.7, abs=0.1)


def test_all_36_keycaps():
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789":
        g = clicker(ch)
        assert g.report["button"]["bodies"] == 1
        clash = trimesh.boolean.intersection([g.assembly["button"], g.assembly["legend"]], engine="manifold")
        assert abs(clash.volume) < 1e-3, ch


def test_keycap_clears_body_through_full_travel():
    g, travel = clicker("A"), params()["keycap"]["travel"]
    cap = g.assembly["button"].copy()
    cap.apply_translation([0, 0, -travel])
    assert abs(trimesh.boolean.intersection([cap, g.assembly["body"]], engine="manifold").volume) < 1e-3


def test_switch_cutouts():
    """14 mm square openings at 19.05 mm pitch, on the 1.5 mm plate MX clips need."""
    squares = [b for b in loops(name_clicker("ABC").print_parts["body"], 0.75) if b[0] == pytest.approx(14, abs=0.01)]
    assert len(squares) == 3 and all(b[1] == pytest.approx(14, abs=0.01) for b in squares)
    assert np.diff(sorted(b[2] for b in squares)) == pytest.approx([19.05, 19.05], abs=0.01)


@pytest.mark.parametrize("text,code", [("JO SE", "unsupported_character"), ("A-B", "unsupported_character"), ("ABCDEFGHIJK", "too_long")])
def test_name_clicker_rejects(text, code):
    with pytest.raises(DesignError) as e:
        name_clicker(text)
    assert e.value.code == code


@pytest.mark.parametrize("g,roles", [
    (lambda: name_keychain("Mika"), {"plate", "letters"}),
    (lambda: clicker("K"), {"body", "button", "legend", "switch"}),
    (lambda: name_clicker("LEO"), {"body", "button", "legend", "switch"}),
])
def test_exports_round_trip(g, roles):
    g = g()
    for name, data in stl_files(g).values():
        again = trimesh.load(io.BytesIO(data), file_type="stl")
        assert again.is_watertight and name.endswith(".stl")
    scene = trimesh.load(io.BytesIO(glb(g, {"plate": "#FF0000"})), file_type="glb")
    assert set(scene.geometry) == roles
    assert "switch" not in g.print_parts  # hardware is bought, not printed


def test_glb_materials_are_linear():
    """glTF colors are linear; writing sRGB values straight in makes every model look faded."""
    data = glb(clicker(), {"body": "#808080", "button": "#FFFFFF"})
    header = json.loads(data[20 : 20 + int.from_bytes(data[12:16], "little")])
    factors = {m["name"]: m["pbrMetallicRoughness"]["baseColorFactor"] for m in header["materials"]}
    assert factors["body"][:3] == pytest.approx([0.2159] * 3, abs=0.003)
    assert factors["button"][:3] == pytest.approx([1, 1, 1])
