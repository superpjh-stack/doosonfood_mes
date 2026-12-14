import hashlib
import json
from decimal import Decimal, localcontext
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import Field
from sqlalchemy import select

from app.domains.master.models import Master
from app.domains.operations.models import (
    Hold,
    Idempotency,
    Inspection,
    Lot,
    LotEdge,
    Movement,
    Shipment,
    WorkOrder,
)
from app.domains.product.models import Bom, BomItem, Product
from app.infrastructure.common import audit, listing, owned, public
from app.infrastructure.database import get_db
from app.infrastructure.errors import fail
from app.infrastructure.models import now
from app.infrastructure.schemas import Code, Input, Text
from app.infrastructure.security import scoped

router = APIRouter(prefix="/operations", tags=["제조 운영"])
Qty = Annotated[Decimal, Field(gt=0, max_digits=18, decimal_places=6)]
Note = Annotated[str, Field(min_length=1, max_length=1000)]


class Receipt(Input):
    code: Code
    product_id: Text
    warehouse_id: Text
    quantity: Qty
    reference: Text


class Order(Input):
    code: Code
    bom_id: Text
    quantity: Qty


class Allocation(Input):
    lot_id: Text
    quantity: Qty


class Issue(Input):
    allocations: list[Allocation] = Field(min_length=1, max_length=100)


class Complete(Input):
    code: Code
    warehouse_id: Text
    actual_quantity: Qty | None = None
    scrap_quantity: Decimal = Field(default=Decimal(0), ge=0, max_digits=18, decimal_places=6)
    loss_reason: str = Field(default="", max_length=1000)


class Inspect(Input):
    lot_id: Text
    result: Literal["PASS", "FAIL"]
    evidence: Note


class HoldInput(Input):
    lot_id: Text
    reason: Note


class Release(Input):
    reason: Note


class Ship(Input):
    code: Code
    lot_id: Text
    customer_id: Text
    quantity: Qty


async def replay(db, request, site, data):
    key = request.headers.get("idempotency-key", "")
    if not 8 <= len(key) <= 100:
        fail("8~100자의 Idempotency-Key가 필요합니다.")
    fingerprint = hashlib.sha256(
        (request.url.path + json.dumps(data.model_dump(mode="json"), sort_keys=True)).encode()
    ).hexdigest()
    record = await db.scalar(
        select(Idempotency).where(
            Idempotency.site_id == site,
            Idempotency.actor_id == request.state.actor_id,
            Idempotency.key == key,
        )
    )
    if record and record.fingerprint != fingerprint:
        fail("같은 처리 키로 다른 내용을 제출할 수 없습니다.", 409, "IDEMPOTENCY_CONFLICT")
    return key, fingerprint, record.response if record else None


async def finish(db, request, site, state, obj, action):
    await db.flush()
    response = public(obj)
    db.add(
        Idempotency(
            site_id=site,
            actor_id=request.state.actor_id,
            key=state[0],
            fingerprint=state[1],
            response=response,
        )
    )
    audit(db, request, action, obj.id)
    await db.commit()
    return response


async def master(db, id, site, kind):
    obj = await owned(db, Master, id, site)
    if obj.kind != kind or not obj.active:
        fail("사용 가능한 기준정보가 아닙니다.")
    return obj


async def ancestors(db, site, start):
    seen, frontier = {start}, {start}
    while frontier:
        parents = (
            set(
                (
                    await db.scalars(
                        select(LotEdge.parent_id).where(
                            LotEdge.site_id == site, LotEdge.child_id.in_(frontier)
                        )
                    )
                ).all()
            )
            - seen
        )
        seen |= parents
        frontier = parents
    return seen


