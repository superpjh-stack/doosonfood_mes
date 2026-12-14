from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request
from pydantic import AwareDatetime, Field
from sqlalchemy import or_, select

from app.domains.business.analytics import analysis_result, report
from app.domains.business.catalog import CATALOG, VIEWS
from app.domains.business.models import Record, Telemetry
from app.domains.business.service import (
    MASTER_KINDS,
    MODELS,
    approval_effect,
    execution,
    links,
    reference,
    validated,
)
from app.domains.master.models import Master
from app.domains.operations.router import finish, replay
from app.infrastructure.common import listing, owned, public, version_check
from app.infrastructure.config import settings
from app.infrastructure.database import get_db
from app.infrastructure.errors import fail
from app.infrastructure.models import now
from app.infrastructure.schemas import Code, Input, Text
from app.infrastructure.security import current, permissions_for, scoped

router = APIRouter(prefix="/business", tags=["확장 업무"])


class Create(Input):
    code: Code
    title: Text
    data: dict = Field(default_factory=dict)


class Update(Input):
    title: Text
    version: int = Field(ge=1)
    data: dict


class Action(Input):
    version: int = Field(ge=1)
    action: Literal["approve", "close", "cancel", "revise", "receive", "ship", "launch", "release", "analyze"]
    reason: str = Field(default="", max_length=1000)
    lot_code: Code | None = None
    lot_id: Text | None = None
    warehouse_id: Text | None = None


class Event(Input):
    equipment_id: Text
    gateway_id: Text
    event_key: str = Field(min_length=8, max_length=100)
    observed_at: AwareDatetime
    counter: int = Field(ge=0, le=2147483647)
    status: Literal["RUNNING", "IDLE", "STOPPED", "FAULT"]


async def access(kind, request, db, write=False):
    if kind not in CATALOG:
        fail("업무 종류를 찾을 수 없습니다.", 404, "NOT_FOUND")
    auth = await current(request, db)
    return await scoped(CATALOG[kind]["permission"] + (".write" if write else ".read"))(request, auth, db)


@router.get("/catalog")
async def catalog(request: Request, db=Depends(get_db), auth=Depends(current)):
    site = await scoped("master.read")(request, auth, db)
    permissions, _ = await permissions_for(db, auth[0].id, site)
    from app.domains.business.llm import configured

    return {
        "items": [s for s in CATALOG.values() if s["permission"] + ".read" in permissions],
        "views": [
            {"path": p, "title": v[0], "group": v[1], "permission": v[2] + ".read", "view": v[3]}
            for p, v in VIEWS.items()
            if v[2] + ".read" in permissions
        ],
        "environment": settings.environment,
        "external_ai_connected": configured(),
    }


@router.get("/records/{kind}")
async def records(
    kind: str,
    request: Request,
    db=Depends(get_db),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    q: str = Query("", max_length=120),
    status: str = Query("", max_length=20),
):
    site = await access(kind, request, db)
    clauses = [Record.site_id == site, Record.kind == kind]
    if q:
        clauses.append(or_(Record.code.ilike("%" + q + "%"), Record.title.ilike("%" + q + "%")))
    if status:
        clauses.append(Record.status == status)
    return await listing(db, Record, clauses, page, page_size, Record.updated_at.desc())


@router.get("/records/{kind}/{id}")
async def detail(kind: str, id: str, request: Request, db=Depends(get_db)):
    site = await access(kind, request, db)
    obj = await owned(db, Record, id, site)
    if obj.kind != kind:
        fail("기록을 찾을 수 없습니다.", 404, "NOT_FOUND")
    return public(obj)


@router.post("/records/{kind}")
async def create(kind: str, data: Create, request: Request, db=Depends(get_db)):
    site = await access(kind, request, db, True)
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    clean = await validated(db, site, kind, data.data)
    obj = Record(site_id=site, kind=kind, code=data.code, title=data.title, data=clean)
    db.add(obj)
    await db.flush()
    await links(db, obj)
    return await finish(db, request, site, state, obj, "BUSINESS_CREATE")


@router.patch("/records/{kind}/{id}")
async def update(kind: str, id: str, data: Update, request: Request, db=Depends(get_db)):
    site = await access(kind, request, db, True)
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    obj = await owned(db, Record, id, site)
    if obj.kind != kind:
        fail("기록을 찾을 수 없습니다.", 404, "NOT_FOUND")
    version_check(obj, data.version)
    if obj.status != "DRAFT":
        fail("초안만 수정할 수 있습니다.", 409, "IMMUTABLE")
    obj.data = await validated(db, site, kind, data.data)
    obj.title = data.title
    obj.version += 1
    obj.updated_at = now()
    await links(db, obj)
    return await finish(db, request, site, state, obj, "BUSINESS_UPDATE")


