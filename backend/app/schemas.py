"""Request and response shapes. Anything not listed here is rejected."""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Hex = Annotated[str, StringConstraints(pattern=r"^#[0-9A-Fa-f]{6}$")]
Reference = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]


class _Request(BaseModel):
    model_config = ConfigDict(extra="forbid")

    font: str = "fredoka-one"
    reference: Reference | None = Field(None, description="Folder name in storage, e.g. an order item id")
    delivery: Literal["storage", "zip"] = "storage"


class KeychainColors(BaseModel):
    model_config = ConfigDict(extra="forbid")
    plate: Hex = "#FFFFFF"
    letters: Hex = "#10265B"


class ClickerColors(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: Hex = "#10265B"
    button: Hex = "#FFFFFF"
    legend: Hex = "#10265B"


class HolderColors(BaseModel):
    model_config = ConfigDict(extra="forbid")
    body: Hex = "#F06BA4"
    cap: Hex = "#F7C4D2"
    heart: Hex = "#F06BA4"
    letters: Hex = "#FFFFFF"


class HolderRequest(_Request):
    font: str = "caveat"
    text: str = Field(min_length=1, max_length=30)
    top: Literal["heart", "side"] = "heart"
    flower: bool = False
    colors: HolderColors = HolderColors()


class KeychainRequest(_Request):
    text: str = Field(min_length=1, max_length=40)
    scale: float | None = Field(None, ge=1.0, le=2.5)
    colors: KeychainColors = KeychainColors()


class ClickerRequest(_Request):
    legend: str | None = Field(None, max_length=1)
    colors: ClickerColors = ClickerColors()


class NameClickerRequest(_Request):
    text: str = Field(min_length=1, max_length=20)
    colors: ClickerColors = ClickerColors()


class PartReport(BaseModel):
    role: str
    file: str
    path: str
    watertight: bool
    bodies: int
    size_mm: list[float]
    volume_cm3: float
    solid_grams: float
    triangles: int


class StoredFile(BaseModel):
    file: str
    path: str


class GenerateResponse(BaseModel):
    product: str
    label: str
    params_version: str
    bucket: str
    parts: list[PartReport]
    preview_path: str
    keys: StoredFile | None = None
    warnings: list[str]
