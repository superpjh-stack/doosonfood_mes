from collections import Counter
from datetime import datetime, time, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select

from app.domains.business.equipment import plan_info
from app.domains.business.models import Record, Telemetry
from app.domains.business.service import free_quantity
from app.domains.master.models import Master
from app.domains.operations.models import Hold, Inspection, Lot, Movement, Shipment, WorkOrder
from app.domains.product.models import Product
from app.infrastructure.models import now


async def dataset(db, site, start, end):
    tz = timezone(timedelta(hours=9))
    begin = datetime.combine(start, time.min, tzinfo=tz)
    finish = datetime.combine(end + timedelta(days=1), time.min, tzinfo=tz)

    async def rows(model):
        return (await db.scalars(select(model).where(model.site_id == site))).all()

    records = await rows(Record)
    lots = await rows(Lot)
    products = {p.id: p for p in await rows(Product)}
    masters = {m.id: m for m in await rows(Master)}
    movements = [m for m in await rows(Movement) if begin <= m.created_at < finish]
    inspections = [i for i in await rows(Inspection) if begin <= i.created_at < finish]
    shipments = [s for s in await rows(Shipment) if begin <= s.created_at < finish]
    orders = await rows(WorkOrder)
    holds = [h for h in await rows(Hold) if not h.released_at]
    telemetry = await rows(Telemetry)

    def product_name(id):
        return products[id].name if id in products else "품목 없음"

    def unit(id):
        return (
            masters[products[id].unit_id].code if id in products and products[id].unit_id in masters else ""
        )

    summary = [
        {
            "label": "작업지시 완료율 (전체)",
            "value": str(round(100 * sum(o.status == "COMPLETED" for o in orders) / len(orders), 1))
            if orders
            else "—",
            "unit": "%",
            "basis": "전체 완료 지시 / 전체 지시",
        },
        {
            "label": "기간 검사 적합률",
            "value": str(round(100 * sum(i.result == "PASS" for i in inspections) / len(inspections), 1))
            if inspections
            else "—",
            "unit": "%",
            "basis": "기간 적합 검사 건 / 기간 검사 건 (재검 포함)",
        },
        {"label": "기간 출하", "value": str(len(shipments)), "unit": "건", "basis": "선택 기간 확정 출하 건"},
        {"label": "미해결 보류", "value": str(len(holds)), "unit": "건", "basis": "현재 미해결 원인별 보류"},
    ]
    # Unit-separated production totals. Never add KG and EA together.
    totals = {}
    for m in movements:
        lot = next((lot_row for lot_row in lots if lot_row.id == m.lot_id), None)
        if lot:
            key = (m.kind, unit(lot.product_id))
            totals[key] = totals.get(key, Decimal(0)) + m.quantity
    inventory = []
    for lot in lots:
        inventory.append(
            {
                "id": lot.id,
                "LOT": lot.code,
                "품목": product_name(lot.product_id),
                "유형": products[lot.product_id].type,
                "현재고": str(lot.balance),
                "예약 제외 수량": str(await free_quantity(db, lot)),
                "단위": unit(lot.product_id),
                "체류 일수": str((now() - lot.created_at).days),
                "입고일": lot.created_at.date().isoformat(),
            }
        )
    due = []
    alarms = []
    for h in holds:
        lot_row = next((lot_row for lot_row in lots if lot_row.id == h.lot_id), None)
        alarms.append(
            {
                "id": h.id,
                "유형": "품질 보류",
                "대상": lot_row.code if lot_row else h.lot_id,
                "내용": h.reason,
                "상태": "미해결",
            }
        )
    for r in records:
        if r.status == "ACTIVE" and r.data.get("result") == "FAIL":
            alarms.append(
                {
                    "id": r.id,
                    "유형": "점검 부적합",
                    "대상": r.code,
                    "내용": r.title,
                    "상태": "조치 필요",
                    "source_kind": r.kind,
                }
            )
        if r.status == "ACTIVE" and (r.data.get("due_date") or r.data.get("calibration_due")):
            date = r.data.get("due_date") or r.data.get("calibration_due")
            due.append(
                {"id": r.id, "날짜": date, "종류": r.kind, "번호": r.code, "제목": r.title, "상태": r.status}
            )
            if date < now().astimezone(tz).date().isoformat():
                alarms.append(
                    {
                        "id": r.id,
                        "유형": "기한 초과",
                        "source_kind": r.kind,
                        "대상": r.code,
                        "내용": r.title + " / " + date,
                        "상태": "미처리",
                    }
                )
    devices = []
    for r in records:
        info = plan_info(r.code)
        if r.kind != "equipment" or (r.status != "ACTIVE" and not (info and r.status == "DRAFT")):
            continue
        events = sorted(
            [e for e in telemetry if e.equipment_id == r.id and e.disposition == "ACCEPTED"],
            key=lambda e: e.observed_at,
            reverse=True,
        )
        latest = events[0] if events else None
        stale = not latest or now() - latest.received_at > timedelta(minutes=5)
        infrastructure = bool(info and info[0] == "운영·네트워크")
        connection = (
            "정상 수신"
            if latest and not stale
            else "수집 지연"
            if latest
            else "운영 장비"
            if infrastructure
            else "연결 준비"
            if r.status == "DRAFT"
            else "미연결"
        )
        devices.append(
            {
                "id": r.id,
                "라인 ID": r.data.get("line_id") if r.data.get("line_id") in masters else "",
                "생산 라인": masters[r.data["line_id"]].name
                if r.data.get("line_id") in masters
                else "라인 미지정",
                "설비": r.code,
                "이름": r.title,
                "상태": connection if not latest or stale else latest.status,
                "장비 분류": info[0] if info else "기타 설비",
                "공정·용도": info[1] if info else "미지정",
                "관리 항목": info[2] if info else "상태 · 카운터",
                "모델": r.data.get("model", "미지정"),
                "등록 상태": "계획 초안" if r.status == "DRAFT" else "확정",
                "출처": "사업계획서" if info else "설비 마스터",
                "수집 상태": connection,
                "가동 상태": latest.status if latest else "—",
                "마지막 수신": latest.received_at.isoformat() if latest else "—",
                "카운터": str(latest.counter) if latest else "—",
                "마지막 관측": latest.observed_at.isoformat() if latest else "—",
                "수집 건수": str(len(events)),
            }
        )
        if stale and r.status == "ACTIVE" and not infrastructure:
            alarms.append(
                {
                    "id": r.id,
                    "유형": "설비 미연결/수집 지연",
                    "대상": r.code,
                    "내용": "5분 이내 수집 이벤트 없음",
                    "상태": "확인 필요",
                }
            )
    evidence = {
        "movement_ids": [m.id for m in movements],
        "inspection_ids": [i.id for i in inspections],
        "shipment_ids": [s.id for s in shipments],
        "order_ids": [o.id for o in orders],
    }
    return dict(
        summary=summary,
        records=records,
        inventory=inventory,
        alarms=alarms,
        devices=devices,
        calendar=sorted(due, key=lambda r: r["날짜"]),
        orders=orders,
        shipments=shipments,
        inspections=inspections,
        movements=movements,
        totals=totals,
        evidence=evidence,
        products=products,
        masters=masters,
        lots=lots,
        unit=unit,
    )


