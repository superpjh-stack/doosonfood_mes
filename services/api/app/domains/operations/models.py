from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base
from app.infrastructure.models import Identity, now


class Lot(Identity, Base):
    __tablename__ = "lots"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    code: Mapped[str] = mapped_column(String(40))
    product_id: Mapped[str] = mapped_column(String(36))
    warehouse_id: Mapped[str] = mapped_column(String(36))
    balance: Mapped[Decimal] = mapped_column(Numeric(18, 6), default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    __table_args__ = (
        UniqueConstraint("site_id", "id"),
        UniqueConstraint("site_id", "code"),
        ForeignKeyConstraint(["site_id", "product_id"], ["products.site_id", "products.id"]),
        ForeignKeyConstraint(["site_id", "warehouse_id"], ["masters.site_id", "masters.id"]),
        CheckConstraint("balance >= 0", name="lot_nonnegative"),
    )


class WorkOrder(Identity, Base):
    __tablename__ = "work_orders"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    code: Mapped[str] = mapped_column(String(40))
    bom_id: Mapped[str] = mapped_column(String(36))
    product_id: Mapped[str] = mapped_column(String(36))
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    actual_quantity: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))
    scrap_quantity: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))
    loss_reason: Mapped[str | None] = mapped_column(String(1000))
    snapshot: Mapped[list] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(20), default="RELEASED")
    output_lot_id: Mapped[str | None] = mapped_column(String(36))
    __table_args__ = (
        UniqueConstraint("site_id", "id"),
        UniqueConstraint("site_id", "code"),
        ForeignKeyConstraint(["site_id", "bom_id"], ["boms.site_id", "boms.id"]),
        ForeignKeyConstraint(["site_id", "product_id"], ["products.site_id", "products.id"]),
        ForeignKeyConstraint(["site_id", "output_lot_id"], ["lots.site_id", "lots.id"]),
        CheckConstraint("quantity > 0", name="order_positive"),
        CheckConstraint("status IN ('RELEASED','IN_PROGRESS','COMPLETED')", name="order_status"),
    )


class Movement(Identity, Base):
    __tablename__ = "stock_movements"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    lot_id: Mapped[str] = mapped_column(String(36))
    order_id: Mapped[str | None] = mapped_column(String(36))
    kind: Mapped[str] = mapped_column(String(20))
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    reference: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    __table_args__ = (
        ForeignKeyConstraint(["site_id", "lot_id"], ["lots.site_id", "lots.id"]),
        ForeignKeyConstraint(["site_id", "order_id"], ["work_orders.site_id", "work_orders.id"]),
        CheckConstraint(
            "(kind IN ('RECEIPT','PRODUCTION','RETURN') AND quantity > 0) OR (kind IN ('ISSUE','SHIPMENT') AND quantity < 0)",
            name="movement_sign",
        ),
    )


class LotEdge(Identity, Base):
    __tablename__ = "lot_edges"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    parent_id: Mapped[str] = mapped_column(String(36))
    child_id: Mapped[str] = mapped_column(String(36))
    order_id: Mapped[str] = mapped_column(String(36))
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    __table_args__ = (
        UniqueConstraint("parent_id", "child_id"),
        ForeignKeyConstraint(["site_id", "parent_id"], ["lots.site_id", "lots.id"]),
        ForeignKeyConstraint(["site_id", "child_id"], ["lots.site_id", "lots.id"]),
        ForeignKeyConstraint(["site_id", "order_id"], ["work_orders.site_id", "work_orders.id"]),
        CheckConstraint("parent_id <> child_id AND quantity > 0", name="edge_valid"),
    )


class Hold(Identity, Base):
    __tablename__ = "quality_holds"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    lot_id: Mapped[str] = mapped_column(String(36))
    reason: Mapped[str] = mapped_column(String(1000))
    release_reason: Mapped[str | None] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    released_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (ForeignKeyConstraint(["site_id", "lot_id"], ["lots.site_id", "lots.id"]),)


class Inspection(Identity, Base):
    __tablename__ = "inspections"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    lot_id: Mapped[str] = mapped_column(String(36))
    result: Mapped[str] = mapped_column(String(10))
    evidence: Mapped[str] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    __table_args__ = (
        ForeignKeyConstraint(["site_id", "lot_id"], ["lots.site_id", "lots.id"]),
        CheckConstraint("result IN ('PASS','FAIL')", name="inspection_result"),
    )


class Shipment(Identity, Base):
    __tablename__ = "shipments"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    code: Mapped[str] = mapped_column(String(40))
    lot_id: Mapped[str] = mapped_column(String(36))
    customer_id: Mapped[str] = mapped_column(String(36))
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    __table_args__ = (
        UniqueConstraint("site_id", "code"),
        UniqueConstraint("site_id", "id"),
        ForeignKeyConstraint(["site_id", "lot_id"], ["lots.site_id", "lots.id"]),
        ForeignKeyConstraint(["site_id", "customer_id"], ["masters.site_id", "masters.id"]),
        CheckConstraint("quantity > 0", name="shipment_positive"),
    )


class Idempotency(Identity, Base):
    __tablename__ = "idempotency_records"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    actor_id: Mapped[str] = mapped_column(ForeignKey("users.id"))
    key: Mapped[str] = mapped_column(String(100))
    fingerprint: Mapped[str] = mapped_column(String(64))
    response: Mapped[dict] = mapped_column(JSON)
    __table_args__ = (UniqueConstraint("site_id", "actor_id", "key"),)
