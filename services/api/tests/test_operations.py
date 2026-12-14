import asyncio
import uuid
from decimal import Decimal

from httpx import AsyncClient
from sqlalchemy import func, select
from test_foundation import product, publish, unit

from app.domains.operations.models import Lot, LotEdge, Movement
from app.infrastructure.database import SessionLocal

API = "/api/v1"
OPS = API + "/operations"


async def post(c, path, data, key=None, status=200):
    r = await c.post(OPS + path, json=data, headers={"Idempotency-Key": key or str(uuid.uuid4())})
    assert r.status_code == status, r.text
    return r.json()


async def setup(c):
    u = await unit(c)
    raw = await product(c, u, "RAW")
    r = await c.post(
        API + "/products", json={"code": "FG", "name": "시험 완제품", "type": "FG", "unit_id": u["id"]}
    )
    fg = (await c.get(API + "/products/" + r.json()["id"])).json()
    rev = await publish(c, fg)
    b = await c.post(
        API + "/boms",
        json={
            "revision_id": rev["id"],
            "items": [{"material_id": raw["id"], "unit_id": u["id"], "quantity": "2"}],
        },
    )
    assert b.status_code == 201, b.text
    bom = b.json()
    r = await c.post(API + "/boms/" + bom["id"] + "/publish", json={"version": bom["version"]})
    assert r.status_code == 200, r.text
    wh = (await c.post(API + "/masters/warehouses", json={"code": "WH", "name": "시험 창고"})).json()
    customer = (await c.post(API + "/masters/customers", json={"code": "CUS", "name": "시험 거래처"})).json()
    return raw, bom, wh, customer


async def accepted(c, id):
    return await post(
        c,
        "/inspections",
        {"lot_id": id, "result": "PASS", "evidence": "합성 시험 기준 확인 / 담당자 수동 판정"},
    )


async def manufactured(c):
    raw, bom, wh, customer = await setup(c)
    lot = await post(
        c,
        "/receipts",
        {
            "code": "R1",
            "product_id": raw["id"],
            "warehouse_id": wh["id"],
            "quantity": "20",
            "reference": "TEST-RECEIPT",
        },
    )
    await accepted(c, lot["id"])
    order = await post(c, "/orders", {"code": "WO1", "bom_id": bom["id"], "quantity": "5"})
    await post(c, f"/orders/{order['id']}/issue", {"allocations": [{"lot_id": lot["id"], "quantity": "10"}]})
    done = await post(c, f"/orders/{order['id']}/complete", {"code": "FG1", "warehouse_id": wh["id"]})
    return lot, done, customer, wh


async def test_full_flow_holds_trace_and_ledger(ctx):
    c = ctx["client"]
    raw, order, customer, wh = await manufactured(c)
    fg = order["output_lot_id"]
    lot_rows = (await c.get(OPS + "/lots")).json()["items"]
    assert next(r for r in lot_rows if r["id"] == raw["id"])["product_type"] == "RAW"
    assert next(r for r in lot_rows if r["id"] == fg)["product_type"] == "FG"
    shipment = {"code": "SHIP1", "lot_id": fg, "customer_id": customer["id"], "quantity": "2"}
    await post(c, "/shipments", shipment, status=409)
    await accepted(c, fg)
    holds = [
        await post(c, "/holds", {"lot_id": raw["id"], "reason": "독립 보류 " + str(i)}) for i in range(2)
    ]
    await post(c, "/shipments", shipment, status=409)
    await post(c, f"/holds/{holds[0]['id']}/release", {"reason": "첫 원인 조치"})
    await post(c, "/shipments", shipment, status=409)
    await post(c, f"/holds/{holds[1]['id']}/release", {"reason": "둘째 원인 조치"})
    sent = await post(c, "/shipments", shipment, key="shipment-key-1")
    assert await post(c, "/shipments", shipment, key="shipment-key-1") == sent
    await post(c, "/shipments", {**shipment, "quantity": "1"}, key="shipment-key-1", status=409)
    forward = (await c.get(OPS + f"/lots/{raw['id']}/trace")).json()
    reverse = (await c.get(OPS + f"/lots/{fg}/trace")).json()
    assert fg in forward["descendants"] and raw["id"] in reverse["ancestors"]
    assert forward["shipments"][0]["id"] == sent["id"]
    async with SessionLocal() as db:
        for id, expected in [(raw["id"], Decimal("10")), (fg, Decimal("3"))]:
            lot = await db.get(Lot, id)
            total = await db.scalar(select(func.sum(Movement.quantity)).where(Movement.lot_id == id))
            assert lot.balance == total == expected
        assert (
            await db.scalar(
                select(func.count()).select_from(LotEdge).where(LotEdge.site_id == ctx["site"].id)
            )
            == 1
        )
    await post(c, f"/orders/{order['id']}/complete", {"code": "FG2", "warehouse_id": wh["id"]}, status=409)