@router.post("/records/{kind}/{id}/actions")
async def action(kind: str, id: str, data: Action, request: Request, db=Depends(get_db)):
    site = await access(kind, request, db, True)
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    obj = await owned(db, Record, id, site)
    if obj.kind != kind:
        fail("기록을 찾을 수 없습니다.", 404, "NOT_FOUND")
    version_check(obj, data.version)
    if data.action not in CATALOG[kind]["actions"]:
        fail("허용되지 않은 작업입니다.")
    a = data.action
    if a == "revise":
        if obj.status not in {"ACTIVE", "CLOSED", "RETIRED"}:
            fail("발행·종결 기록에서 개정을 시작하세요.", 409, "INVALID_STATE")
        revisions = (
            await db.scalars(
                select(Record).where(Record.site_id == site, Record.kind == kind, Record.code == obj.code)
            )
        ).all()
        if any(r.status == "DRAFT" for r in revisions):
            fail("이미 작성 중인 개정이 있습니다.", 409, "DRAFT_EXISTS")
        obj = Record(
            site_id=site,
            kind=kind,
            code=obj.code,
            title=obj.title,
            revision=max(r.revision for r in revisions) + 1,
            data=dict(obj.data),
        )
        db.add(obj)
        await db.flush()
        await links(db, obj)
    elif a == "approve":
        if obj.status != "DRAFT":
            fail("초안만 확정할 수 있습니다.", 409, "INVALID_STATE")
        await validated(db, site, kind, obj.data)
        await approval_effect(db, obj)
        if "revise" in CATALOG[kind]["actions"]:
            previous = (
                await db.scalars(
                    select(Record).where(
                        Record.site_id == site,
                        Record.kind == kind,
                        Record.code == obj.code,
                        Record.status == "ACTIVE",
                    )
                )
            ).all()
            for old in previous:
                old.status = "RETIRED"
                old.version += 1
                old.updated_at = now()
        obj.status = "ACTIVE"
    elif a == "cancel":
        if obj.status != "DRAFT":
            fail("초안만 취소할 수 있습니다. 확정 거래는 취소할 수 없습니다.", 409, "INVALID_STATE")
        if not data.reason.strip():
            fail("취소 사유가 필요합니다.")
        obj.status = "CANCELLED"
        obj.result = {**obj.result, "reason": data.reason}
    elif a == "analyze":
        if obj.status != "DRAFT":
            fail("초안 분석 요청만 실행할 수 있습니다.", 409, "INVALID_STATE")
        obj.result = await analysis_result(db, site, obj)
        obj.status = "CLOSED"
    else:
        if obj.status != "ACTIVE":
            fail("확정 상태에서만 처리할 수 있습니다.", 409, "INVALID_STATE")
        if a == "close":
            if not data.reason.strip():
                fail("완료·효과 검증 근거를 입력하세요.")
            obj.result = {**obj.result, "closure": data.reason}
        else:
            await execution(db, obj, a, data.model_dump(exclude_none=True))
        obj.status = "CLOSED"
    obj.version = (obj.version or 0) + 1
    obj.updated_at = now()
    return await finish(db, request, site, state, obj, "BUSINESS_" + a.upper())


@router.get("/options/{kind}/{source}")
async def options(
    kind: str,
    source: str,
    request: Request,
    db=Depends(get_db),
    page: int = Query(1, ge=1),
    page_size: int = Query(100, ge=1, le=100),
):
    site = await access(kind, request, db)
    sources = {f["source"] for f in CATALOG[kind]["fields"] if f["source"]}
    sources |= {"warehouses"} if kind == "purchase" else {"lots"} if kind == "sales" else set()
    if source not in sources:
        fail("이 업무의 참조 목록이 아닙니다.", 404, "NOT_FOUND")
    model = MODELS[source][0] if source in MODELS else Master if source in MASTER_KINDS else Record
    clauses = [model.site_id == site]
    if model in {Master, Record}:
        clauses.append(model.kind == source)
    # Include retired records to keep historical references readable; inactive choices are disabled by the client.
    data = await listing(db, model, clauses, page, page_size, model.id)
    return {
        "items": [
            {
                "id": r["id"],
                "label": str(r.get("code", ""))
                + " · "
                + str(r.get("name", r.get("title", r.get("number", "")))),
                "status": r.get("status"),
                "active": r.get("active", True),
                **({"quantity": str(r["quantity"])} if source == "shipments" else {}),
            }
            for r in data["items"]
        ],
        "total": data["total"],
        "page": page,
        "page_size": page_size,
    }


