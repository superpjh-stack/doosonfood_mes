import asyncio
import uuid
from datetime import date, timedelta
from decimal import Decimal

from httpx import AsyncClient
from sqlalchemy import func, select
from test_operations import accepted, manufactured, setup
from test_operations import post as operation

from app.domains.business.catalog import CATALOG, VIEWS
from app.domains.business.models import Telemetry
from app.domains.operations.models import Hold, Lot, Movement
from app.infrastructure.database import SessionLocal
from app.infrastructure.models import now

API = "/api/v1/business"


async def request(c, path, payload, method="POST", status=200, key=None):
    result = await c.request(
        method, API + path, json=payload, headers={"Idempotency-Key": key or str(uuid.uuid4())}
    )
    assert result.status_code == status, result.text
    return result.json()


async def create(c, kind, data, code=None):
    return await request(
        c,
        "/records/" + kind,
        {"code": code or "B-" + uuid.uuid4().hex[:12], "title": "합성 업무 검증 " + kind, "data": data},
    )


async def act(c, obj, action="approve", status=200, **kwargs):
    return await request(
        c,
        f"/records/{obj['kind']}/{obj['id']}/actions",
        {"version": obj["version"], "action": action, **kwargs},
        status=status,
    )


async def test_purchase_plan_sales_returns_and_reservation(ctx):
    c = ctx["client"]
    raw, bom, wh, customer = await setup(c)
    purchase = await create(
        c,
        "purchase",
        {"partner_id": customer["id"], "product_id": raw["id"], "quantity": "20", "due_date": "2026-12-20"},
    )
    purchase = await act(c, purchase)
    result = await act(c, purchase, "receive", lot_code="PURCHASE-LOT", warehouse_id=wh["id"])
    raw_lot = result["result"]["lot_id"]
    await accepted(c, raw_lot)
    reservation = await create(
        c, "reservation", {"lot_id": raw_lot, "quantity": "15", "purpose": "합성 할당"}
    )
    reservation = await act(c, reservation)
    snapshot = (await c.get("/api/v1/operations/lots")).json()["items"][0]
    assert Decimal(snapshot["available_balance"]) == 5
    line = (await c.post("/api/v1/masters/lines", json={"code": "L1", "name": "시험 라인"})).json()
    plan = await create(
        c, "plan", {"bom_id": bom["id"], "quantity": "5", "due_date": "2026-12-20", "line_id": line["id"]}
    )
    plan = await act(c, plan)
    plan = await act(c, plan, "launch")
    order_id = plan["result"]["order_id"]
    await operation(
        c, f"/orders/{order_id}/issue", {"allocations": [{"lot_id": raw_lot, "quantity": "10"}]}, status=409
    )
    await act(c, reservation, "release")
    await operation(c, f"/orders/{order_id}/issue", {"allocations": [{"lot_id": raw_lot, "quantity": "10"}]})
    order = await operation(c, f"/orders/{order_id}/complete", {"code": "FINISHED", "warehouse_id": wh["id"]})
    finished = order["output_lot_id"]
    await accepted(c, finished)
    sales = await create(
        c,
        "sales",
        {
            "partner_id": customer["id"],
            "product_id": order["product_id"],
            "quantity": "3",
            "due_date": "2026-12-21",
        },
    )
    sales = await act(c, sales)
    sales = await act(c, sales, "ship", lot_id=finished)
    choices = await c.get(API + "/options/returns/shipments")
    assert choices.status_code == 200
    original_choice = next(r for r in choices.json()["items"] if r["id"] == sales["result"]["shipment_id"])
    assert Decimal(original_choice["quantity"]) == Decimal("3")
    denied = await c.get(API + "/options/returns/shipments", headers={"X-Site-ID": ctx["other"].id})
    assert denied.status_code == 404
    returned = await create(
        c,
        "returns",
        {
            "shipment_id": sales["result"]["shipment_id"],
            "quantity": "2",
            "warehouse_id": wh["id"],
            "reason": "합성 반품",
        },
    )
    returned = await act(c, returned)
    returned = await act(c, returned, "receive", lot_code="RETURN-1")
    excess = await create(
        c,
        "returns",
        {
            "shipment_id": sales["result"]["shipment_id"],
            "quantity": "2",
            "warehouse_id": wh["id"],
            "reason": "초과 시험",
        },
    )
    excess = await act(c, excess)
    await act(c, excess, "receive", status=409, lot_code="RETURN-2")
    async with SessionLocal() as db:
        assert (await db.get(Lot, finished)).balance == 2
        assert (await db.get(Lot, returned["result"]["lot_id"])).balance == 2
        assert await db.scalar(
            select(Hold.id).where(Hold.lot_id == returned["result"]["lot_id"], Hold.released_at.is_(None))
        )
        assert (
            await db.scalar(
                select(func.sum(Movement.quantity)).where(Movement.lot_id == returned["result"]["lot_id"])
            )
            == 2
        )


