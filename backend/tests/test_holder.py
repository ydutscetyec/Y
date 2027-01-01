"""The roll-on holder has to fit a real bottle: 20.3 mm glass, 19.7 x 26.3 mm lid, 85.7 mm tall."""
import io
import re
import zipfile

import numpy as np
import pytest
import trimesh

from app.export import keys_3mf
from app.geometry.errors import DesignError
from app.geometry.fonts import bake, clean_text, font_registry
from app.geometry.generators import roll_on_holder
from app.geometry.layout import holder_layout
from app.geometry.params import params
from app.geometry.parts import holder_parts, part

GLASS, LID_H, TALL = 20.3, 26.3, 85.7
LID = 19.7 - 1.0  # what the cap is made for: the owner asked for a hole 1 mm narrower than the measured lid needs
TOPS = ["heart", "side"]


def along_x(d: float, x0: float, x1: float, grow: float = 0.0) -> trimesh.Trimesh:
    """A cylinder in the holder's bore, `grow` bigger all round."""
    m = trimesh.creation.cylinder(d / 2 + grow, x1 - x0, sections=144)
    m.apply_transform(trimesh.transformations.rotation_matrix(np.pi / 2, [0, 1, 0]))
    m.apply_translation([(x0 + x1) / 2, 0, holder_parts()["width"] / 2])
    return m


def shared(a, b) -> float:
    return abs(trimesh.boolean.intersection([a, b], engine="manifold").volume)


def test_sizes_are_the_shops_measurements():
    h = params()["holder"]
    assert (h["glass_d"], h["lid_d"], h["lid_h"], h["bottle_h"]) == (GLASS, 19.7, LID_H, TALL) and h["cap_tighten"] == 1.0


@pytest.mark.parametrize("top", TOPS)
def test_the_bottle_fits(top):
    floor, neck = 2.0, 2.0 + TALL - LID_H
    body, cap = part(f"holder_body_{top}"), part(f"holder_cap_{top}")
    glass, lid = (GLASS, floor, neck), (LID, neck, floor + TALL)
    for m in (body, cap):
        assert m.is_watertight and m.body_count == 1
        # past the ribs there is nothing in the way: 0.15 mm slimmer than the bottle goes in freely
        assert shared(m, along_x(*glass, -0.16)) < 0.01 and shared(m, along_x(*lid, -0.16)) < 0.01
    # the ribs hold the glass in the body and the lid in the cap
    assert shared(body, along_x(*glass)) > 20 and shared(cap, along_x(*lid)) > 10
    # and between the ribs the wall stays 0.3 mm away
    for m, d, x in ((body, GLASS, 30), (cap, LID, 72)):
        v = m.section(plane_origin=[x, 0, 0], plane_normal=[1, 0, 0]).vertices
        away = np.hypot(v[:, 1], v[:, 2] - holder_parts()["width"] / 2)
        bore = away[away < d / 2 + 0.6] - d / 2
        assert bore.max() == pytest.approx(0.3, abs=0.01) and bore.min() == pytest.approx(-0.15, abs=0.01)
    # room above the lid, so the cap closes
    assert shared(cap, along_x(LID - 1, neck, floor + TALL + 0.45)) < 0.01
    assert shared(cap, along_x(LID - 1, neck, floor + TALL + 0.7)) > 1
    # body and cap meet without overlapping
    assert body.bounds[1][0] == pytest.approx(cap.bounds[0][0], abs=1e-3) and shared(body, cap) < 1e-3


@pytest.mark.parametrize("top", TOPS)
def test_no_rib_hangs_in_the_air(top):
    """The body prints lying down. Straight under the name the bore has to be smooth."""
    m, mid = part(f"holder_body_{top}"), holder_parts()["width"] / 2
    roof = m.section(plane_origin=[30, 0, 0], plane_normal=[1, 0, 0]).vertices
    near = roof[(np.abs(roof[:, 1]) < 3) & (roof[:, 2] > mid) & (roof[:, 2] < 2 * mid - 1)]
    assert np.hypot(near[:, 1], near[:, 2] - mid).min() > GLASS / 2 + 0.28


@pytest.mark.parametrize("top", TOPS)
@pytest.mark.parametrize("font", sorted(font_registry()))
def test_names_print_in_every_font(font, top):
    h, info = params()["holder"], holder_parts()
    lay = holder_layout("Hylenne", bake(font), top, True)
    for s in lay.name:
        x0, y0, x1, y1 = s.bounds
        assert s.is_valid and x0 > h["end_gap"] - 0.05 and x1 < lay.body - h["end_gap"] + 0.05
        assert max(-y0, y1) < info["width"] / 2 - info["tops"][top]["corner"] - h["side_gap"] + 0.05
        assert not s.buffer(-0.2).is_empty
    g = roll_on_holder("Hylenne", font, top, True)
    assert set(g.report) == {"body", "letters", "cap"} | ({"heart"} if top == "heart" else set())
    assert all(m.bounds[0][2] == pytest.approx(0, abs=1e-3) for r, m in g.print_parts.items() if r != "letters")


def test_the_name_sits_on_whole_layers():
    g, h = roll_on_holder("Rol"), params()["holder"]
    face = g.print_parts["body"].bounds[1][2]
    lo, hi = g.print_parts["letters"].bounds[:, 2]
    assert face == pytest.approx(25.0, abs=1e-3)
    for z in (lo, face, hi):
        assert round(z / 0.2, 3) == pytest.approx(round(z / 0.2))
    assert (face - lo, hi - face) == (pytest.approx(h["depth"], abs=1e-3), pytest.approx(h["raise"], abs=1e-3))
    assert shared(g.print_parts["body"], g.print_parts["letters"]) < 1e-3


def test_assembled_length_and_size():
    assert np.vstack([m.bounds for m in roll_on_holder("Rol", top="side").assembly.values()])[:, 0].max() * 2 == pytest.approx(90.7, abs=0.05)
    assert roll_on_holder("Rol", top="heart").assembly["heart"].extents[2] == pytest.approx(12, abs=0.1)


def test_two_color_file():
    g = roll_on_holder("Ma'am Tan", "bebas-neue", "side")
    name, data = keys_3mf(g, {"body": "#102030", "letters": "#ffffff"})
    assert name == "Ma-am-Tan_body_with_name.3mf"
    z = zipfile.ZipFile(io.BytesIO(data))
    model, config = z.read("3D/3dmodel.model").decode(), z.read("Metadata/model_settings.config").decode()
    assert model.count("<mesh>") == 2 and "#102030FF" in model and "#FFFFFFFF" in model
    assert re.findall(r'<part.*?"extruder" value="(\d)"', config, re.S) == ["1", "2"]


@pytest.mark.parametrize("text,font,code", [("", "caveat", "empty_text"), ("...", "caveat", "empty_text"), ("Мария", "caveat", "unsupported_character"), ("Christopher John", "bungee", "too_long")])
def test_refusals(text, font, code):
    with pytest.raises(DesignError) as e:
        roll_on_holder(text, font)
    assert e.value.code == code


def test_accents_and_spaces():
    f = bake("caveat")
    assert len(holder_layout(clean_text("Niño  Jr", f), f, "side").name) >= 6