async def test_concurrent_shipping_and_duplicate_receipt(ctx):
    c = ctx["client"]
    raw, order, customer, wh = await manufactured(c)
    fg = order["output_lot_id"]
    await accepted(c, fg)
    responses = await asyncio.gather(
        *[
            c.post(
                OPS + "/shipments",
                json={"code": "S" + str(i), "lot_id": fg, "customer_id": customer["id"], "quantity": "4"},
                headers={"Idempotency-Key": str(uuid.uuid4())},
            )
            for i in range(2)
        ]
    )
    assert sorted(r.status_code for r in responses) == [200, 409]
    payload = {
        "code": "R2",
        "product_id": raw["product_id"],
        "warehouse_id": wh["id"],
        "quantity": "5",
        "reference": "duplicate-test",
    }
    results = await asyncio.gather(*[post(c, "/receipts", payload, key="same-receipt-key") for _ in range(2)])
    assert results[0] == results[1]
    async with SessionLocal() as db:
        assert (await db.get(Lot, fg)).balance == 1
        assert (
            await db.scalar(
                select(func.count()).select_from(Movement).where(Movement.lot_id == results[0]["id"])
            )
            == 1
        )


async def test_issue_rollback_quality_and_isolation(ctx):
    c = ctx["client"]
    raw, bom, wh, customer = await setup(c)
    lot = await post(
        c,
        "/receipts",
        {
            "code": "R1",
            "product_id": raw["id"],
            "warehouse_id": wh["id"],
            "quantity": "10",
            "reference": "test",
        },
    )
    order = await post(c, "/orders", {"code": "O1", "bom_id": bom["id"], "quantity": "3"})
    issue = {"allocations": [{"lot_id": lot["id"], "quantity": "6"}]}
    await post(c, f"/orders/{order['id']}/issue", issue, status=409)
    await accepted(c, lot["id"])
    await post(
        c,
        f"/orders/{order['id']}/issue",
        {"allocations": [{"lot_id": lot["id"], "quantity": "5"}]},
        status=422,
    )
    async with SessionLocal() as db:
        assert (await db.get(Lot, lot["id"])).balance == 10
        assert (
            await db.scalar(select(func.count()).select_from(Movement).where(Movement.lot_id == lot["id"]))
            == 1
        )
    await post(c, f"/orders/{order['id']}/issue", issue)
    await post(c, f"/orders/{order['id']}/issue", issue, status=409)
    assert (
        await c.get(OPS + f"/lots/{lot['id']}/trace", headers={"X-Site-ID": ctx["other"].id})
    ).status_code == 404
    async with AsyncClient(
        transport=ctx["transport"],
        base_url="http://localhost:3000",
        headers={"origin": "http://localhost:3000"},
    ) as v:
        r = await v.post(
            API + "/auth/login", json={"username": ctx["viewer"].username, "password": ctx["password"]}
        )
        v.headers.update({"X-CSRF-Token": r.json()["csrf_token"], "X-Site-ID": ctx["site"].id})
        assert (await v.get(OPS + "/lots")).status_code == 403
        await post(v, "/holds", {"lot_id": lot["id"], "reason": "denied"}, status=403)


async def test_bad_quantities_and_insufficient_issue(ctx):
    c = ctx["client"]
    raw, bom, wh, _ = await setup(c)
    payload = {
        "code": "R1",
        "product_id": raw["id"],
        "warehouse_id": wh["id"],
        "quantity": "1",
        "reference": "test",
    }
    for value in ["0", "-1", "0.0000001", "NaN", "1000000000000"]:
        await post(c, "/receipts", {**payload, "quantity": value}, status=422)
    await post(c, "/orders", {"code": "BIG", "bom_id": bom["id"], "quantity": "999999999999"}, status=422)
    lot = await post(c, "/receipts", payload)
    await accepted(c, lot["id"])
    order = await post(c, "/orders", {"code": "O1", "bom_id": bom["id"], "quantity": "1"})
    response = await post(
        c,
        f"/orders/{order['id']}/issue",
        {"allocations": [{"lot_id": lot["id"], "quantity": "2"}]},
        status=409,
    )
    assert response["error"]["code"] == "INSUFFICIENT_STOCK"
    async with SessionLocal() as db:
        assert (await db.get(Lot, lot["id"])).balance == 1


