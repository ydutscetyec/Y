"""Loads the shared dimensions. Nothing else in the service hardcodes a size."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).parent


@lru_cache
def params() -> dict:
    return json.loads((HERE / "params.json").read_text(encoding="utf-8"))


def keychain_params(scale: float | None = None) -> dict:
    """In-plane sizes grow with scale, thicknesses with sqrt(scale) (as in v6)."""
    p = params()["keychain"]
    s = float(scale or p["scale"])
    t = s**0.5
    return {
        **p,
        "scale": s,
        "cap": p["cap"] * s,
        "outline": p["outline"] * s,
        "plate": p["plate"] * t,
        "letter": p["letter"] * t,
        "pocket": p["pocket"] * t,
        "ring_wall": p["ring_wall"] * t,
        "tab_overlap": p["tab_overlap"] * t,
    }


def max_length() -> float:
    pr = params()["print"]
    return pr["bed_x"] - 2 * pr["margin"]