async def available(db, lot, quantity):
    product = await owned(db, Product, lot.product_id, lot.site_id)
    if not product.active:
        fail("사용 중지된 품목 LOT는 투입·출하할 수 없습니다.", 409, "INACTIVE_PRODUCT")
    ids = await ancestors(db, lot.site_id, lot.id)
    hold = await db.scalar(
        select(Hold.id)
        .where(Hold.site_id == lot.site_id, Hold.lot_id.in_(ids), Hold.released_at.is_(None))
        .limit(1)
    )
    if hold:
        fail("이 LOT 또는 원료 LOT에 미해결 품질 보류가 있습니다.", 409, "LOT_HELD")
    inspection = await db.scalar(
        select(Inspection)
        .where(Inspection.site_id == lot.site_id, Inspection.lot_id == lot.id)
        .order_by(Inspection.created_at.desc(), Inspection.id.desc())
        .limit(1)
    )
    if not inspection or inspection.result != "PASS":
        fail("품질 담당자의 적합 검사 기록이 필요합니다.", 409, "INSPECTION_REQUIRED")
    from app.domains.business.service import free_quantity

    if await free_quantity(db, lot) < quantity:
        fail("LOT 가용재고가 부족합니다.", 409, "INSUFFICIENT_STOCK")


async def new_lot(db, site, code, product, warehouse, quantity, kind, reference, order=None):
    await master(db, warehouse, site, "warehouses")
    lot = Lot(site_id=site, code=code, product_id=product, warehouse_id=warehouse, balance=quantity)
    db.add(lot)
    await db.flush()
    db.add(
        Movement(
            site_id=site, lot_id=lot.id, order_id=order, kind=kind, quantity=quantity, reference=reference
        )
    )
    return lot


@router.post("/receipts")
async def receipt(
    data: Receipt, request: Request, site=Depends(scoped("inventory.write")), db=Depends(get_db)
):
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    product = await owned(db, Product, data.product_id, site)
    if not product.active or product.type not in {"RAW", "PACK"}:
        fail("입고는 사용 중인 원재료·포장재만 가능합니다.")
    lot = await new_lot(
        db, site, data.code, product.id, data.warehouse_id, data.quantity, "RECEIPT", data.reference
    )
    return await finish(db, request, site, state, lot, "RECEIPT")


@router.post("/orders")
async def order(data: Order, request: Request, site=Depends(scoped("production.write")), db=Depends(get_db)):
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    bom = await owned(db, Bom, data.bom_id, site)
    product = await owned(db, Product, bom.product_id, site)
    if bom.status != "PUBLISHED" or not product.active or product.type not in {"WIP", "FG"}:
        fail("사용 중인 반제품·완제품의 발행 BOM이 필요합니다.")
    snapshot = []
    for item in (await db.scalars(select(BomItem).where(BomItem.bom_id == bom.id))).all():
        material = await owned(db, Product, item.material_id, site)
        if not material.active:
            fail("BOM에 사용 중지된 자재가 있습니다.")
        factor = Decimal(1)
        if material.unit_id != item.unit_id:
            conversion = await db.scalar(
                select(Master).where(
                    Master.site_id == site,
                    Master.kind == "conversions",
                    Master.source_id == item.unit_id,
                    Master.target_id == material.unit_id,
                    Master.active.is_(True),
                )
            )
            if not conversion:
                fail("BOM 단위에서 품목 기준 단위로 직접 환산이 필요합니다.")
            factor = conversion.factor
        with localcontext() as decimal_context:
            decimal_context.prec = 60
            quantity = item.quantity * factor * data.quantity
        if quantity >= Decimal("1000000000000") or quantity != quantity.quantize(Decimal("0.000001")):
            fail("소요량이 지원 정밀도·범위를 벗어납니다.")
        snapshot.append(
            {
                "product_id": material.id,
                "code": material.code,
                "name": material.name,
                "unit_id": material.unit_id,
                "quantity": str(quantity),
            }
        )
    if not snapshot:
        fail("빈 BOM은 지시할 수 없습니다.")
    obj = WorkOrder(
        site_id=site,
        code=data.code,
        bom_id=bom.id,
        product_id=product.id,
        quantity=data.quantity,
        snapshot=snapshot,
    )
    db.add(obj)
    return await finish(db, request, site, state, obj, "WORK_ORDER_RELEASE")


