"""명시적으로 실행하는 로컬 관리자/합성 개발 데이터 준비."""

import argparse
import asyncio
import getpass
import secrets
from pathlib import Path

from sqlalchemy import select

from app.domains.master.models import Master
from app.domains.product.models import Bom, BomItem, Product, Revision
from app.infrastructure.database import SessionLocal
from app.infrastructure.models import Membership, Role, Site, User
from app.infrastructure.security import PERMISSIONS, password_hasher


async def bootstrap(
    username, name, password, demo=False, site_code="DS-DEMO", site_name="두손푸드 · 예시 사업장"
):
    async with SessionLocal() as db:
        if await db.scalar(select(User).where(User.username == username)):
            print("이미 존재하는 사용자입니다. 비밀번호와 데이터는 변경하지 않았습니다.")
            return False
        site = await db.scalar(select(Site).where(Site.code == site_code))
        if not site:
            site = Site(code=site_code, name=site_name)
            db.add(site)
            await db.flush()
        role = await db.scalar(select(Role).where(Role.site_id == site.id, Role.protected.is_(True)))
        if not role:
            role = Role(site_id=site.id, name="관리자", permissions=PERMISSIONS, protected=True)
            db.add(role)
            await db.flush()
        user = User(username=username, name=name, password_hash=password_hasher.hash(password))
        db.add(user)
        await db.flush()
        db.add(Membership(user_id=user.id, site_id=site.id, role_id=role.id))
        if demo and not await db.scalar(select(Master.id).where(Master.site_id == site.id).limit(1)):
            db.add(Role(site_id=site.id, name="조회 전용", permissions=["master.read", "product.read"]))
            db.add(
                Role(
                    site_id=site.id,
                    name="기준정보 담당",
                    permissions=["master.read", "master.write", "product.read", "product.write"],
                )
            )
            kg = Master(site_id=site.id, kind="units", code="KG", name="킬로그램", dimension="MASS")
            ea = Master(site_id=site.id, kind="units", code="EA", name="개", dimension="COUNT")
            db.add_all([kg, ea])
            await db.flush()
            line = Master(site_id=site.id, kind="lines", code="LN-01", name="이유식 생산 1라인 (예시)")
            db.add(line)
            await db.flush()
            for kind, code, label in [
                ("warehouses", "WH-01", "원자재 창고"),
                ("warehouses", "WH-02", "완제품 창고"),
                ("customers", "BP-01", "예시 공급처"),
                ("workers", "WK-01", "예시 작업자"),
                ("codes", "PRODUCT-GROUP", "제품 분류"),
            ]:
                db.add(Master(site_id=site.id, kind=kind, code=code, name=label + " (예시)"))
            for code, label in [("PR-01", "배합"), ("PR-02", "충진"), ("PR-03", "멸균")]:
                db.add(
                    Master(
                        site_id=site.id,
                        kind="processes",
                        code=code,
                        name=label + " (예시)",
                        parent_id=line.id,
                    )
                )
            products = []
            for code, label, typ, unit in [
                ("RM-001", "유기농 쌀", "RAW", kg),
                ("RM-002", "국산 당근", "RAW", kg),
                ("RM-003", "한우 원료", "RAW", kg),
                ("FG-001", "한우 채소 이유식", "FG", ea),
                ("FG-002", "단호박 쌀죽", "FG", ea),
                ("WIP-001", "채소 배합물", "WIP", kg),
            ]:
                p = Product(site_id=site.id, code=code, name=label + " (예시)", type=typ, unit_id=unit.id)
                db.add(p)
                await db.flush()
                r = Revision(
                    site_id=site.id,
                    product_id=p.id,
                    number=1,
                    name=p.name,
                    unit_id=unit.id,
                    status="PUBLISHED",
                )
                db.add(r)
                await db.flush()
                products.append((p, r))
            p, r = products[3]
            b = Bom(site_id=site.id, product_id=p.id, revision_id=r.id, number=1, status="DRAFT")
            db.add(b)
            await db.flush()
            db.add(
                BomItem(
                    site_id=site.id, bom_id=b.id, material_id=products[0][0].id, unit_id=kg.id, quantity="0.1"
                )
            )
        await db.commit()
        print("관리자와 요청된 초기 데이터를 준비했습니다.")
        return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--username", default="admin")
    parser.add_argument("--name", default="두손 관리자")
    parser.add_argument("--demo", action="store_true")
    parser.add_argument("--credential-file", help="무작위 초기 비밀번호를 로컬 0600 파일에 저장")
    args = parser.parse_args()
    if args.credential_file and Path(args.credential_file).exists():
        raise SystemExit("로그인 정보 파일이 이미 있습니다. 덮어쓰지 않습니다.")
    password = (
        secrets.token_urlsafe(20) if args.credential_file else getpass.getpass("초기 비밀번호 (12자 이상): ")
    )
    if len(password) < 12:
        raise SystemExit("비밀번호는 12자 이상이어야 합니다.")
    created = asyncio.run(bootstrap(args.username, args.name, password, args.demo))
    if created and args.credential_file:
        p = Path(args.credential_file)
        with p.open("x") as f:
            p.chmod(0o600)
            f.write(f"username={args.username}\npassword={password}\n")
        print("로그인 정보는 지정한 로컬 파일에 저장했습니다.")
