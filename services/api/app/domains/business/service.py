from datetime import date
from decimal import Decimal, InvalidOperation, localcontext

from sqlalchemy import delete, func, select

from app.domains.business.catalog import CATALOG
from app.domains.business.models import Link, Record, Reservation
from app.domains.master.models import Master
from app.domains.operations.models import Hold, Inspection, Lot, Movement, Shipment, WorkOrder
from app.domains.product.models import Bom, BomItem, Product
from app.infrastructure.common import owned
from app.infrastructure.errors import fail

MODELS = {
    "products": (Product, "product_id"),
    "lots": (Lot, "lot_id"),
    "orders": (WorkOrder, "order_id"),
    "boms": (Bom, "bom_id"),
    "shipments": (Shipment, "shipment_id"),
}
MASTER_KINDS = {"customers", "warehouses", "lines"}


async def reference(db, site, source, id):
    model = MODELS[source][0] if source in MODELS else Master if source in MASTER_KINDS else Record
    obj = await owned(db, model, id, site)
    if model is Master and (obj.kind != source or not obj.active):
        fail("사용 가능한 기준정보를 선택하세요.")
    if model is Product and not obj.active:
        fail("사용 중지된 품목입니다.")
    if model is Bom and obj.status != "PUBLISHED":
        fail("발행된 BOM이 필요합니다.")
    if model is Record and (obj.kind != source or obj.status != "ACTIVE"):
        fail("해당 종류의 확정된 기록이 필요합니다.")
    return obj


async def validated(db, site, kind, data):
    spec = CATALOG[kind]
    allowed = {f["key"] for f in spec["fields"]}
    if set(data) - allowed:
        fail("정의되지 않은 입력 항목입니다.")
    clean = {}
    for f in spec["fields"]:
        key = f["key"]
        value = data.get(key)
        if value is None or value == "":
            if f["required"]:
                fail(f"{f['label']}을 입력하세요.")
            clean[key] = ""
            continue
        if not isinstance(value, (str, int, float)) or isinstance(value, bool):
            fail("입력 값 형식을 확인하세요.")
        value = str(value).strip()
        if not value and f["required"]:
            fail(f"{f['label']}을 입력하세요.")
        if len(value) > (10000 if f["type"] == "textarea" else 500):
            fail("입력 길이를 초과했습니다.")
        if f["type"] in {"decimal", "number", "integer"}:
            try:
                number = Decimal(value)
                if (
                    not number.is_finite()
                    or abs(number) >= Decimal("1000000000000")
                    or number.as_tuple().exponent < -6
                ):
                    raise ValueError()
                if f["type"] == "decimal" and number <= 0:
                    raise ValueError()
                if f["type"] == "integer" and (number < 0 or number != number.to_integral_value()):
                    raise ValueError()
            except (InvalidOperation, ValueError):
                fail(f"{f['label']}의 숫자·범위·정밀도를 확인하세요.")
            value = str(number)
        if f["type"] == "date":
            try:
                date.fromisoformat(value)
            except ValueError:
                fail("날짜 형식을 확인하세요.")
        if f["options"] and value not in f["options"]:
            fail("선택할 수 없는 값입니다.")
        if f["source"]:
            await reference(db, site, f["source"], value)
        clean[key] = value
    if kind == "standard" and Decimal(clean["lower"]) > Decimal(clean["upper"]):
        fail("하한은 상한보다 클 수 없습니다.")
    if clean.get("start_date") and clean.get("end_date") and clean["start_date"] > clean["end_date"]:
        fail("시작일은 종료일보다 늦을 수 없습니다.")
    if kind in {"purchase", "sales"}:
        p = await owned(db, Product, clean["product_id"], site)
        if p.type not in ({"RAW", "PACK"} if kind == "purchase" else {"FG"}):
            fail("발주는 원부재료, 수주는 완제품을 선택하세요.")
    if kind == "packaging" and int(clean["box_count"]) < 1:
        fail("박스 수는 1 이상이어야 합니다.")
    if kind == "kpi" and (
        Decimal(clean["target"]) < 0
        or (clean["metric"] not in {"SHIPMENT_COUNT", "HOURLY_PRODUCTION"} and Decimal(clean["target"]) > 100)
    ):
        fail("KPI 목표 범위를 확인하세요.")
    if kind in {"incoming", "process_log", "coa"}:
        lot = await owned(db, Lot, clean["lot_id"], site)
        standard = await owned(db, Record, clean["standard_id"], site)
        if standard.data["product_id"] != lot.product_id:
            fail("LOT 품목에 해당하는 검사기준을 선택하세요.")
    return clean