async def test_document_revision_and_concurrent_update(ctx):
    c = ctx["client"]
    obj = await create(
        c, "document", {"category": "SOP", "content": "합성 절차 1", "effective_date": "2026-12-11"}
    )
    payload = {"title": "변경", "data": obj["data"], "version": obj["version"]}
    results = await asyncio.gather(
        *[
            c.patch(
                API + f"/records/document/{obj['id']}",
                json=payload,
                headers={"Idempotency-Key": str(uuid.uuid4())},
            )
            for _ in range(2)
        ]
    )
    assert sorted(r.status_code for r in results) == [200, 409]
    obj = next(r.json() for r in results if r.status_code == 200)
    obj = await act(c, obj)
    await request(
        c,
        f"/records/document/{obj['id']}",
        {**payload, "version": obj["version"]},
        method="PATCH",
        status=409,
    )
    revision = await act(c, obj, "revise")
    assert revision["revision"] == 2
    await act(c, obj, "revise", status=409)
    await act(c, revision)
    assert (await c.get(API + f"/records/document/{obj['id']}")).json()["status"] == "RETIRED"
    assert (await c.get(API + "/records/document")).json()["total"] == 2


async def test_quality_standards_capa_coa_and_print_data(ctx):
    c = ctx["client"]
    raw, order, customer, wh = await manufactured(c)
    lot = order["output_lot_id"]
    standard = await create(
        c,
        "standard",
        {
            "product_id": order["product_id"],
            "test_name": "합성 수치",
            "unit": "TEST",
            "lower": "1",
            "upper": "5",
            "method": "실제 기준 아님 / 시험용",
        },
    )
    standard = await act(c, standard)
    incoming = await create(
        c,
        "incoming",
        {"lot_id": lot, "standard_id": standard["id"], "measurement": "9", "evidence": "합성 실패 시험"},
    )
    incoming = await act(c, incoming)
    assert incoming["result"]["inspection_result"] == "FAIL"
    coa = await create(c, "coa", {"lot_id": lot, "standard_id": standard["id"], "statement": "합성 성적서"})
    await act(c, coa, status=409)
    ncr = await create(
        c, "ncr", {"lot_id": lot, "finding": "합성 이탈", "severity": "MAJOR", "containment": "격리"}
    )
    ncr = await act(c, ncr)
    assert ncr["result"]["hold_id"]
    capa = await create(
        c,
        "capa",
        {
            "ncr_id": ncr["id"],
            "root_cause": "원인 분석",
            "action": "조치",
            "owner": "시험자",
            "due_date": "2026-12-20",
        },
    )
    capa = await act(c, capa)
    await act(c, capa, "close", status=422)
    await act(c, capa, "close", reason="효과 검증 완료")
    async with SessionLocal() as db:
        assert (
            await db.scalar(
                select(func.count()).select_from(Hold).where(Hold.lot_id == lot, Hold.released_at.is_(None))
            )
            == 2
        )


