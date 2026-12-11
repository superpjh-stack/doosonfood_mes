from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import or_, select

from app.domains.master.models import Master
from app.domains.master.schemas import MasterCreate, MasterUpdate
from app.domains.master.service import check_kind, referenced, validate
from app.infrastructure.common import audit, listing, owned, public, version_check
from app.infrastructure.database import get_db
from app.infrastructure.errors import fail
from app.infrastructure.security import scoped

router = APIRouter(prefix="/masters", tags=["기준정보"])


@router.get("/{kind}")
async def list_master(
    kind: str,
    q: str = "",
    active: bool | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    site=Depends(scoped("master.read")),
    db=Depends(get_db),
):
    check_kind(kind)
    clauses = [Master.site_id == site, Master.kind == kind]
    if q:
        clauses.append(or_(Master.name.ilike(f"%{q}%"), Master.code.ilike(f"%{q}%")))
    if active is not None:
        clauses.append(Master.active == active)
    result = await listing(db, Master, clauses, page, page_size, Master.code)
    ids = {row[key] for row in result["items"] for key in ["parent_id", "source_id", "target_id"] if row[key]}
    refs = {
        item.id: item
        for item in (await db.scalars(select(Master).where(Master.site_id == site, Master.id.in_(ids)))).all()
    }
    for row in result["items"]:
        for key, display in [
            ("parent_id", "parent_name"),
            ("source_id", "source_code"),
            ("target_id", "target_code"),
        ]:
            ref = refs.get(row[key])
            row[display] = (ref.name if key == "parent_id" else ref.code) if ref else None
    return result


@router.post("/{kind}", status_code=201)
async def create_master(
    kind: str, data: MasterCreate, request: Request, site=Depends(scoped("master.write")), db=Depends(get_db)
):
    await validate(db, kind, data, site)
    obj = Master(site_id=site, kind=kind, **data.model_dump())
    db.add(obj)
    await db.flush()
    audit(db, request, "MASTER_CREATE", obj.id)
    await db.commit()
    return public(obj)


@router.patch("/{kind}/{id}")
async def update_master(
    kind: str,
    id: str,
    data: MasterUpdate,
    request: Request,
    site=Depends(scoped("master.write")),
    db=Depends(get_db),
):
    obj = await owned(db, Master, id, site)
    if obj.kind != kind:
        fail("데이터를 찾을 수 없습니다.", 404, "NOT_FOUND")
    version_check(obj, data.version)
    await validate(db, kind, data, site, obj)
    for key, value in data.model_dump(exclude={"version"}).items():
        setattr(obj, key, value)
    obj.version += 1
    audit(db, request, "MASTER_UPDATE", id)
    await db.commit()
    return public(obj)


@router.delete("/{kind}/{id}")
async def delete_master(
    kind: str,
    id: str,
    request: Request,
    version: int = Query(ge=1),
    site=Depends(scoped("master.write")),
    db=Depends(get_db),
):
    obj = await owned(db, Master, id, site)
    if obj.kind != kind:
        fail("데이터를 찾을 수 없습니다.", 404, "NOT_FOUND")
    version_check(obj, version)
    if await referenced(db, obj):
        fail("참조 중인 기준정보입니다. 사용 중지로 변경하세요.", 409, "IN_USE")
    await db.delete(obj)
    audit(db, request, "MASTER_DELETE", id)
    await db.commit()
    return {"message": "삭제했습니다."}
