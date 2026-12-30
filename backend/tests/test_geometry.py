import io
import json
import pathlib
import zipfile
from xml.etree import ElementTree

import manifold3d
import numpy as np
import pytest
import trimesh
from shapely.geometry import Polygon

from app.export import glb, keys_3mf, stl_files
from app.geometry.errors import DesignError
from app.geometry.fonts import bake, clean_text, font_registry
from app.geometry.generators import clicker, name_clicker, name_keychain
from app.geometry.layout import keychain_layout
from app.geometry.toppers import COARSE, FINE, SHAPES, sculpt, topper
from app.geometry.params import params
from app.geometry.parts import legend, letter, letter_set, part, parts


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


@pytest.mark.parametrize("key", list(font_registry()))
def test_every_font_prints(key):
    """A font nobody can print is worse than no choice at all."""
    p = params()["keychain"]
    for name in ("Mika", "Ni\u00f1o", "Jo"):
        g = name_keychain(name, key)
        assert g.report["plate"]["bodies"] == 1, (key, name)
        assert g.report["plate"]["size_mm"][2] > 0
        lay = keychain_layout(clean_text(name, bake(key)), bake(key))
        for ch, shape in lay.letters:
            thin = shape.buffer(-p["min_stroke"] / 2).is_empty
            assert not thin, f"{key}: '{ch}' is thinner than {p['min_stroke']} mm"


@pytest.mark.parametrize("shape", list(SHAPES))
def test_character_tops_are_printable(shape):
    """Y Technologies' own character tops, welded onto the shop's keycap."""
    t = topper(shape)
    assert t.is_watertight and t.body_count == 1
    assert t.volume > 0
    # must not grow wider than the keycap, or it would overhang the module's rim
    assert t.extents[0] == pytest.approx(21.2, abs=0.01)
    assert t.extents[1] == pytest.approx(21.2, abs=0.01)
    # the preview mesh is coarser, but it has to be the same object
    rough = sculpt(shape, COARSE)
    assert rough.is_watertight
    assert sorted(rough.extents) == pytest.approx(sorted(sculpt(shape, FINE).extents), abs=0.2)


CAD = pathlib.Path(__file__).resolve().parents[2] / "assets/cad"


def source_body(n: int) -> trimesh.Trimesh:
    """The shop's own n-key file, welded into one solid the way a slicer would."""
    scene = trimesh.load(CAD / f"Name_Clicker_Base_{n}.stl")
    return trimesh.boolean.union(list(scene.split(only_watertight=False)), engine="manifold")


@pytest.mark.parametrize("n,text", [(1, "A"), (2, "AB"), (3, "ABC")])
def test_clicker_body_is_the_shops_own_cad(n, text):
    """Built bodies must come out as the files in assets/cad, not near them."""
    theirs = source_body(n)
    mine = name_clicker(text).print_parts["body"] if n > 1 else clicker(text).print_parts["body"]
    # the site turns the run of keys a quarter turn so a name reads left to right,
    # so compare the three sizes rather than which axis each lies on
    assert sorted(mine.extents) == pytest.approx(sorted(theirs.extents), abs=0.001)
    assert mine.volume == pytest.approx(theirs.volume, rel=1e-4)


def test_clicker_grows_by_one_pitch_per_key():
    sizes = [clicker("A").report["body"]["size_mm"][0]] + [
        name_clicker("A" * n).report["body"]["size_mm"][0] for n in range(2, 6)
    ]
    assert np.diff(sizes) == pytest.approx([23.5] * 4, abs=0.01)
    assert sizes[0] == pytest.approx(29.75, abs=0.01)


def test_all_26_keycaps():
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        g = clicker(ch)
        assert g.report["button"]["bodies"] == 1
        assert g.report["legend"]["bodies"] == 1
        # the letter fills a pocket in the cap, with no gap and no overlap, and stands above the face
        cap, inset = g.assembly["button"], g.assembly["legend"]
        clash = trimesh.boolean.intersection([cap, inset], engine="manifold")
        assert abs(clash.volume) < 1e-3, ch
        above = letter(ch).area * params()["legend"]["raise"]
        assert cap.volume + inset.volume - above == pytest.approx(part("keycap_round").volume, abs=0.01), ch
        assert inset.bounds[1][2] - cap.bounds[1][2] == pytest.approx(params()["legend"]["raise"], abs=1e-6), ch


def test_letters_print_face_up_in_their_keys():
    """Skirt on the bed, letters on top and in place, everything on whole 0.2 mm layers."""
    g, k, top = name_clicker("JOSEPH", "lobster"), params()["legend"], parts()["keycap"]["size"][2]
    cap, inset = g.print_parts["button"], g.print_parts["legend"]
    assert cap.bounds[:, 2] == pytest.approx([0, top], abs=1e-6)
    assert inset.bounds[:, 2] == pytest.approx([top - k["depth"], top + k["raise"]], abs=1e-6)
    assert abs(trimesh.boolean.intersection([cap, inset], engine="manifold").volume) < 1e-3
    for z in inset.bounds[:, 2]:
        assert z / 0.2 == pytest.approx(round(z / 0.2), abs=1e-6)
    roof = top - 5.5
    assert k["depth"] <= roof - 0.4  # at least two layers of button under the letter
    assert k["depth"] + k["raise"] >= 0.8  # or a dark button shows through a light letter


def test_a_blank_key_still_prints_face_down():
    cap = clicker(None).print_parts["button"]
    face = [b for b in loops(cap, 0.05)]
    assert len(face) == 1 and face[0][0] < 18  # the small, closed top face, not the open skirt


