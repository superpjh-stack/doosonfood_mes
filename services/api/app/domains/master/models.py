from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base
from app.infrastructure.models import Identity

KINDS = {"codes", "units", "conversions", "customers", "lines", "warehouses", "processes", "workers"}


class Master(Identity, Base):
    __tablename__ = "masters"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    kind: Mapped[str] = mapped_column(String(30))
    code: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(120))
    dimension: Mapped[str | None] = mapped_column(String(30), nullable=True)
    parent_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    source_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    target_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    factor: Mapped[Decimal | None] = mapped_column(Numeric(18, 6), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    __table_args__ = (
        UniqueConstraint("site_id", "kind", "code"),
        UniqueConstraint("site_id", "id"),
        ForeignKeyConstraint(["site_id", "parent_id"], ["masters.site_id", "masters.id"]),
        ForeignKeyConstraint(["site_id", "source_id"], ["masters.site_id", "masters.id"]),
        ForeignKeyConstraint(["site_id", "target_id"], ["masters.site_id", "masters.id"]),
        CheckConstraint("factor IS NULL OR factor > 0", name="positive_factor"),
    )