@router.post("/orders/{id}/issue")
async def issue(
    id: str, data: Issue, request: Request, site=Depends(scoped("production.write")), db=Depends(get_db)
):
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    obj = await owned(db, WorkOrder, id, site)
    if obj.status != "RELEASED":
        fail("발행 상태에서 한 번만 자재를 투입할 수 있습니다.", 409, "INVALID_STATE")
    totals = {}
    if len({a.lot_id for a in data.allocations}) != len(data.allocations):
        fail("같은 LOT를 중복 선택할 수 없습니다.")
    for a in data.allocations:
        lot = await owned(db, Lot, a.lot_id, site)
        await available(db, lot, a.quantity)
        totals[lot.product_id] = totals.get(lot.product_id, Decimal(0)) + a.quantity
        lot.balance -= a.quantity
        db.add(
            Movement(
                site_id=site,
                lot_id=lot.id,
                order_id=obj.id,
                kind="ISSUE",
                quantity=-a.quantity,
                reference=obj.code,
            )
        )
    if totals != {i["product_id"]: Decimal(i["quantity"]) for i in obj.snapshot}:
        fail("투입 합계는 BOM 스냅샷의 품목별 소요량과 같아야 합니다.")
    obj.status = "IN_PROGRESS"
    return await finish(db, request, site, state, obj, "MATERIAL_ISSUE")


@router.post("/orders/{id}/complete")
async def complete(
    id: str, data: Complete, request: Request, site=Depends(scoped("production.write")), db=Depends(get_db)
):
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    obj = await owned(db, WorkOrder, id, site)
    if obj.status != "IN_PROGRESS":
        fail("투입이 끝난 진행 상태에서만 생산 완료할 수 있습니다.", 409, "INVALID_STATE")
    actual = data.actual_quantity if data.actual_quantity is not None else obj.quantity
    if actual + data.scrap_quantity != obj.quantity:
        fail("양품 수량과 손실 수량의 합은 지시 수량과 같아야 합니다.")
    if data.scrap_quantity > 0 and not data.loss_reason.strip():
        fail("손실 발생 사유를 입력하세요.")
    obj.actual_quantity = actual
    obj.scrap_quantity = data.scrap_quantity
    obj.loss_reason = data.loss_reason
    lot = await new_lot(
        db, site, data.code, obj.product_id, data.warehouse_id, actual, "PRODUCTION", obj.code, obj.id
    )
    for movement in (
        await db.scalars(select(Movement).where(Movement.order_id == obj.id, Movement.kind == "ISSUE"))
    ).all():
        db.add(
            LotEdge(
                site_id=site,
                parent_id=movement.lot_id,
                child_id=lot.id,
                order_id=obj.id,
                quantity=-movement.quantity,
            )
        )
    obj.status = "COMPLETED"
    obj.output_lot_id = lot.id
    return await finish(db, request, site, state, obj, "PRODUCTION_COMPLETE")


@router.post("/inspections")
async def inspect(data: Inspect, request: Request, site=Depends(scoped("quality.write")), db=Depends(get_db)):
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    await owned(db, Lot, data.lot_id, site)
    obj = Inspection(site_id=site, **data.model_dump())
    db.add(obj)
    if data.result == "FAIL":
        db.add(Hold(site_id=site, lot_id=data.lot_id, reason="부적합 검사: " + data.evidence[:990]))
    return await finish(db, request, site, state, obj, "INSPECTION_RECORD")


@router.post("/holds")
async def hold(data: HoldInput, request: Request, site=Depends(scoped("quality.write")), db=Depends(get_db)):
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    await owned(db, Lot, data.lot_id, site)
    obj = Hold(site_id=site, **data.model_dump())
    db.add(obj)
    return await finish(db, request, site, state, obj, "QUALITY_HOLD")


@router.post("/holds/{id}/release")
async def release(
    id: str, data: Release, request: Request, site=Depends(scoped("quality.write")), db=Depends(get_db)
):
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    obj = await owned(db, Hold, id, site)
    if obj.released_at:
        fail("이미 해제된 보류입니다.", 409, "INVALID_STATE")
    obj.release_reason = data.reason
    obj.released_at = now()
    return await finish(db, request, site, state, obj, "QUALITY_RELEASE")