async def test_failure_inspection_needs_explicit_release(ctx):
    c = ctx["client"]
    raw, order, customer, _ = await manufactured(c)
    fg = order["output_lot_id"]
    await post(c, "/inspections", {"lot_id": fg, "result": "FAIL", "evidence": "합성 부적합"})
    await accepted(c, fg)
    shipment = {"code": "S", "lot_id": fg, "customer_id": customer["id"], "quantity": "1"}
    response = await post(c, "/shipments", shipment, status=409)
    assert response["error"]["code"] == "LOT_HELD"
    holds = (await c.get(OPS + "/holds")).json()["items"]
    assert len(holds) == 1
    await post(c, f"/holds/{holds[0]['id']}/release", {"reason": "합성 조치 확인"})
    await post(c, "/shipments", shipment)
    await post(c, f"/holds/{holds[0]['id']}/release", {"reason": "중복 해제"}, status=409)


async def test_foreign_object_and_missing_key(ctx):
    c = ctx["client"]
    raw, bom, wh, _ = await setup(c)
    payload = {
        "code": "R1",
        "product_id": raw["id"],
        "warehouse_id": wh["id"],
        "quantity": "10",
        "reference": "test",
    }
    assert (await c.post(OPS + "/receipts", json=payload)).status_code == 422
    # A valid member of another site must still not reference the first site's objects.
    from app.infrastructure.models import Membership, Role
    from app.infrastructure.security import PERMISSIONS

    async with SessionLocal() as db:
        role = Role(site_id=ctx["other"].id, name="관리자", permissions=PERMISSIONS)
        db.add(role)
        await db.flush()
        db.add(Membership(site_id=ctx["other"].id, user_id=ctx["admin"].id, role_id=role.id))
        await db.commit()
    r = await c.post(
        OPS + "/receipts",
        json=payload,
        headers={"X-Site-ID": ctx["other"].id, "Idempotency-Key": str(uuid.uuid4())},
    )
    assert r.status_code == 404
    assert (await c.get(OPS + "/lots")).json()["total"] == 0


async def test_conversion_snapshot_is_fixed_at_release(ctx):
    c = ctx["client"]
    raw, bom, wh, _ = await setup(c)
    gram = await unit(c, "G")
    conversion_payload = {
        "code": "G-KG",
        "name": "그램→킬로그램",
        "source_id": gram["id"],
        "target_id": raw["unit_id"],
        "factor": "0.001",
    }
    response = await c.post(API + "/masters/conversions", json=conversion_payload)
    assert response.status_code == 201, response.text
    conversion = response.json()
    response = await c.post(
        API + "/boms",
        json={
            "revision_id": bom["revision_id"],
            "items": [{"material_id": raw["id"], "unit_id": gram["id"], "quantity": "2000"}],
        },
    )
    assert response.status_code == 201, response.text
    new_bom = response.json()
    response = await c.post(API + "/boms/" + new_bom["id"] + "/publish", json={"version": new_bom["version"]})
    assert response.status_code == 200, response.text
    order = await post(c, "/orders", {"code": "CONVERT", "bom_id": new_bom["id"], "quantity": "5"})
    assert Decimal(order["snapshot"][0]["quantity"]) == 10
    response = await c.patch(
        API + "/masters/conversions/" + conversion["id"],
        json={**conversion_payload, "factor": "0.002", "active": True, "version": conversion["version"]},
    )
    assert response.status_code == 200, response.text
    lot = await post(
        c,
        "/receipts",
        {
            "code": "R",
            "product_id": raw["id"],
            "warehouse_id": wh["id"],
            "quantity": "10",
            "reference": "test",
        },
    )
    await accepted(c, lot["id"])
    await post(c, f"/orders/{order['id']}/issue", {"allocations": [{"lot_id": lot["id"], "quantity": "10"}]})
    async with SessionLocal() as db:
        assert (await db.get(Lot, lot["id"])).balance == 0
