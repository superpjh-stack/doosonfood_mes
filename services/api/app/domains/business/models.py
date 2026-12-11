from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.infrastructure.database import Base
from app.infrastructure.models import Identity, now


class Record(Identity, Base):
    __tablename__ = "business_records"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    kind: Mapped[str] = mapped_column(String(40))
    code: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(120))
    revision: Mapped[int] = mapped_column(Integer, default=1)
    version: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(20), default="DRAFT")
    data: Mapped[dict] = mapped_column(JSON)
    result: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    __table_args__ = (
        UniqueConstraint("site_id", "id"),
        UniqueConstraint("site_id", "kind", "code", "revision"),
        CheckConstraint("status IN ('DRAFT','ACTIVE','CLOSED','CANCELLED','RETIRED')", name="record_status"),
    )


class Link(Identity, Base):
    __tablename__ = "business_links"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    record_id: Mapped[str] = mapped_column(String(36))
    field: Mapped[str] = mapped_column(String(50))
    target_record_id: Mapped[str | None] = mapped_column(String(36))
    product_id: Mapped[str | None] = mapped_column(String(36))
    lot_id: Mapped[str | None] = mapped_column(String(36))
    master_id: Mapped[str | None] = mapped_column(String(36))
    order_id: Mapped[str | None] = mapped_column(String(36))
    bom_id: Mapped[str | None] = mapped_column(String(36))
    # Shipments have a globally unique id; site is additionally validated before insertion.
    shipment_id: Mapped[str | None] = mapped_column(String(36))
    __table_args__ = (
        UniqueConstraint("record_id", "field"),
        ForeignKeyConstraint(["site_id", "shipment_id"], ["shipments.site_id", "shipments.id"]),
        ForeignKeyConstraint(["site_id", "record_id"], ["business_records.site_id", "business_records.id"]),
        ForeignKeyConstraint(
            ["site_id", "target_record_id"], ["business_records.site_id", "business_records.id"]
        ),
        ForeignKeyConstraint(["site_id", "product_id"], ["products.site_id", "products.id"]),
        ForeignKeyConstraint(["site_id", "lot_id"], ["lots.site_id", "lots.id"]),
        ForeignKeyConstraint(["site_id", "master_id"], ["masters.site_id", "masters.id"]),
        ForeignKeyConstraint(["site_id", "order_id"], ["work_orders.site_id", "work_orders.id"]),
        ForeignKeyConstraint(["site_id", "bom_id"], ["boms.site_id", "boms.id"]),
    )


class Reservation(Identity, Base):
    __tablename__ = "stock_reservations"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    record_id: Mapped[str] = mapped_column(String(36), unique=True)
    lot_id: Mapped[str] = mapped_column(String(36))
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6))
    active: Mapped[bool] = mapped_column(default=True)
    __table_args__ = (
        ForeignKeyConstraint(["site_id", "record_id"], ["business_records.site_id", "business_records.id"]),
        ForeignKeyConstraint(["site_id", "lot_id"], ["lots.site_id", "lots.id"]),
        CheckConstraint("quantity > 0", name="reservation_positive"),
    )


class Telemetry(Identity, Base):
    __tablename__ = "equipment_events"
    site_id: Mapped[str] = mapped_column(ForeignKey("sites.id"))
    equipment_id: Mapped[str] = mapped_column(String(36))
    gateway_id: Mapped[str] = mapped_column(String(36))
    event_key: Mapped[str] = mapped_column(String(100))
    observed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    counter: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20))
    disposition: Mapped[str] = mapped_column(String(20), default="ACCEPTED")
    __table_args__ = (
        UniqueConstraint("site_id", "gateway_id", "event_key"),
        ForeignKeyConstraint(
            ["site_id", "equipment_id"], ["business_records.site_id", "business_records.id"]
        ),
        ForeignKeyConstraint(["site_id", "gateway_id"], ["business_records.site_id", "business_records.id"]),
        CheckConstraint("counter >= 0", name="counter_nonnegative"),
    )