@router.post("/shipments")
async def ship(data: Ship, request: Request, site=Depends(scoped("shipping.write")), db=Depends(get_db)):
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    lot = await owned(db, Lot, data.lot_id, site)
    product = await owned(db, Product, lot.product_id, site)
    if product.type != "FG" or not product.active:
        fail("사용 중인 완제품만 출하할 수 있습니다.")
    await master(db, data.customer_id, site, "customers")
    await available(db, lot, data.quantity)
    lot.balance -= data.quantity
    obj = Shipment(site_id=site, **data.model_dump())
    db.add(obj)
    db.add(
        Movement(site_id=site, lot_id=lot.id, kind="SHIPMENT", quantity=-data.quantity, reference=data.code)
    )
    return await finish(db, request, site, state, obj, "SHIPMENT_POST")


resources = {
    "lots": (Lot, "inventory.read"),
    "movements": (Movement, "inventory.read"),
    "orders": (WorkOrder, "production.read"),
    "inspections": (Inspection, "quality.read"),
    "holds": (Hold, "quality.read"),
    "shipments": (Shipment, "shipping.read"),
}


def register_list(name, model, permission):
    async def endpoint(
        site=Depends(scoped(permission)),
        db=Depends(get_db),
        page: int = Query(1, ge=1),
        page_size: int = Query(20, ge=1, le=100),
        q: str = Query("", max_length=120),
    ):
        clauses = [model.site_id == site]
        if q:
            field = getattr(model, "code", None)
            if field is not None:
                clauses.append(field.ilike("%" + q + "%"))
        result = await listing(db, model, clauses, page, page_size, model.id.desc())
        if model is Lot:
            for row in result["items"]:
                product = await owned(db, Product, row["product_id"], site)
                unit = await owned(db, Master, product.unit_id, site)
                row.update(
                    product_name=product.name,
                    product_code=product.code,
                    product_type=product.type,
                    unit=unit.code,
                )
                inspection = await db.scalar(
                    select(Inspection)
                    .where(Inspection.site_id == site, Inspection.lot_id == row["id"])
                    .order_by(Inspection.created_at.desc(), Inspection.id.desc())
                    .limit(1)
                )
                row["inspection_result"] = inspection.result if inspection else "PENDING"

                ids = await ancestors(db, site, row["id"])
                row["held"] = bool(
                    await db.scalar(
                        select(Hold.id)
                        .where(Hold.site_id == site, Hold.lot_id.in_(ids), Hold.released_at.is_(None))
                        .limit(1)
                    )
                )
                from app.domains.business.service import free_quantity

                row["available_balance"] = (
                    str(await free_quantity(db, await owned(db, Lot, row["id"], site)))
                    if not row["held"] and row["inspection_result"] == "PASS" and product.active
                    else "0"
                )
        return result

    router.add_api_route("/" + name, endpoint, methods=["GET"], name="list_" + name)


for name, (model, permission) in resources.items():
    register_list(name, model, permission)


@router.get("/lots/{id}/trace")
async def trace(id: str, site=Depends(scoped("lot.read")), db=Depends(get_db)):
    await owned(db, Lot, id, site)
    edges = (await db.scalars(select(LotEdge).where(LotEdge.site_id == site))).all()
    up, down = {id}, {id}
    for selected, reverse in [(up, True), (down, False)]:
        frontier = {id}
        while frontier:
            nxt = {
                e.parent_id if reverse else e.child_id
                for e in edges
                if (e.child_id if reverse else e.parent_id) in frontier
            } - selected
            selected |= nxt
            frontier = nxt
    ids = up | down
    return {
        "root_id": id,
        "ancestors": list(up - {id}),
        "descendants": list(down - {id}),
        "lots": [
            public(x)
            for x in (await db.scalars(select(Lot).where(Lot.site_id == site, Lot.id.in_(ids)))).all()
        ],
        "edges": [public(e) for e in edges if e.parent_id in ids and e.child_id in ids],
        "shipments": [
            public(s)
            for s in (
                await db.scalars(select(Shipment).where(Shipment.site_id == site, Shipment.lot_id.in_(down)))
            ).all()
        ],
    }
