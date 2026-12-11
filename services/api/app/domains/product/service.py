from sqlalchemy import delete, select

from app.domains.master.models import Master
from app.domains.master.service import unit
from app.domains.product.models import Bom, BomItem, Product, Revision
from app.infrastructure.common import owned, public
from app.infrastructure.errors import fail


async def validate_items(db, site, product_id, items, exclude=""):
    if len({i.material_id for i in items}) != len(items):
        fail("같은 자재를 중복 등록할 수 없습니다.")
    for item in items:
        material = await owned(db, Product, item.material_id, site)
        if not material.active:
            fail("사용 중지된 자재는 새로 투입할 수 없습니다.")
        chosen = await unit(db, item.unit_id, site)
        base = await unit(db, material.unit_id, site)
        if chosen.id != base.id:
            conversion = await db.scalar(
                select(Master).where(
                    Master.site_id == site,
                    Master.kind == "conversions",
                    Master.source_id == chosen.id,
                    Master.target_id == base.id,
                    Master.active.is_(True),
                )
            )
            if chosen.dimension != base.dimension or not conversion:
                fail("자재 기본 단위 또는 등록된 직접 환산 단위를 선택하세요.")
    rows = (
        await db.execute(
            select(Bom.product_id, BomItem.material_id)
            .join(BomItem, BomItem.bom_id == Bom.id)
            .where(Bom.site_id == site, Bom.status.in_(["DRAFT", "PUBLISHED"]), Bom.id != exclude)
        )
    ).all()
    graph = {}
    for parent, child in rows:
        graph.setdefault(parent, set()).add(child)
    graph.setdefault(product_id, set()).update(i.material_id for i in items)
    visiting, done = set(), set()

    def visit(node):
        if node in visiting:
            fail("BOM에 자기 참조 또는 순환 관계가 있습니다.", 422, "BOM_CYCLE")
        if node in done:
            return
        visiting.add(node)
        for child in graph.get(node, ()):
            visit(child)
        visiting.remove(node)
        done.add(node)

    visit(product_id)


async def save_items(db, bom, items):
    await db.execute(delete(BomItem).where(BomItem.bom_id == bom.id))
    for item in items:
        db.add(BomItem(site_id=bom.site_id, bom_id=bom.id, **item.model_dump()))
    await db.flush()


async def bom_detail(db, bom):
    items = (await db.scalars(select(BomItem).where(BomItem.bom_id == bom.id).order_by(BomItem.id))).all()
    product = await db.get(Product, bom.product_id)
    revision = await db.get(Revision, bom.revision_id)
    return {
        **public(bom),
        "product_code": product.code,
        "product_name": product.name,
        "revision_number": revision.number,
        "items": [public(i) for i in items],
    }
