"""2D layout shared by the generators. The browser engine mirrors this file."""
from __future__ import annotations

from dataclasses import dataclass, field

import math

from shapely.affinity import affine_transform
from shapely.affinity import scale as sc
from shapely.affinity import translate as tr
from shapely.geometry import LineString, MultiPolygon, Point, Polygon
from shapely.ops import unary_union

from .errors import DesignError
from .fonts import glyph_shape
from .params import keychain_params, max_length, params
from .parts import holder_parts, parts


@dataclass
class KeychainLayout:
    letters: list[tuple[str, object]]
    plate: Polygon
    pockets: object
    hole: tuple[float, float]
    dims: dict
    warnings: list[str] = field(default_factory=list)

    @property
    def size(self) -> tuple[float, float]:
        minx, miny, maxx, maxy = self.plate.bounds
        return maxx - minx, maxy - miny


def place_letters(text: str, font: dict, p: dict) -> list[tuple[str, object]]:
    """Set the name in mm, pushing neighbours apart until they clear letter_gap."""
    scale = p["cap"] / font["cap"]
    track = p["track_em"] * font["upem"] * scale
    pen, placed = 0.0, []
    for ch in text:
        adv = font["glyphs"][ch]["adv"] * scale + track
        shape = glyph_shape(font, ch)
        if shape is None:
            pen += adv
            continue
        shape = tr(sc(shape, xfact=scale, yfact=scale, origin=(0, 0)), xoff=pen)
        if placed:
            gap = placed[-1][1].distance(shape)
            if gap < p["letter_gap"]:
                push = p["letter_gap"] - gap
                shape = tr(shape, xoff=push)
                pen += push
        placed.append((ch, shape))
        pen += adv
    return placed


def close_gaps(shape, p: dict, seg: int):
    """Grow then shrink until the plate is one piece (words with a space)."""
    amount = 0.0
    while isinstance(shape, MultiPolygon) and amount < p["close_limit"]:
        amount += p["close_step"]
        shape = shape.buffer(amount, quad_segs=seg).buffer(-amount, quad_segs=seg)
    return shape


def attach_tab(plate: Polygon, tab_r: float, overlap: float):
    """Put the ring tab on the plate's real left edge at tab height.

    plate.bounds[0] is the widest point, which for Y, V, W, T and J is an arm far
    from the centreline - that left the tab floating before v6.
    """
    minx, miny, maxx, maxy = plate.bounds
    cy = (miny + maxy) / 2
    scan = LineString([(minx - 1, cy), (maxx + 1, cy)]).intersection(plate)
    left = minx if scan.is_empty else scan.bounds[0]
    cx, nudge = left - tab_r + overlap, 0.0
    while nudge <= tab_r:
        joined = unary_union([plate, Point(cx + nudge, cy).buffer(tab_r, quad_segs=64)])
        if not isinstance(joined, MultiPolygon):
            return joined, cx + nudge, cy
        nudge += 0.25
    raise DesignError("tab_detached", "The keyring tab can't reach this name. Try different letters.")


def keychain_layout(text: str, font: dict, scale: float | None = None) -> KeychainLayout:
    p = keychain_params(scale)
    seg = params()["text"]["round_segments"]
    placed = place_letters(text, font, p)
    if not placed:
        raise DesignError("empty_text", "Enter a name to personalize.")

    everything = unary_union([s for _, s in placed])
    dx, dy = -everything.bounds[0], -everything.bounds[1]
    placed = [(ch, tr(s, xoff=dx, yoff=dy)) for ch, s in placed]

    plate = unary_union([s.buffer(p["outline"], quad_segs=seg) for _, s in placed])
    plate = close_gaps(plate, p, seg)
    if isinstance(plate, MultiPolygon):
        raise DesignError("plate_split", "The gap between words is too wide for one backplate.")

    tab_r = p["hole_r"] + p["ring_wall"]
    plate, cx, cy = attach_tab(plate, tab_r, p["tab_overlap"])
    # solid behind the letters: no see-through counters
    plate = Polygon(plate.exterior)

    pockets_each = [s.buffer(p["clearance"], quad_segs=seg) for _, s in placed]
    hole_zone = Point(cx, cy).buffer(p["hole_r"] + 0.8)
    if any(q.intersects(hole_zone) for q in pockets_each):
        # the nudged tab sits too close to a letter: move it out and bridge it
        clear = min(q.bounds[0] for q in pockets_each) - p["hole_r"] - 0.8
        bridge = LineString([(clear, cy), (cx, cy)]).buffer(tab_r, quad_segs=64)
        plate = Polygon(unary_union([plate, bridge]).exterior)
        cx = clear
    plate = plate.difference(Point(cx, cy).buffer(p["hole_r"], quad_segs=64))

    minx, miny, maxx, maxy = plate.bounds
    move = lambda g: tr(g, xoff=-minx, yoff=-miny)  # noqa: E731
    out = KeychainLayout(
        letters=[(ch, move(s)) for ch, s in placed],
        plate=move(plate),
        pockets=move(unary_union(pockets_each)),
        hole=(cx - minx, cy - miny),
        dims=p,
    )
    length = maxx - minx
    if length > max_length():
        raise DesignError(
            "too_long",
            f"This name would be {length:.0f} mm long. The longest we can print is {max_length():.0f} mm.",
        )
    for ch, s in out.letters:
        for g in getattr(s, "geoms", [s]):
            if g.area < p["min_piece_mm2"]:
                out.warnings.append(f"'{ch}' has a piece under {p['min_piece_mm2']:.0f} mm2; handle with tweezers")
                break
        if s.buffer(-p["min_stroke"] / 2).is_empty:
            out.warnings.append(f"'{ch}' has strokes thinner than {p['min_stroke']} mm")
    return out


