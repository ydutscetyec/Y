"""Character tops for the clicker. Original Y Technologies designs.

Every one of these is built here, from primitives, so the shop owns it outright.
None of it is traced from or derived from anyone else's model.

Each topper is welded onto the shop's own round keycap, so the part that has to
fit a switch is their proven CAD and only the shape above it is new. They are
drawn with their widest point at the bottom and nothing leaning out past about
45 degrees, so they print on an open-bed printer without supports.

Sizes are in millimetres, with z = 0 at the keycap's base.
"""
from __future__ import annotations

import numpy as np
import trimesh

from .errors import DesignError
from .mesh import subtract, union
from .parts import part, parts

# How far the shape reaches down into the cap, so the two weld into one solid.
BITE = 1.0

# The printed file gets the finer mesh; the browser gets the coarser one, which is
# the same shape to a tenth of a millimetre and a fraction of the download.
FINE, COARSE = "print", "preview"
_DETAIL = {FINE: (3, 48), COARSE: (2, 24)}
_detail = FINE


def _cap_top() -> float:
    return float(parts()["keycap"]["top_z"])


def _dome(rx: float, ry: float, rz: float, cut: float = 0.0) -> trimesh.Trimesh:
    """Half an ellipsoid standing on z = cut, flat underneath."""
    ball = trimesh.creation.icosphere(subdivisions=_DETAIL[_detail][0], radius=1.0)
    ball.apply_scale([rx, ry, rz])
    return ball.slice_plane([0, 0, cut], [0, 0, 1], cap=True)


def _ball(r: float, at) -> trimesh.Trimesh:
    b = trimesh.creation.icosphere(subdivisions=_DETAIL[_detail][0] - 1, radius=r)
    b.apply_translation(at)
    return b


def _tube(r_bottom: float, r_top: float, height: float, at=(0, 0, 0)) -> trimesh.Trimesh:
    """A round, gently flaring wall. Sections are cheap; keep it smooth."""
    n = _DETAIL[_detail][1]
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    low = np.c_[r_bottom * np.cos(a), r_bottom * np.sin(a), np.zeros(n)]
    high = np.c_[r_top * np.cos(a), r_top * np.sin(a), np.full(n, height)]
    v = np.vstack([low, high, [[0, 0, 0], [0, 0, height]]])
    f = []
    for i in range(n):
        j = (i + 1) % n
        f += [[i, j, n + j], [i, n + j, n + i], [2 * n, j, i], [2 * n + 1, n + i, n + j]]
    m = trimesh.Trimesh(v, np.array(f), process=True)
    m.apply_translation(at)
    return m


# ------------------------------------------------------------------ the shapes


def _on_dome(rx: float, ry: float, rz: float, x: float, z: float) -> float:
    """How far forward the dome's surface reaches at (x, z). Used to set eyes."""
    k = 1.0 - (x / rx) ** 2 - (z / rz) ** 2
    return -ry * np.sqrt(max(k, 0.0))


def _dumpling(z: float) -> trimesh.Trimesh:
    """A pleated half-dome: the siomai silhouette, pinched along its front edge."""
    rx, ry, rz = 8.9, 7.3, 8.8
    body = _dome(rx, ry, rz, cut=-BITE)
    pleats = []
    for t in np.linspace(-1.0, 1.0, 6):
        r = 2.55 - 0.45 * t * t
        x = 6.6 * np.sin(t * 1.02)
        pleats.append(_ball(r, [x, _on_dome(rx, ry, rz, x, 4.6) + 0.9, 4.6 - 1.1 * t * t]))
    shape = union([body, *pleats])
    shape.apply_translation([0, 0, z])
    return shape


def _matcha(z: float) -> trimesh.Trimesh:
    """A cup of matcha: flared sides, a rim, and foam standing proud of it."""
    cup = _tube(5.9, 7.8, 9.2, at=(0, 0, -BITE))
    rim = _tube(8.2, 8.2, 1.4, at=(0, 0, 7.9))
    foam = _dome(7.5, 7.5, 3.2, cut=0.0)
    foam.apply_translation([0, 0, 8.2])
    shape = union([cup, rim, foam])
    shape.apply_translation([0, 0, z])
    return shape


def _cat(z: float) -> trimesh.Trimesh:
    """A round head with two ears and two eyes pressed lightly into the face."""
    rx, ry, rz = 8.7, 7.5, 8.6
    head = _dome(rx, ry, rz, cut=-BITE)
    ears = []
    for sx in (-1, 1):
        ear = trimesh.creation.cone(radius=3.4, height=4.2, sections=_DETAIL[_detail][1] // 2)
        ear.apply_transform(trimesh.transformations.rotation_matrix(np.radians(20) * sx, [0, 1, 0]))
        ear.apply_translation([sx * 4.9, 0.4, 5.9])
        ears.append(ear)
    shape = union([head, *ears])
    eyes = []
    for sx in (-1, 1):
        x, ez, r, deep = sx * 3.0, 4.4, 1.35, 0.7
        eyes.append(_ball(r, [x, _on_dome(rx, ry, rz, x, ez) - r + deep, ez]))
    shape = subtract(shape, eyes)
    shape.apply_translation([0, 0, z])
    return shape


def _boba(z: float) -> trimesh.Trimesh:
    """A milk tea cup: tapered body, a lid that overhangs it, and a straw."""
    cup = _tube(6.0, 7.7, 9.0, at=(0, 0, -BITE))
    lid = _tube(8.1, 8.0, 1.8, at=(0, 0, 7.4))
    dome = _dome(8.0, 8.0, 2.2, cut=0.0)
    dome.apply_translation([0, 0, 8.8])
    straw = trimesh.creation.cylinder(radius=1.5, height=9.5, sections=_DETAIL[_detail][1] // 2)
    straw.apply_transform(trimesh.transformations.rotation_matrix(np.radians(14), [0, 1, 0]))
    straw.apply_translation([1.8, 0, 13.6])
    shape = union([cup, lid, dome, straw])
    shape.apply_translation([0, 0, z])
    return shape


SHAPES = {
    "dumpling": ("Dumpling", _dumpling),
    "matcha": ("Matcha cup", _matcha),
    "cat": ("Cat", _cat),
    "boba": ("Milk tea", _boba),
}


def shape_names() -> dict[str, str]:
    return {k: v[0] for k, v in SHAPES.items()}


def sculpt(shape: str, detail: str = FINE) -> trimesh.Trimesh:
    """Just the character, in keycap coordinates, reaching into the cap by BITE.

    Kept separate from the cap so the browser ships one keycap and four small
    shapes rather than four copies of the same keycap.
    """
    global _detail
    if shape not in SHAPES:
        raise DesignError("unknown_shape", f"There is no '{shape}' clicker.")
    if detail not in _DETAIL:
        raise DesignError("unknown_shape", f"No such level of detail: {detail}")
    _detail = detail
    try:
        body = SHAPES[shape][1](_cap_top())
    finally:
        _detail = FINE
    if not body.is_watertight:
        raise DesignError("bad_mesh", f"The {shape} shape is not a closed solid.")
    return body


def topper(shape: str) -> trimesh.Trimesh:
    """The shop's keycap with a character welded on: one piece, as printed."""
    built = union([part("keycap_round"), sculpt(shape, FINE)])
    if not built.is_watertight or built.body_count != 1:
        raise DesignError("bad_mesh", f"The {shape} top did not weld into one solid.")
    return built