async def links(db, obj):
    await db.execute(delete(Link).where(Link.record_id == obj.id))
    for f in CATALOG[obj.kind]["fields"]:
        if f["source"] and obj.data.get(f["key"]):
            source = f["source"]
            column = (
                MODELS[source][1]
                if source in MODELS
                else "master_id"
                if source in MASTER_KINDS
                else "target_record_id"
            )
            db.add(
                Link(site_id=obj.site_id, record_id=obj.id, field=f["key"], **{column: obj.data[f["key"]]})
            )


async def free_quantity(db, lot):
    reserved = await db.scalar(
        select(func.coalesce(func.sum(Reservation.quantity), 0)).where(
            Reservation.site_id == lot.site_id, Reservation.lot_id == lot.id, Reservation.active.is_(True)
        )
    )
    return lot.balance - reserved


async def work_order(db, site, obj):
    bom = await reference(db, site, "boms", obj.data["bom_id"])
    product = await reference(db, site, "products", bom.product_id)
    if product.type not in {"WIP", "FG"}:
        fail("반제품 또는 완제품 BOM만 지시할 수 있습니다.")
    quantity = Decimal(obj.data["quantity"])
    snapshot = []
    for item in (await db.scalars(select(BomItem).where(BomItem.bom_id == bom.id))).all():
        material = await reference(db, site, "products", item.material_id)
        factor = Decimal(1)
        if item.unit_id != material.unit_id:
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
                fail("BOM 직접 단위 환산이 필요합니다.")
            factor = conversion.factor
        with localcontext() as context:
            context.prec = 60
            amount = item.quantity * factor * quantity
        if amount >= Decimal("1000000000000") or amount != amount.quantize(Decimal("0.000001")):
            fail("소요량이 지원 범위를 벗어납니다.")
        snapshot.append(
            dict(
                product_id=material.id,
                code=material.code,
                name=material.name,
                unit_id=material.unit_id,
                quantity=str(amount),
            )
        )
    if not snapshot:
        fail("빈 BOM입니다.")
    order = WorkOrder(
        site_id=site,
        code="P-" + obj.id[:32],
        bom_id=bom.id,
        product_id=product.id,
        quantity=quantity,
        snapshot=snapshot,
    )
    db.add(order)
    await db.flush()
    return order


async def approval_effect(db, obj):
    # Imported locally to keep operations' reservation checks independent of router imports.
    from app.domains.operations.router import available

    d = obj.data
    site = obj.site_id
    if obj.kind == "ai_settings" and d["mode"] == "REMOTE":
        from app.domains.business.llm import configured

        if not configured():
            fail("원격 AI 서버 연결 정보가 없습니다. 로컬 모드를 사용하세요.", 409, "AI_UNCONFIGURED")
    if obj.kind == "reservation":
        lot = await owned(db, Lot, d["lot_id"], site)
        await available(db, lot, Decimal(d["quantity"]))
        db.add(Reservation(site_id=site, record_id=obj.id, lot_id=lot.id, quantity=Decimal(d["quantity"])))
    elif obj.kind == "ncr":
        hold = Hold(site_id=site, lot_id=d["lot_id"], reason=f"NCR {obj.code}: {d['finding']}"[:1000])
        db.add(hold)
        await db.flush()
        obj.result = {"hold_id": hold.id}
    elif obj.kind in {"incoming", "process_log"}:
        standard = await reference(db, site, "standard", d["standard_id"])
        result = (
            "PASS"
            if Decimal(standard.data["lower"]) <= Decimal(d["measurement"]) <= Decimal(standard.data["upper"])
            else "FAIL"
        )
        inspection = Inspection(
            site_id=site,
            lot_id=d["lot_id"],
            result=result,
            evidence=f"{obj.code} / 기준 {standard.code} rev {standard.revision} / 측정 {d['measurement']} {standard.data['unit']} / {d['evidence']}"[
                :1000
            ],
        )
        db.add(inspection)
        if result == "FAIL":
            db.add(Hold(site_id=site, lot_id=d["lot_id"], reason=f"{obj.code} 기준 이탈"))
        obj.result = {
            "inspection_result": result,
            "standard_snapshot": standard.data,
            "standard_revision": standard.revision,
        }
    elif obj.kind == "xray":
        if d["result"] == "FAIL" or Decimal(d["rejected_count"]) > 0:
            db.add(Hold(site_id=site, lot_id=d["lot_id"], reason=f"X-Ray {obj.code} 부적합 확인"))
    elif obj.kind == "coa":
        lot = await owned(db, Lot, d["lot_id"], site)
        await available(db, lot, Decimal(0))
        inspections = (
            await db.scalars(
                select(Inspection)
                .where(Inspection.site_id == site, Inspection.lot_id == lot.id)
                .order_by(Inspection.created_at.desc())
            )
        ).all()
        obj.result = {
            "lot_code": lot.code,
            "inspection_ids": [i.id for i in inspections],
            "standard_snapshot": (await reference(db, site, "standard", d["standard_id"])).data,
        }
    elif obj.kind == "handover" and d["result"] != "PASS":
        fail("출고 점검 부적합 상태에서는 인수를 확정할 수 없습니다.")
    elif obj.kind == "packaging":
        lot = await owned(db, Lot, d["lot_id"], site)
        packed = (
            await db.scalars(
                select(Record).where(
                    Record.site_id == site,
                    Record.kind == "packaging",
                    Record.status.in_(["ACTIVE", "CLOSED"]),
                )
            )
        ).all()
        total = sum(Decimal(r.data["quantity"]) for r in packed if r.data["lot_id"] == lot.id)
        if total + Decimal(d["quantity"]) > lot.balance:
            fail("이미 포장 등록한 수량을 포함해 현재고를 초과합니다.", 409, "INSUFFICIENT_STOCK")


