from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, or_, select, update

from app.domains.master.models import Master
from app.domains.master.service import unit
from app.domains.product.models import Bom, BomItem, Product, Revision
from app.domains.product.schemas import (
    BomCreate,
    BomUpdate,
    ItemInput,
    ProductCreate,
    ProductStatus,
    RevisionCreate,
    RevisionUpdate,
)
from app.domains.product.service import bom_detail, save_items, validate_items
from app.infrastructure.common import audit, listing, owned, public, version_check
from app.infrastructure.database import get_db
from app.infrastructure.errors import fail
from app.infrastructure.schemas import Version
from app.infrastructure.security import scoped

router = APIRouter(tags=["품목·BOM"])


@router.get("/products")
async def products(
    q: str = "",
    active: bool | None = None,
    type: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    site=Depends(scoped("product.read")),
    db=Depends(get_db),
):
    clauses = [Product.site_id == site]
    if q:
        clauses.append(or_(Product.code.ilike(f"%{q}%"), Product.name.ilike(f"%{q}%")))
    if active is not None:
        clauses.append(Product.active == active)
    if type:
        clauses.append(Product.type == type)
    result = await listing(db, Product, clauses, page, page_size, Product.code)
    ids = {row["unit_id"] for row in result["items"]}
    units = {
        u.id: u.code
        for u in (await db.scalars(select(Master).where(Master.site_id == site, Master.id.in_(ids)))).all()
    }
    for row in result["items"]:
        row["unit_code"] = units.get(row["unit_id"])
    return result


@router.post("/products", status_code=201)
async def create_product(
    data: ProductCreate, request: Request, site=Depends(scoped("product.write")), db=Depends(get_db)
):
    await unit(db, data.unit_id, site)
    obj = Product(site_id=site, **data.model_dump())
    db.add(obj)
    await db.flush()
    db.add(Revision(site_id=site, product_id=obj.id, number=1, name=obj.name, unit_id=obj.unit_id))
    audit(db, request, "PRODUCT_CREATE", obj.id)
    await db.commit()
    return public(obj)


@router.get("/products/{id}")
async def product(id: str, site=Depends(scoped("product.read")), db=Depends(get_db)):
    obj = await owned(db, Product, id, site)
    revisions = (
        await db.scalars(select(Revision).where(Revision.product_id == id).order_by(Revision.number.desc()))
    ).all()
    boms = (await db.scalars(select(Bom).where(Bom.product_id == id).order_by(Bom.number.desc()))).all()
    return {**public(obj), "revisions": [public(r) for r in revisions], "boms": [public(b) for b in boms]}


@router.patch("/products/{id}")
async def product_status(
    id: str, data: ProductStatus, request: Request, site=Depends(scoped("product.write")), db=Depends(get_db)
):
    obj = await owned(db, Product, id, site)
    version_check(obj, data.version)
    obj.active, obj.version = data.active, obj.version + 1
    audit(db, request, "PRODUCT_STATUS", id)
    await db.commit()
    return public(obj)


@router.post("/products/{id}/revisions", status_code=201)
async def create_revision(
    id: str, data: RevisionCreate, request: Request, site=Depends(scoped("product.write")), db=Depends(get_db)
):
    await owned(db, Product, id, site)
    await unit(db, data.unit_id, site)
    number = (await db.scalar(select(func.max(Revision.number)).where(Revision.product_id == id)) or 0) + 1
    obj = Revision(site_id=site, product_id=id, number=number, **data.model_dump())
    db.add(obj)
    await db.flush()
    audit(db, request, "REVISION_CREATE", obj.id)
    await db.commit()
    return public(obj)


@router.patch("/revisions/{id}")
async def update_revision(
    id: str, data: RevisionUpdate, request: Request, site=Depends(scoped("product.write")), db=Depends(get_db)
):
    obj = await owned(db, Revision, id, site)
    version_check(obj, data.version)
    if obj.status != "DRAFT":
        fail("발행된 개정은 수정할 수 없습니다. 새 개정을 만드세요.", 409, "IMMUTABLE_REVISION")
    await unit(db, data.unit_id, site)
    for key, value in data.model_dump(exclude={"version"}).items():
        setattr(obj, key, value)
    obj.version += 1
    audit(db, request, "REVISION_UPDATE", id)
    await db.commit()
    return public(obj)