async def report(db, site, view, start, end):
    d = await dataset(db, site, start, end)
    records = d["records"]
    rows = []
    notice = "선택 사업장의 실제 저장 데이터입니다. 기간은 한국 표준시 기준입니다."
    if view in {"raw", "finished", "aging"}:
        rows = [
            r
            for r in d["inventory"]
            if view == "aging" or r["유형"] in ({"RAW", "PACK"} if view == "raw" else {"FG"})
        ]
        if view == "aging":
            rows.sort(key=lambda r: int(r["체류 일수"]), reverse=True)
        notice = "현재 LOT 재고와 최초 입고 후 경과일입니다. 소비기한·유효기간 판정을 의미하지 않습니다. 예약 제외 수량에도 품질 보류·검사 제한이 추가 적용됩니다."
    elif view == "alarms":
        rows = d["alarms"]
        notice = "미해결 품질 보류·기한 초과·설비 수집 지연을 현재 상태에서 계산합니다. 원 업무를 조치하면 목록에 반영됩니다."
    elif view == "telemetry":
        rows = d["devices"]
        notice = "수집 API에서 실제 수신한 마지막 정상 이벤트만 표시합니다. 미연결 설비에 가상 가동 상태를 표시하지 않습니다."
    elif view == "calendar":
        rows = [r for r in d["calendar"] if r["종류"] == "sales"]
    elif view in {"purchase", "sales"}:
        rows = [
            {
                "id": r.id,
                "번호": r.code,
                "제목": r.title,
                "품목": d["products"][r.data["product_id"]].name,
                "수량": r.data["quantity"],
                "단위": d["unit"](r.data["product_id"]),
                "납기": r.data["due_date"],
                "상태": r.status,
                "이행": str(r.result.get("quantity", "0")),
            }
            for r in records
            if r.kind == view
        ]
    elif view == "orders":
        rows = [
            {
                "id": o.id,
                "지시": o.code,
                "품목코드": d["products"][o.product_id].code,
                "양품": str(o.actual_quantity) if o.actual_quantity is not None else "",
                "손실": str(o.scrap_quantity) if o.scrap_quantity is not None else "",
                "산출 LOT": next((lot.code for lot in d["lots"] if lot.id == o.output_lot_id), ""),
                "품목": d["products"][o.product_id].name,
                "수량": str(o.quantity),
                "단위": d["unit"](o.product_id),
                "상태": o.status,
            }
            for o in d["orders"]
        ]
    elif view == "shipments":
        lots_by_id = {lot.id: lot for lot in d["lots"]}
        for shipment in d["shipments"]:
            lot = lots_by_id[shipment.lot_id]
            product = d["products"][lot.product_id]
            customer = d["masters"].get(shipment.customer_id)
            rows.append(
                {
                    "id": shipment.id,
                    "출하": shipment.code,
                    "시각": shipment.created_at.isoformat(),
                    "LOT": lot.code,
                    "품목코드": product.code,
                    "품목": product.name,
                    "단위": d["unit"](lot.product_id),
                    "거래처": customer.name if customer else "거래처 정보 없음",
                    "수량": str(shipment.quantity),
                }
            )
        notice = "확정 출하 수량 기준 실적입니다. 금액·매출 인식 기준은 제공하지 않습니다."
    elif view in {"answers", "daily", "weekly"}:
        rows = [
            {
                "id": r.id,
                "번호": r.code,
                "제목": r.title,
                "생성일": r.updated_at.isoformat(),
                "방식": r.result.get("mode", ""),
                "결과": r.result.get("text", ""),
            }
            for r in records
            if r.kind in {"query", "report"} and r.status == "CLOSED"
        ]
        notice = "저장된 집계·요약 결과입니다. 각 결과의 방식을 확인하세요. 원격 AI의 요약은 참고 초안이며 업무 판정을 수행하지 않습니다."
    elif view == "quality_summary":
        counts = Counter(i.result for i in d["inspections"])
        rows = [{"id": k, "판정": k, "검사 건수": str(v)} for k, v in counts.items()]
        notice = "검사 건수 기준 요약으로 불량 제품 수량이나 불량률과 다릅니다."
    elif view == "downtime_summary":
        rows = [
            {
                "id": r.id,
                "보전": r.code,
                "작업일": r.data["performed_date"],
                "비가동 분": r.data["downtime_minutes"],
                "원인": r.data["cause"],
            }
            for r in records
            if r.kind == "maintenance"
            and r.status in {"ACTIVE", "CLOSED"}
            and start.isoformat() <= r.data["performed_date"] <= end.isoformat()
        ]
    elif view == "yield":
        for o in d["orders"]:
            if o.status != "COMPLETED":
                continue
            rows.append(
                {
                    "id": o.id,
                    "지시": o.code,
                    "품목코드": d["products"][o.product_id].code,
                    "품목": d["products"][o.product_id].name,
                    "실적구분": "입력 실적" if o.actual_quantity is not None else "이전 전량 완료 기록",
                    "지시 대비 손실률 (%)": str(round(100 * o.scrap_quantity / o.quantity, 2))
                    if o.scrap_quantity is not None
                    else "미등록",
                    "계획량": str(o.quantity),
                    "산출량": str(o.actual_quantity if o.actual_quantity is not None else o.quantity),
                    "단위": d["unit"](o.product_id),
                    "지시 대비 양품률 (%)": str(round(100 * o.actual_quantity / o.quantity, 2))
                    if o.actual_quantity is not None
                    else "이전 전량 완료 기록",
                    "손실": str(o.scrap_quantity) if o.scrap_quantity is not None else "미등록",
                    "사유": o.loss_reason or "—",
                }
            )
        notice = "최종 완료 시 입력한 양품·손실량입니다. 양품률은 양품량/지시량이며 서로 다른 원료 단위를 합산한 재료 수율이 아닙니다. 이전 기록의 손실은 추정하지 않습니다."
    else:
        rows = [
            {"id": kind + unit, "거래": kind, "수량": str(amount), "단위": unit}
            for (kind, unit), amount in d["totals"].items()
        ]
    if view in {"production_summary", "dashboard"}:
        notice += " 서로 다른 단위의 수량은 합산하지 않습니다."
    for target in sorted(
        (
            r
            for r in records
            if r.kind == "kpi"
            and r.status == "ACTIVE"
            and r.data["start_date"] <= str(end) <= r.data["end_date"]
        ),
        key=lambda r: r.updated_at,
    ):
        index = {"WORK_ORDER_COMPLETION": 0, "INSPECTION_PASS": 1, "SHIPMENT_COUNT": 2}.get(
            target.data["metric"]
        )
        if index is not None:
            d["summary"][index]["target"] = target.data["target"]
    return {
        "view": view,
        "start_date": str(start),
        "end_date": str(end),
        "generated_at": now().isoformat(),
        "summary": d["summary"],
        "items": rows,
        "notice": notice,
        "evidence": d["evidence"],
    }