async def test_equipment_events_duplicate_out_of_order_and_counter_reset(ctx):
    c = ctx["client"]
    line = (await c.post("/api/v1/masters/lines", json={"code": "LINE", "name": "시험 라인"})).json()
    device = await create(
        c,
        "equipment",
        {"line_id": line["id"], "model": "시험", "serial": "TEST-001", "specification": "실제 장비 아님"},
    )
    device = await act(c, device)
    gateway = await create(
        c, "gateway", {"address": "local-test", "protocol": "HTTP_JSON", "description": "합성 수집기"}
    )
    gateway = await act(c, gateway)
    event = {
        "equipment_id": device["id"],
        "gateway_id": gateway["id"],
        "event_key": "event-0001",
        "observed_at": now().isoformat(),
        "counter": 10,
        "status": "RUNNING",
    }
    first = await request(c, "/equipment-events", event)
    again = await request(c, "/equipment-events", event)
    assert first["id"] == again["id"]
    await request(c, "/equipment-events", {**event, "counter": 11}, status=409)
    old = await request(
        c,
        "/equipment-events",
        {
            **event,
            "event_key": "event-0002",
            "observed_at": (now() - timedelta(hours=1)).isoformat(),
            "counter": 11,
        },
    )
    assert old["disposition"] == "HELD"
    reset = await request(
        c,
        "/equipment-events",
        {**event, "event_key": "event-0003", "observed_at": now().isoformat(), "counter": 0},
    )
    assert reset["disposition"] == "HELD"
    report = (await c.get(API + "/reports/telemetry")).json()
    assert report["items"][0]["라인 ID"] == line["id"]
    assert report["items"][0]["생산 라인"] == "시험 라인"
    assert report["items"][0]["카운터"] == "10"
    assert report["items"][0]["수집 상태"] == "정상 수신"
    assert report["items"][0]["가동 상태"] == "RUNNING"
    assert report["items"][0]["마지막 수신"] != "—"
    assert (await c.get(API + "/records/counter")).json()["total"] == 2
    async with SessionLocal() as db:
        assert (
            await db.scalar(
                select(func.count()).select_from(Telemetry).where(Telemetry.site_id == ctx["site"].id)
            )
            == 3
        )


async def test_report_numbers_evidence_and_scope(ctx):
    c = ctx["client"]
    raw, order, customer, wh = await manufactured(c)
    await accepted(c, order["output_lot_id"])
    await operation(
        c,
        "/shipments",
        {"code": "S1", "lot_id": order["output_lot_id"], "customer_id": customer["id"], "quantity": "1"},
    )
    today = date.today().isoformat()
    q = await create(
        c, "query", {"topic": "PRODUCTION", "start_date": today, "end_date": today, "question": "생산 집계"}
    )
    q = await act(c, q, "analyze")
    assert q["result"]["mode"] == "LOCAL_AGGREGATE"
    assert len(q["result"]["evidence"]["shipment_ids"]) == 1
    assert len(q["result"]["evidence"]["movement_ids"]) == 4
    shipment_rows = (await c.get(API + "/reports/shipments")).json()["items"]
    shipped = next(r for r in shipment_rows if r["출하"] == "S1")
    assert shipped["품목코드"]
    assert shipped["품목"]
    assert shipped["단위"]
    assert shipped["거래처"] == customer["name"]
    assert Decimal(shipped["수량"]) == 1
    work_orders = (await c.get(API + "/reports/orders")).json()["items"]
    work_order = next(r for r in work_orders if r["id"] == order["id"])
    assert work_order["품목코드"]
    assert work_order["양품"] != ""
    assert work_order["산출 LOT"]
    assert "손실" in work_order
    for view in {v[3] for v in VIEWS.values()}:
        r = await c.get(API + "/reports/" + view)
        assert r.status_code == 200, r.text
    assert (
        await c.get(API + "/reports/dashboard?start_date=2026-12-20&end_date=2026-12-01")
    ).status_code == 422
    assert (
        await c.get(API + "/reports/dashboard", headers={"X-Site-ID": ctx["other"].id})
    ).status_code == 404
    async with AsyncClient(
        transport=ctx["transport"],
        base_url="http://localhost:3000",
        headers={"origin": "http://localhost:3000"},
    ) as v:
        r = await v.post(
            "/api/v1/auth/login", json={"username": ctx["viewer"].username, "password": ctx["password"]}
        )
        v.headers.update({"X-Site-ID": ctx["site"].id, "X-CSRF-Token": r.json()["csrf_token"]})
        assert (await v.get(API + "/reports/dashboard")).status_code == 403
        await request(v, "/records/document", {"code": "DENIED", "title": "denied", "data": {}}, status=403)


