from decimal import Decimal
from typing import Literal

from pydantic import Field

from app.infrastructure.schemas import Code, Input, Text, Version


class MasterCreate(Input):
    code: Code
    name: Text
    dimension: Literal["MASS", "VOLUME", "COUNT", "TIME"] | None = None
    parent_id: str | None = None
    source_id: str | None = None
    target_id: str | None = None
    factor: Decimal | None = Field(default=None, gt=0, max_digits=18, decimal_places=6)
    active: bool = True


class MasterUpdate(MasterCreate, Version):
    pass
