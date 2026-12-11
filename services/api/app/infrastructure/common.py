from datetime import datetime
from decimal import Decimal

from sqlalchemy import func, inspect, select

from app.infrastructure.errors import fail
from app.infrastructure.models import Audit


def public(obj):
    result = {}
    for column in inspect(type(obj)).columns:
        if column.key in {"password_hash", "token_hash"}:
            continue
        value = getattr(obj, column.key)
        result[column.key] = (
            str(value)
            if isinstance(value, Decimal)
            else value.isoformat()
            if isinstance(value, datetime)
            else value
        )
    return result


async def owned(db, model, id, site):
    obj = await db.scalar(
        select(model).where(model.id == id, model.site_id == site).execution_options(populate_existing=True)
    )
    if not obj:
        fail("데이터를 찾을 수 없습니다.", 404, "NOT_FOUND")
    return obj


def version_check(obj, version):
    if obj.version != version:
        fail("다른 사용자가 변경했습니다. 최신 데이터를 다시 불러오세요.", 409, "VERSION_CONFLICT")


def audit(db, request, action, target="", site=None):
    actor = getattr(request.state, "actor", None)
    db.add(
        Audit(
            site_id=site or getattr(request.state, "site_id", None),
            actor_id=actor.id if actor else None,
            actor_name=actor.name if actor else "미인증",
            action=action,
            target=str(target),
            request_id=request.state.request_id,
        )
    )


async def listing(db, model, clauses, page, page_size, order=None):
    total = await db.scalar(select(func.count()).select_from(model).where(*clauses))
    stmt = select(model).where(*clauses).order_by(order if order is not None else model.id)
    rows = (await db.scalars(stmt.offset((page - 1) * page_size).limit(page_size))).all()
    return {"items": [public(x) for x in rows], "total": total, "page": page, "page_size": page_size}