async def test_all_catalog_records_validate_fields_and_persist(ctx):
    c = ctx["client"]
    raw, order, customer, wh = await manufactured(c)
    line = (await c.post("/api/v1/masters/lines", json={"code": "L", "name": "시험 라인"})).json()
    sources = {
        "products": order["product_id"],
        "lots": order["output_lot_id"],
        "orders": order["id"],
        "boms": order["bom_id"],
        "warehouses": wh["id"],
        "customers": customer["id"],
        "lines": line["id"],
    }
    await accepted(c, order["output_lot_id"])
    shipment = await operation(
        c,
        "/shipments",
        {"code": "S", "lot_id": order["output_lot_id"], "customer_id": customer["id"], "quantity": "1"},
    )
    sources["shipments"] = shipment["id"]
    for kind in ["equipment", "standard", "ncr"]:
        spec = CATALOG[kind]
        data = {}
        for f in spec["fields"]:
            data[f["key"]] = (
                sources[f["source"]]
                if f["source"]
                else f["options"][0]
                if f["options"]
                else "2026-12-11"
                if f["type"] == "date"
                else "1"
                if f["type"] in {"integer", "decimal", "number"}
                else "합성 검증"
            )
        obj = await create(c, kind, data)
        obj = await act(c, obj)
        sources[kind] = obj["id"]
    # Every declared screen has an accepted, typed payload, durable list and detail, and rejects extra fields.
    for kind, spec in CATALOG.items():
        data = {}
        for f in spec["fields"]:
            data[f["key"]] = (
                sources[f["source"]]
                if f["source"]
                else f["options"][0]
                if f["options"]
                else "2026-12-11"
                if f["type"] == "date"
                else "1"
                if f["type"] in {"integer", "decimal", "number"}
                else "합성 검증"
            )
        if kind == "purchase":
            data["product_id"] = raw["product_id"]
        obj = await create(c, kind, data)
        detail = (await c.get(API + f"/records/{kind}/{obj['id']}")).json()
        assert detail["data"] == obj["data"]
        assert (await c.get(API + f"/records/{kind}")).status_code == 200
        await request(
            c,
            "/records/" + kind,
            {"code": "BAD-" + kind, "title": "오류", "data": {**data, "unexpected": "not allowed"}},
            status=422,
        )
        for source in {f["source"] for f in spec["fields"] if f["source"]}:
            assert (await c.get(API + f"/options/{kind}/{source}")).status_code == 200


