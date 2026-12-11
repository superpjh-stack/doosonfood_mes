from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base
from app.infrastructure.models import Identity


class Product(Identity, Base):
    __tablename__ = "products"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    code: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(120))
    type: Mapped[str] = mapped_column(String(10))
    unit_id: Mapped[str] = mapped_column(String(36))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    __table_args__ = (
        UniqueConstraint("site_id", "code"),
        UniqueConstraint("site_id", "id"),
        ForeignKeyConstraint(["site_id", "unit_id"], ["masters.site_id", "masters.id"]),
        CheckConstraint("type IN ('RAW','WIP','FG','PACK')", name="product_type"),
    )


class Revision(Identity, Base):
    __tablename__ = "product_revisions"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    product_id: Mapped[str] = mapped_column(String(36))
    number: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(120))
    unit_id: Mapped[str] = mapped_column(String(36))
    status: Mapped[str] = mapped_column(String(20), default="DRAFT")
    notes: Mapped[str] = mapped_column(String(1000), default="")
    version: Mapped[int] = mapped_column(Integer, default=1)
    __table_args__ = (
        UniqueConstraint("product_id", "number"),
        UniqueConstraint("site_id", "id"),
        ForeignKeyConstraint(["site_id", "product_id"], ["products.site_id", "products.id"]),
        ForeignKeyConstraint(["site_id", "unit_id"], ["masters.site_id", "masters.id"]),
        CheckConstraint("status IN ('DRAFT','PUBLISHED','RETIRED')", name="revision_status"),
        Index(
            "one_published_revision", "product_id", unique=True, postgresql_where=text("status = 'PUBLISHED'")
        ),
    )


class Bom(Identity, Base):
    __tablename__ = "boms"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    revision_id: Mapped[str] = mapped_column(String(36))
    product_id: Mapped[str] = mapped_column(String(36))
    number: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="DRAFT")
    version: Mapped[int] = mapped_column(Integer, default=1)
    __table_args__ = (
        UniqueConstraint("product_id", "number"),
        UniqueConstraint("site_id", "id"),
        ForeignKeyConstraint(
            ["site_id", "revision_id"], ["product_revisions.site_id", "product_revisions.id"]
        ),
        ForeignKeyConstraint(["site_id", "product_id"], ["products.site_id", "products.id"]),
        CheckConstraint("status IN ('DRAFT','PUBLISHED','RETIRED')", name="bom_status"),
        Index("one_published_bom", "product_id", unique=True, postgresql_where=text("status = 'PUBLISHED'")),
    )


class BomItem(Identity, Base):
    __tablename__ = "bom_items"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    bom_id: Mapped[str] = mapped_column(String(36))
    material_id: Mapped[str] = mapped_column(String(36))
    unit_id: Mapped[str] = mapped_column(String(36))
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    __table_args__ = (
        UniqueConstraint("bom_id", "material_id"),
        ForeignKeyConstraint(["site_id", "bom_id"], ["boms.site_id", "boms.id"]),
        ForeignKeyConstraint(["site_id", "material_id"], ["products.site_id", "products.id"]),
        ForeignKeyConstraint(["site_id", "unit_id"], ["masters.site_id", "masters.id"]),
        CheckConstraint("quantity > 0", name="positive_quantity"),
    )
