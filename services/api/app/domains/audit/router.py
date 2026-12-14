from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_, select

from app.domains.business.models import Record
from app.infrastructure.common import listing
from app.infrastructure.database import get_db
from app.infrastructure.errors import fail
from app.infrastructure.models import Audit
from app.infrastructure.security import scoped

router = APIRouter(tags=["감사"])


@router.get("/audit-events")
async def events(
    q: str = "",
    scope: Literal["sales"] | None = None,
    result: str | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    site=Depends(scoped("audit.read")),
    db=Depends(get_db),
):
    if (since and since.tzinfo is None) or (until and until.tzinfo is None):
        fail("검색 시간에는 시간대를 포함하세요.")
    if since and until and since > until:
        fail("시작 시각은 종료 시각보다 늦을 수 없습니다.")
    clauses = [Audit.site_id == site]
    sales_ids = select(Record.id).where(Record.site_id == site, Record.kind == "sales")
    if scope == "sales":
        clauses.append(Audit.target.in_(sales_ids))
    if q:
        clauses.append(
            or_(
                Audit.actor_name.ilike(f"%{q}%"),
                Audit.action.ilike(f"%{q}%"),
                Audit.target.ilike(f"%{q}%"),
                Audit.target.in_(
                    sales_ids.where(or_(Record.code.ilike(f"%{q}%"), Record.title.ilike(f"%{q}%")))
                )
                if scope == "sales"
                else False,
            )
        )
    if result:
        clauses.append(Audit.result == result)
    if since:
        clauses.append(Audit.created_at >= since)
    if until:
        clauses.append(Audit.created_at <= until)
    response = await listing(db, Audit, clauses, page, page_size, Audit.created_at.desc())
    if scope == "sales":
        targets = [row["target"] for row in response["items"]]
        records = (
            await db.scalars(
                select(Record).where(Record.id.in_(targets), Record.site_id == site, Record.kind == "sales")
            )
        ).all()
        labels = {r.id: f"{r.code} · {r.title}" for r in records}
        for row in response["items"]:
            row["target_label"] = labels.get(row["target"], row["target"])
    return response
