from sqlalchemy import or_, select

from app.domains.master.models import KINDS, Master
from app.domains.operations.models import Lot, Shipment
from app.domains.product.models import BomItem, Product, Revision
from app.infrastructure.common import owned
from app.infrastructure.errors import fail


def check_kind(kind):
    if kind not in KINDS:
        fail("기준정보 종류를 찾을 수 없습니다.", 404, "NOT_FOUND")


async def validate(db, kind, data, site, old=None):
    check_kind(kind)
    if kind == "units" and not data.dimension:
        fail("단위의 차원을 선택하세요.")
    if kind != "units" and data.dimension:
        fail("단위에만 차원을 지정할 수 있습니다.")
    if kind == "processes" and data.parent_id:
        parent = await owned(db, Master, data.parent_id, site)
        if parent.kind != "lines" or not parent.active:
            fail("사용 중인 생산 라인을 선택하세요.")
    elif data.parent_id:
        fail("공정에만 생산 라인을 연결할 수 있습니다.")
    if kind == "conversions":
        if not data.source_id or not data.target_id or not data.factor or data.source_id == data.target_id:
            fail("서로 다른 두 단위와 양수 환산계수를 입력하세요.")
        source = await unit(db, data.source_id, site)
        target = await unit(db, data.target_id, site)
        if source.dimension != target.dimension:
            fail("같은 차원의 단위만 환산할 수 있습니다.")
        # 직접 환산은 단방향 1개만 허용하고 자동 다단계 환산은 하지 않는다.
        duplicate = await db.scalar(
            select(Master).where(
                Master.site_id == site,
                Master.kind == kind,
                Master.source_id == data.source_id,
                Master.target_id == data.target_id,
                Master.id != (old.id if old else ""),
            )
        )
        if duplicate:
            fail("이미 등록된 단위 환산입니다.", 409, "DUPLICATE")
    elif any(x is not None for x in [data.source_id, data.target_id, data.factor]):
        fail("환산 정보에만 단위와 계수를 지정할 수 있습니다.")
    if old and kind == "units" and old.dimension != data.dimension and await referenced(db, old):
        fail("사용 중인 단위의 차원을 변경할 수 없습니다.", 409, "IN_USE")
    if old and old.code != data.code:
        fail("등록한 코드는 변경할 수 없습니다.", 409, "IMMUTABLE_CODE")


async def unit(db, id, site):
    obj = await owned(db, Master, id, site)
    if obj.kind != "units" or not obj.active:
        fail("사용 중인 단위를 선택하세요.")
    return obj


async def referenced(db, obj):
    for model, clause in [
        (Master, or_(Master.parent_id == obj.id, Master.source_id == obj.id, Master.target_id == obj.id)),
        (Product, Product.unit_id == obj.id),
        (Lot, Lot.warehouse_id == obj.id),
        (Shipment, Shipment.customer_id == obj.id),
        (Revision, Revision.unit_id == obj.id),
        (BomItem, BomItem.unit_id == obj.id),
    ]:
        if await db.scalar(select(model.id).where(clause).limit(1)):
            return True
    return False