async def analysis_result(db, site, obj):
    from datetime import date

    start = date.fromisoformat(obj.data["start_date"])
    end = date.fromisoformat(obj.data["end_date"])
    view = {
        "PRODUCTION": "production_summary",
        "QUALITY": "quality_summary",
        "INVENTORY": "aging",
        "SHIPPING": "shipments",
        "DOWNTIME": "downtime_summary",
    }.get(obj.data.get("topic"), "dashboard")
    result = await report(db, site, view, start, end)
    active = await db.scalar(
        select(Record)
        .where(Record.site_id == site, Record.kind == "ai_settings", Record.status == "ACTIVE")
        .order_by(Record.updated_at.desc())
        .limit(1)
    )
    if active and active.data["mode"] == "REMOTE":
        from app.domains.business.llm import summarize

        result["text"] = await summarize(
            obj.data.get("question", obj.data.get("purpose", "기간 업무 요약")), result
        )
        result["mode"] = "REMOTE"
        result["notice"] = (
            "외부 AI 참고 요약입니다. 원장 수치와 근거를 확인하세요. 업무 변경이나 품질 적합 판정은 수행하지 않았습니다."
        )
        return result
    result["mode"] = "LOCAL_AGGREGATE"
    result["text"] = (
        f"{start} ~ {end} / 로컬 집계\n"
        + "\n".join(f"{r['label']}: {r['value']} {r['unit']} ({r['basis']})" for r in result["summary"])
        + "\n"
        + result["notice"]
    )
    return result
