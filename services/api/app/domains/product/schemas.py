from decimal import Decimal
from typing import Literal

from pydantic import Field

from app.infrastructure.schemas import Code, Input, Text, Version


class ProductCreate(Input):
    code: Code
    name: Text
    type: Literal["RAW", "WIP", "FG", "PACK"]
    unit_id: str


class ProductStatus(Version):
    active: bool


class RevisionCreate(Input):
    name: Text
    unit_id: str
    notes: str = Field(default="", max_length=1000)


class RevisionUpdate(RevisionCreate, Version):
    pass


class ItemInput(Input):
    material_id: str
    unit_id: str
    quantity: Decimal = Field(gt=0, max_digits=18, decimal_places=6)


class BomCreate(Input):
    revision_id: str
    items: list[ItemInput] = Field(default_factory=list, max_length=200)


class BomUpdate(Version):
    items: list[ItemInput] = Field(max_length=200)