async def test_actual_yield_loss_and_kpi_target(ctx):
    c = ctx["client"]
    raw, bom, wh, customer = await setup(c)
    lot = await operation(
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
    order = await operation(c, "/orders", {"code": "W", "bom_id": bom["id"], "quantity": "5"})
    await operation(
        c, f"/orders/{order['id']}/issue", {"allocations": [{"lot_id": lot["id"], "quantity": "10"}]}
    )
    await operation(
        c,
        f"/orders/{order['id']}/complete",
        {"code": "F", "warehouse_id": wh["id"], "actual_quantity": "4", "scrap_quantity": "1"},
        status=422,
    )
    result = await operation(
        c,
        f"/orders/{order['id']}/complete",
        {
            "code": "F",
            "warehouse_id": wh["id"],
            "actual_quantity": "4",
            "scrap_quantity": "1",
            "loss_reason": "합성 손실 기록",
        },
    )
    async with SessionLocal() as db:
        assert (await db.get(Lot, result["output_lot_id"])).balance == 4
    report = (await c.get(API + "/reports/yield")).json()
    assert Decimal(report["items"][0]["지시 대비 양품률 (%)"]) == 80
    assert Decimal(report["items"][0]["지시 대비 손실률 (%)"]) == 20
    assert report["items"][0]["품목코드"]
    assert report["items"][0]["실적구분"] == "입력 실적"
    kpi = await create(
        c,
        "kpi",
        {
            "metric": "WORK_ORDER_COMPLETION",
            "target": "90",
            "start_date": "2020-01-01",
            "end_date": "2030-01-01",
        },
    )
    await act(c, kpi)
    dashboard = (await c.get(API + "/reports/dashboard")).json()
    assert dashboard["summary"][0]["target"] == "90"
    settings = await create(
        c, "general_settings", {"timezone": "Asia/Seoul", "site_label": "검증 사업장", "notice": "검증 공지"}
    )
    await act(c, settings)
    assert (await c.get(API + "/appearance")).json()["notice"] == "검증 공지"


async def test_remote_ai_unconfigured_and_read_only_adapter(ctx, monkeypatch):
    import json

    from pydantic import SecretStr

    from app.domains.business import llm
    from app.infrastructure.config import settings

    c = ctx["client"]
    ai = await create(c, "ai_settings", {"mode": "REMOTE", "policy": "합성 공급자 검증"})
    await act(c, ai, status=409)
    monkeypatch.setattr(settings, "ai_endpoint", "https://example.invalid/chat")
    monkeypatch.setattr(settings, "ai_model", "test-model")
    monkeypatch.setattr(settings, "ai_api_key", SecretStr("synthetic-test-key"))
    captured = []

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def read(self, size):
            return json.dumps({"choices": [{"message": {"content": "합성 응답: 등록된 실적 없음"}}]}).encode()

    class Opener:
        def open(self, request, timeout):
            captured.append(json.loads(request.data))
            return Response()

    monkeypatch.setattr(llm, "build_opener", lambda *args: Opener())
    await act(c, ai)
    today = date.today().isoformat()
    query = await create(
        c, "query", {"topic": "PRODUCTION", "start_date": today, "end_date": today, "question": "합성 질의"}
    )
    result = await act(c, query, "analyze")
    assert result["result"]["mode"] == "REMOTE"
    assert result["result"]["text"] == "합성 응답: 등록된 실적 없음"
    assert captured[0]["model"] == "test-model"
    evidence = json.loads(captured[0]["messages"][1]["content"])["evidence"]
    assert "source_counts" in evidence and "movement_ids" not in evidence
    async with SessionLocal() as db:
        assert (
            await db.scalar(
                select(func.count()).select_from(Movement).where(Movement.site_id == ctx["site"].id)
            )
            == 0
        )


async def test_business_idempotency_foreign_objects_and_reports_permission(ctx):
    from app.infrastructure.models import Membership, Role
    from app.infrastructure.security import PERMISSIONS

    c = ctx["client"]
    raw, bom, wh, customer = await setup(c)
    payload = {
        "code": "ONCE",
        "title": "합성 발주",
        "data": {
            "partner_id": customer["id"],
            "product_id": raw["id"],
            "quantity": "1",
            "due_date": "2026-12-20",
        },
    }
    results = await asyncio.gather(
        *[request(c, "/records/purchase", payload, key="business-retry-key") for _ in range(2)]
    )
    assert results[0] == results[1]
    await request(
        c, "/records/purchase", {**payload, "title": "다른 요청"}, key="business-retry-key", status=409
    )
    async with SessionLocal() as db:
        other_role = Role(site_id=ctx["other"].id, name="other", permissions=PERMISSIONS)
        db.add(other_role)
        await db.flush()
        db.add(Membership(site_id=ctx["other"].id, user_id=ctx["admin"].id, role_id=other_role.id))
        await db.commit()
    foreign = await c.post(
        API + "/records/purchase",
        json=payload,
        headers={"X-Site-ID": ctx["other"].id, "Idempotency-Key": str(uuid.uuid4())},
    )
    assert foreign.status_code == 404
    assert (
        await c.get(API + f"/records/purchase/{results[0]['id']}", headers={"X-Site-ID": ctx["other"].id})
    ).status_code == 404
    async with SessionLocal() as db:
        role = await db.get(Role, ctx["admin_role"].id)
        role.permissions = ["master.read", "product.read", "inventory.read"]
        await db.commit()
    result = await c.get(API + "/reports/raw")
    assert result.status_code == 200
    assert result.json()["summary"] == []
    assert set(result.json()["evidence"]) == {"movement_ids"}
    assert (await c.get(API + "/reports/dashboard")).status_code == 403


async def test_alarm_source_kind_and_resolution(ctx):
    c = ctx["client"]
    record = await create(
        c,
        "instrument",
        {
            "serial": "ALARM-TEST",
            "unit": "C",
            "calibration_due": "2000-01-01",
            "certificate": "합성 교정 알람 검증",
        },
    )
    record = await act(c, record)
    response = await c.get(API + "/reports/alarms")
    assert response.status_code == 200
    alarm = next(r for r in response.json()["items"] if r["id"] == record["id"])
    assert alarm["source_kind"] == "instrument"
    assert alarm["유형"] == "기한 초과"
    assert alarm["대상"] == record["code"]
    await act(c, record, "close", reason="합성 조치 완료")
    rows = (await c.get(API + "/reports/alarms")).json()["items"]
    assert not any(r["id"] == record["id"] for r in rows)


async def test_plan_equipment_and_kpi_contract(ctx):
    c = ctx["client"]
    equipment = await create(c, "equipment", {"model": "XBC-DN32H", "specification": "합성 계획 장비"})
    assert equipment["status"] == "DRAFT"
    assert equipment["data"]["serial"] == ""
    assert equipment["data"]["line_id"] == ""
    for metric, target in [("HOURLY_PRODUCTION", "4500"), ("PROCESS_DEFECT_RATE", "3.8")]:
        row = await create(
            c,
            "kpi",
            {"metric": metric, "target": target, "start_date": "2026-01-01", "end_date": "2027-12-31"},
        )
        await act(c, row)
    response = await c.get(API + "/reports/dashboard")
    assert response.status_code == 200
    assert all(m.get("target") not in {"4500", "3.8"} for m in response.json()["summary"])
    await request(
        c,
        "/records/kpi",
        {
            "code": "BAD-" + uuid.uuid4().hex[:8],
            "title": "잘못된 불량률",
            "data": {
                "metric": "PROCESS_DEFECT_RATE",
                "target": "101",
                "start_date": "2026-01-01",
                "end_date": "2027-12-31",
            },
        },
        status=422,
    )


async def test_plan_equipment_monitoring_includes_drafts_without_false_alarm(ctx):
    from app.domains.business.models import Record

    c = ctx["client"]
    payload = {"model": "계획 모델", "specification": "전용 테스트 DB 자료"}
    production = await create(c, "equipment", payload, code="DS26-FILL-01")
    await create(c, "equipment", payload, code="DS26-PLC-M-01")
    await create(c, "equipment", payload, code="DS26-AP-01")
    await create(c, "equipment", payload, code="NONPLAN-DRAFT")
    cancelled = await create(c, "equipment", payload, code="DS26-RETORT-02")
    await act(c, cancelled, "cancel", reason="취소 장비 제외 검증")
    async with SessionLocal() as db:
        db.add(
            Record(
                site_id=ctx["other"].id,
                kind="equipment",
                code="DS26-COLD-01",
                title="다른 사업장",
                data=payload,
            )
        )
        await db.commit()
    response = await c.get(API + "/reports/telemetry")
    assert response.status_code == 200
    rows = response.json()["items"]
    assert len(rows) == 3
    assert all(r["라인 ID"] == "" and r["생산 라인"] == "라인 미지정" for r in rows)
    assert {r["장비 분류"] for r in rows} == {"생산 설비", "수집·제어", "운영·네트워크"}
    assert all(r["카운터"] == "—" and r["가동 상태"] == "—" for r in rows)
    assert {r["수집 상태"] for r in rows} == {"연결 준비", "운영 장비"}
    alarms = (await c.get(API + "/reports/alarms")).json()["items"]
    assert not any(r["유형"] == "설비 미연결/수집 지연" for r in alarms)
    await act(c, production)
    alarms = (await c.get(API + "/reports/alarms")).json()["items"]
    assert any(r["대상"] == "DS26-FILL-01" for r in alarms)


async def test_sales_audit_scope_and_search(ctx):
    c = ctx["client"]
    raw, bom, wh, customer = await setup(c)
    product_id = (await c.get("/api/v1/products")).json()["items"]
    fg = next(p for p in product_id if p["type"] == "FG")
    sale = await create(
        c,
        "sales",
        {"partner_id": customer["id"], "product_id": fg["id"], "quantity": "2", "due_date": "2026-12-20"},
        code="AUDIT-SALES-TEST",
    )
    await act(c, sale)
    response = await c.get(
        "/api/v1/audit-events", params={"scope": "sales", "q": sale["code"], "page_size": 1}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["total"] == 2
    assert len(data["items"]) == 1
    assert data["items"][0]["target"] == sale["id"]
    assert sale["code"] in data["items"][0]["target_label"]
    empty = await c.get("/api/v1/audit-events", params={"scope": "sales", "q": "NO-MATCH"})
    assert empty.json()["total"] == 0
    other = await c.get(
        "/api/v1/audit-events", params={"scope": "sales"}, headers={"x-site-id": ctx["other"].id}
    )
    assert other.status_code in (403, 404)