VIEW_PERMS = {v[3]: v[2] + ".read" for v in VIEWS.values()}


@router.get("/reports/{view}")
async def reports(
    view: str,
    request: Request,
    start_date: date = Query(default_factory=lambda: date.today() - timedelta(days=30)),
    end_date: date = Query(default_factory=date.today),
    db=Depends(get_db),
    auth=Depends(current),
):
    if view not in VIEW_PERMS:
        fail("보고서를 찾을 수 없습니다.", 404, "NOT_FOUND")
    site = await scoped(VIEW_PERMS[view])(request, auth, db)
    if start_date > end_date or (end_date - start_date).days > 366:
        fail("기간은 시작일 이후 최대 366일입니다.")
    result = await report(db, site, view, start_date, end_date)
    permissions, _ = await permissions_for(db, auth[0].id, site)
    result["summary"] = [
        r
        for r, p in zip(
            result["summary"], ["production.read", "quality.read", "shipping.read", "quality.read"]
        )
        if p in permissions
    ]
    result["evidence"] = {
        k: v
        for k, v in result["evidence"].items()
        if {
            "movement_ids": "inventory.read",
            "inspection_ids": "quality.read",
            "shipment_ids": "shipping.read",
            "order_ids": "production.read",
        }[k]
        in permissions
    }
    return result


@router.post("/equipment-events")
async def ingest(data: Event, request: Request, site=Depends(scoped("equipment.write")), db=Depends(get_db)):
    state = await replay(db, request, site, data)
    if state[2] is not None:
        return state[2]
    await reference(db, site, "equipment", data.equipment_id)
    await reference(db, site, "gateway", data.gateway_id)
    if data.observed_at > now() + timedelta(minutes=5):
        fail("관측 시각이 현재보다 5분 이상 미래입니다.")
    old = await db.scalar(
        select(Telemetry).where(
            Telemetry.site_id == site,
            Telemetry.gateway_id == data.gateway_id,
            Telemetry.event_key == data.event_key,
        )
    )
    if old:
        if any(getattr(old, k) != v for k, v in data.model_dump().items()):
            fail("동일 이벤트 키의 내용이 다릅니다.", 409, "EVENT_CONFLICT")
        return await finish(db, request, site, state, old, "EVENT_REPLAY")
    latest = await db.scalar(
        select(Telemetry)
        .where(
            Telemetry.site_id == site,
            Telemetry.equipment_id == data.equipment_id,
            Telemetry.disposition == "ACCEPTED",
        )
        .order_by(Telemetry.observed_at.desc())
        .limit(1)
    )
    disposition = (
        "HELD"
        if latest and (data.observed_at <= latest.observed_at or data.counter < latest.counter)
        else "ACCEPTED"
    )
    obj = Telemetry(site_id=site, **data.model_dump(), disposition=disposition)
    db.add(obj)
    await db.flush()
    if disposition == "HELD":
        db.add(
            Record(
                site_id=site,
                kind="counter",
                code="E-" + obj.id[:32],
                title="수집 카운터 검토",
                data={
                    "equipment_id": data.equipment_id,
                    "previous": str(latest.counter),
                    "observed": str(data.counter),
                    "reason": "역순 시각 또는 카운터 감소",
                    "resolution": "",
                },
                result={"event_id": obj.id},
            )
        )
    return await finish(db, request, site, state, obj, "EQUIPMENT_EVENT")


@router.get("/appearance")
async def appearance(site=Depends(scoped("master.read")), db=Depends(get_db)):
    rows = (
        await db.scalars(
            select(Record)
            .where(
                Record.site_id == site,
                Record.kind.in_(["general_settings", "company", "instance"]),
                Record.status == "ACTIVE",
            )
            .order_by(Record.updated_at)
        )
    ).all()
    result = {
        "environment": settings.environment,
        "notice": "",
        "site_label": "",
        "company_name": "",
        "instance_name": "",
    }
    for row in rows:
        for key in result:
            if key in row.data:
                result[key] = row.data[key]
    return result


@router.get("/equipment-options")
async def equipment_options(site=Depends(scoped("equipment.read")), db=Depends(get_db)):
    rows = (
        await db.scalars(
            select(Record).where(
                Record.site_id == site, Record.kind.in_(["equipment", "gateway"]), Record.status == "ACTIVE"
            )
        )
    ).all()
    return {
        kind: [
            {"id": r.id, "label": r.code + " · " + r.title, "active": True, "status": r.status}
            for r in rows
            if r.kind == kind
        ]
        for kind in ["equipment", "gateway"]
    }