def test_two_color_file():
    """One object per key, the button on filament 1 and the letter on filament 2."""
    g = name_clicker("ANA")
    name, data = keys_3mf(g, {"button": "#f8cb1c", "legend": "#10265b"})
    assert name == "ANA_buttons_with_letters.3mf"
    z = zipfile.ZipFile(io.BytesIO(data))
    assert {"[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model", "Metadata/model_settings.config"} == set(z.namelist())
    config = ElementTree.fromstring(z.read("Metadata/model_settings.config"))
    value = lambda e, key: next(m.get("value") for m in e.findall("metadata") if m.get("key") == key)  # noqa: E731
    keys = config.findall("object")
    assert [value(k, "name") for k in keys] == ["Key 1 A", "Key 2 N", "Key 3 A"]
    assert [[(value(p, "name"), value(p, "extruder")) for p in k.findall("part")] for k in keys] == [
        [("Button", "1"), (f"Letter {c}", "2")] for c in "ANA"
    ]
    # the numbers in the settings are the objects in the model
    model = ElementTree.fromstring(z.read("3D/3dmodel.model"))
    ns = "{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}"
    meshes = {o.get("id") for o in model.iter(f"{ns}object") if o.find(f"{ns}mesh") is not None}
    built = {o.get("id"): [c.get("objectid") for c in o.iter(f"{ns}component")] for o in model.iter(f"{ns}object") if o.find(f"{ns}components") is not None}
    assert {k.get("id"): [p.get("id") for p in k.findall("part")] for k in keys} == built
    assert {p for ps in built.values() for p in ps} == meshes and len(meshes) == 6
    assert [b.get("displaycolor") for b in model.iter(f"{ns}base")] == ["#F8CB1CFF", "#10265BFF"]
    # and what a slicer reads back is six closed solids that add up to three whole keycaps and what stands above them, on the bed
    solids = {
        o.get("id"): trimesh.Trimesh(
            [[float(v.get(c)) for c in "xyz"] for v in o.iter(f"{ns}vertex")],
            [[int(t.get(c)) for c in ("v1", "v2", "v3")] for t in o.iter(f"{ns}triangle")],
        )
        for o in model.iter(f"{ns}object") if o.get("id") in meshes
    }
    assert all(m.is_watertight and m.volume > 0 for m in solids.values())
    above = sum(letter(c).area for c in "ANA") * params()["legend"]["raise"]
    assert sum(m.volume for m in solids.values()) - above == pytest.approx(3 * part("keycap_round").volume, abs=0.1)
    half = parts()["keycap"]["size"][0] / 2
    for item in model.iter(f"{ns}item"):
        x, y, z_ = map(float, item.get("transform").split()[9:])
        assert half < x < params()["print"]["bed_x"] - half and half < y < params()["print"]["bed_y"] - half and z_ == 0


def test_no_two_color_file_without_letters():
    assert keys_3mf(clicker(None), {}) is None
    assert keys_3mf(name_keychain("Mika"), {}) is None


def test_letters_stay_on_the_keycap():
    cap = clicker("A").assembly["button"]
    top = cap.extents[0]
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        letter = clicker(ch).assembly["legend"]
        assert letter.extents[0] < top and letter.extents[1] < top, ch


@pytest.mark.parametrize("font", sorted(k for k, f in font_registry().items() if f.get("keycaps", True)))
def test_keycap_letters_print_in_every_font(font):
    """One piece, on the cap, and no stroke or gap thinner than the printer can lay down."""
    k = params()["legend"]
    face = Polygon(parts()["keycap"]["top_outline"])
    for ch in letter_set():
        shape = legend(ch, font)
        assert shape.geom_type == "Polygon" and shape.is_valid, ch
        assert face.contains(shape), f"{ch} overhangs the keycap"
        thin = shape.buffer(-k["min_stroke"] / 2 + 0.03)
        assert thin.geom_type == "Polygon" and not thin.is_empty, f"{ch} has a stroke under {k['min_stroke']} mm"
    g = name_clicker("NAME", font)
    assert g.report["legend"]["bodies"] == 4


def test_thin_scripts_are_kept_off_keycaps():
    with pytest.raises(DesignError) as e:
        clicker("A", "caveat")
    assert e.value.code == "unknown_font"


def test_the_default_keycap_letters_are_the_cad():
    for ch in letter_set():
        assert legend(ch, "fredoka-one").equals(letter(ch))
    assert not legend("A", "lobster").equals(letter("A"))


def test_keycap_clears_body_through_full_travel():
    g, travel = clicker("A"), params()["keycap"]["travel"]
    cap = g.assembly["button"].copy()
    cap.apply_translation([0, 0, -travel])
    assert abs(trimesh.boolean.intersection([cap, g.assembly["body"]], engine="manifold").volume) < 1e-3


def test_switch_cutouts():
    """14 mm square pockets at the CAD's 23.5 mm pitch, one per key."""
    squares = [b for b in loops(name_clicker("ABC").print_parts["body"], 4.0) if b[0] == pytest.approx(14, abs=0.01)]
    assert len(squares) == 3 and all(b[1] == pytest.approx(14, abs=0.01) for b in squares)
    assert np.diff(sorted(b[2] for b in squares)) == pytest.approx([23.5, 23.5], abs=0.01)


@pytest.mark.parametrize("text,code", [("JO SE", "unsupported_character"), ("A-B", "unsupported_character"), ("ROL7", "unsupported_character"), ("ABCDEFGHIJK", "too_long")])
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