@dataclass
class ClickerLayout:
    """Where an n-key clicker's parts sit, centred on the origin, length along +X.

    Modules tile at the CAD's own pitch and overlap by one wall, so neighbours share
    it. The keyring tab hangs off the −X end, which is why a name reads left to right.
    """

    n: int
    length: float
    depth: float
    height: float
    xs: list[float]       # module and keycap centres
    hole: tuple[float, float]
    plate_z: float        # rim a switch's shoulder rests on
    seat_z: float         # underside of a keycap
    min_x: float
    max_x: float


def clicker_layout(n: int) -> ClickerLayout:
    p = parts()
    mod, tab = p["module"], p["tab"]
    k = params()["keycap"]
    width = mod["size"][0]
    min_x = -width / 2 - tab["reach"]
    max_x = width / 2 + mod["pitch"] * (n - 1)
    shift = -(min_x + max_x) / 2
    plate_z = mod["plate_z"]
    return ClickerLayout(
        n=n,
        length=max_x - min_x,
        depth=mod["size"][1],
        height=plate_z + k["seat_above_plate"] + p["keycap"]["size"][2],
        xs=[shift + mod["pitch"] * i for i in range(n)],
        hole=(tab["hole"][0] + shift, tab["hole"][1]),
        plate_z=plate_z,
        seat_z=plate_z + k["seat_above_plate"],
        min_x=min_x + shift,
        max_x=max_x + shift,
    )


def max_keys() -> int:
    """Most keys that still fit the bed."""
    n = 1
    while clicker_layout(n + 1).length <= max_length():
        n += 1
    return n


@dataclass
class HolderLayout:
    """The name on a roll-on holder. The holder lies on its back, closed end at x = 0, and
    the name reads along +X towards the cap, centred on the body."""

    name: list[Polygon]
    body: float           # length of the body
    total: float          # body and cap, without the heart
    length: float         # everything
    width: float
    cap: float            # printed height of a capital


def flower(cx: float, size: float, seg: int):
    """Seven petals around an open middle that shows the holder's color."""
    disc = lambda x, y, r: Point(x, y).buffer(r, quad_segs=seg)  # noqa: E731
    petals = [disc(cx + 0.34 * size * math.cos(a), 0.34 * size * math.sin(a), 0.158 * size) for a in (i / 7 * 2 * math.pi for i in range(7))]
    return unary_union([disc(cx, 0, 0.235 * size), *petals]).difference(disc(cx, 0, 0.13 * size))


def holder_layout(text: str, font: dict, top: str = "heart", with_flower: bool = False) -> HolderLayout:
    """Mirrored by holderLayout() in frontend/src/lib/geometry/holder.ts."""
    h, info = params()["holder"], holder_parts()
    if top not in h["tops"]:
        raise DesignError("unknown_top", "Choose a heart top or a side tab.")
    seg, look, made = params()["text"]["round_segments"], h["tops"][top], info["tops"][top]
    pen, shapes = 0.0, []
    for ch in text:
        shape = glyph_shape(font, ch)
        if shape is not None:
            shapes.append(tr(shape, xoff=pen))
        pen += font["glyphs"][ch]["adv"]
    if not shapes:
        raise DesignError("empty_text", "Enter a name to personalize.")
    word = unary_union(shapes)  # a script's letters run into each other
    x0, y0, x1, y1 = word.bounds
    long, across = made["body"] - 2 * h["end_gap"], info["width"] - 2 * made["corner"] - 2 * h["side_gap"]
    size = min(h["flower"]["size"], across * h["flower"]["share"]) if with_flower else 0.0
    extra = size + h["flower"]["gap"] if with_flower else 0.0
    grow = h["grow"].get(font["key"], 0)
    k = min((long - extra - 2 * grow) / (x1 - x0), (across - 2 * grow) / (y1 - y0), (look["cap"] - 2 * grow) / font["cap"])
    cap = k * font["cap"] + 2 * grow
    if cap < h["min_cap"]:
        raise DesignError("too_long", "This name is too long to read on the holder. Try a shorter name or a narrower font.")
    mid = made["body"] / 2
    word = affine_transform(word, [k, 0, 0, k, mid - extra / 2 - (x0 + x1) / 2 * k, -(y0 + y1) / 2 * k])
    if grow:
        word = word.buffer(grow, quad_segs=seg)
    name = [Polygon(g.exterior, [q for q in g.interiors if Polygon(q).area >= h["min_hole"]]) for g in getattr(word, "geoms", [word])]
    if with_flower:
        name.append(flower(mid - extra / 2 + (x1 - x0) * k / 2 + grow + h["flower"]["gap"] + size / 2, size, seg))
    return HolderLayout(name, made["body"], made["total"], info["heart"]["top"] if top == "heart" else made["total"], info["width"], cap)