async def execution(db, obj, action, params):
    from app.domains.operations.router import available, new_lot

    d = obj.data
    site = obj.site_id
    if action == "launch" and obj.kind == "plan":
        order = await work_order(db, site, obj)
        obj.result = {"order_id": order.id, "order_code": order.code}
    elif action == "release" and obj.kind == "reservation":
        reservation = await db.scalar(select(Reservation).where(Reservation.record_id == obj.id))
        reservation.active = False
    elif action == "receive" and obj.kind == "purchase":
        warehouse = params.get("warehouse_id")
        code = params.get("lot_code")
        if not warehouse or not code:
            fail("입고 창고와 신규 LOT 번호가 필요합니다.")
        await reference(db, site, "products", d["product_id"])
        lot = await new_lot(
            db, site, code, d["product_id"], warehouse, Decimal(d["quantity"]), "RECEIPT", obj.code
        )
        obj.result = {"lot_id": lot.id, "lot_code": lot.code, "quantity": d["quantity"]}
    elif action == "receive" and obj.kind == "returns":
        original = await owned(db, Shipment, d["shipment_id"], site)
        done = (
            await db.scalars(
                select(Record).where(
                    Record.site_id == site, Record.kind == "returns", Record.status == "CLOSED"
                )
            )
        ).all()
        total = sum(Decimal(r.data["quantity"]) for r in done if r.data["shipment_id"] == original.id)
        if total + Decimal(d["quantity"]) > original.quantity:
            fail("원 출하량을 초과하는 반품입니다.", 409, "RETURN_EXCEEDED")
        source = await owned(db, Lot, original.lot_id, site)
        code = params.get("lot_code")
        if not code:
            fail("반품 신규 LOT 번호가 필요합니다.")
        lot = await new_lot(
            db,
            site,
            code,
            source.product_id,
            d["warehouse_id"],
            Decimal(d["quantity"]),
            "RETURN",
            original.code,
        )
        db.add(Hold(site_id=site, lot_id=lot.id, reason=f"반품 {obj.code} 검사 대기"))
        obj.result = {
            "lot_id": lot.id,
            "source_lot_id": source.id,
            "shipment_id": original.id,
            "quantity": d["quantity"],
        }
    elif action == "ship" and obj.kind == "sales":
        id = params.get("lot_id")
        if not id:
            fail("출하 LOT를 선택하세요.")
        lot = await owned(db, Lot, id, site)
        if lot.product_id != d["product_id"]:
            fail("수주 품목과 출하 LOT 품목이 다릅니다.")
        await reference(db, site, "customers", d["partner_id"])
        quantity = Decimal(d["quantity"])
        await available(db, lot, quantity)
        lot.balance -= quantity
        shipment = Shipment(
            site_id=site,
            code="S-" + obj.id[:32],
            lot_id=lot.id,
            customer_id=d["partner_id"],
            quantity=quantity,
        )
        db.add(shipment)
        await db.flush()
        db.add(
            Movement(
                site_id=site, lot_id=lot.id, kind="SHIPMENT", quantity=-quantity, reference=shipment.code
            )
        )
        obj.result = {"shipment_id": shipment.id, "shipment_code": shipment.code, "quantity": d["quantity"]}
    else:
        fail("지원하지 않는 이행 작업입니다.")