@router.post("/revisions/{id}/publish")
async def publish_revision(
    id: str, data: Version, request: Request, site=Depends(scoped("product.publish")), db=Depends(get_db)
):
    obj = await owned(db, Revision, id, site)
    version_check(obj, data.version)
    if obj.status != "DRAFT":
        fail("초안만 발행할 수 있습니다.", 409, "INVALID_STATUS")
    product = await owned(db, Product, obj.product_id, site)
    if not product.active:
        fail("사용 중인 품목만 발행할 수 있습니다.")
    await unit(db, obj.unit_id, site)
    if obj.unit_id != product.unit_id:
        # 향후 재고가 연결될 식별 품목의 기본 단위는 초기 생성 이후 고정한다.
        fail("품목의 기본 단위는 개정으로 변경할 수 없습니다. 별도 품목을 등록하세요.")
    await db.execute(
        update(Revision)
        .where(Revision.product_id == product.id, Revision.status == "PUBLISHED")
        .values(status="RETIRED", version=Revision.version + 1)
    )
    await db.execute(
        update(Bom)
        .where(Bom.product_id == product.id, Bom.status == "PUBLISHED")
        .values(status="RETIRED", version=Bom.version + 1)
    )
    await db.flush()
    obj.status, obj.version = "PUBLISHED", obj.version + 1
    product.name, product.version = obj.name, product.version + 1
    audit(db, request, "REVISION_PUBLISH", id)
    await db.commit()
    return public(obj)


@router.get("/boms")
async def boms(site=Depends(scoped("product.read")), db=Depends(get_db)):
    rows = (
        await db.scalars(select(Bom).where(Bom.site_id == site).order_by(Bom.product_id, Bom.number.desc()))
    ).all()
    return {"items": [await bom_detail(db, b) for b in rows]}


@router.post("/boms", status_code=201)
async def create_bom(
    data: BomCreate, request: Request, site=Depends(scoped("product.write")), db=Depends(get_db)
):
    revision = await owned(db, Revision, data.revision_id, site)
    if revision.status != "PUBLISHED":
        fail("발행된 품목 개정을 선택하세요.")
    await validate_items(db, site, revision.product_id, data.items)
    number = (
        await db.scalar(select(func.max(Bom.number)).where(Bom.product_id == revision.product_id)) or 0
    ) + 1
    obj = Bom(site_id=site, revision_id=revision.id, product_id=revision.product_id, number=number)
    db.add(obj)
    await db.flush()
    await save_items(db, obj, data.items)
    audit(db, request, "BOM_CREATE", obj.id)
    await db.commit()
    return await bom_detail(db, obj)


@router.get("/boms/{id}")
async def get_bom(id: str, site=Depends(scoped("product.read")), db=Depends(get_db)):
    return await bom_detail(db, await owned(db, Bom, id, site))


@router.patch("/boms/{id}")
async def update_bom(
    id: str, data: BomUpdate, request: Request, site=Depends(scoped("product.write")), db=Depends(get_db)
):
    obj = await owned(db, Bom, id, site)
    version_check(obj, data.version)
    if obj.status != "DRAFT":
        fail("발행된 BOM은 수정할 수 없습니다.", 409, "IMMUTABLE_BOM")
    await validate_items(db, site, obj.product_id, data.items, id)
    await save_items(db, obj, data.items)
    obj.version += 1
    audit(db, request, "BOM_UPDATE", id)
    await db.commit()
    return await bom_detail(db, obj)


@router.post("/boms/{id}/publish")
async def publish_bom(
    id: str, data: Version, request: Request, site=Depends(scoped("product.publish")), db=Depends(get_db)
):
    obj = await owned(db, Bom, id, site)
    version_check(obj, data.version)
    if obj.status != "DRAFT":
        fail("초안만 발행할 수 있습니다.", 409, "INVALID_STATUS")
    revision = await owned(db, Revision, obj.revision_id, site)
    product = await owned(db, Product, obj.product_id, site)
    if revision.status != "PUBLISHED" or not product.active:
        fail("유효한 품목 개정과 사용 중인 품목이 필요합니다.")
    rows = (await db.scalars(select(BomItem).where(BomItem.bom_id == id))).all()
    if not rows:
        fail("BOM 자재를 한 개 이상 등록하세요.")
    items = [ItemInput(material_id=r.material_id, unit_id=r.unit_id, quantity=r.quantity) for r in rows]
    await validate_items(db, site, obj.product_id, items, id)
    await db.execute(
        update(Bom)
        .where(Bom.product_id == obj.product_id, Bom.status == "PUBLISHED")
        .values(status="RETIRED", version=Bom.version + 1)
    )
    await db.flush()
    obj.status, obj.version = "PUBLISHED", obj.version + 1
    audit(db, request, "BOM_PUBLISH", id)
    await db.commit()
    return await bom_detail(db, obj)
