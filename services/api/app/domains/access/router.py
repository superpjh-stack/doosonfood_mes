from fastapi import APIRouter, Depends, Request
from pydantic import Field
from sqlalchemy import delete, select

from app.infrastructure.common import audit, owned, public, version_check
from app.infrastructure.database import get_db
from app.infrastructure.errors import fail
from app.infrastructure.models import Membership, Role, Session, Site, User
from app.infrastructure.schemas import Code, Input, Text, Version
from app.infrastructure.security import PERMISSIONS, password_hasher, permissions_for, scoped

router = APIRouter(tags=["사업장·권한"])


class UserCreate(Input):
    username: str = Field(min_length=3, max_length=60, pattern=r"^[a-zA-Z0-9_.-]+$")
    name: Text
    password: str = Field(min_length=12, max_length=128)
    role_ids: list[str] = Field(min_length=1, max_length=20)


class UserUpdate(Version):
    name: Text
    active: bool
    role_ids: list[str] = Field(min_length=1, max_length=20)


class RoleCreate(Input):
    name: Text
    permissions: list[str]


class RoleUpdate(RoleCreate, Version):
    pass


class SiteCreate(Input):
    code: Code
    name: Text


class SiteUpdate(Version):
    name: Text
    active: bool


async def checked_roles(db, role_ids, site):
    roles = (await db.scalars(select(Role).where(Role.id.in_(role_ids), Role.site_id == site))).all()
    if len(roles) != len(set(role_ids)):
        fail("사업장에 속한 권한그룹을 선택하세요.")
    return roles


def check_permissions(perms):
    if set(perms) - set(PERMISSIONS):
        fail("정의되지 않은 권한입니다.")
    dependencies = {
        "master.write": "master.read",
        "product.read": "master.read",
        "product.write": "product.read",
        "product.publish": "product.read",
        "access.write": "access.read",
        "inventory.read": "product.read",
        "inventory.write": "inventory.read",
        "production.read": "inventory.read",
        "production.write": "production.read",
        "quality.read": "inventory.read",
        "quality.write": "quality.read",
        "shipping.read": "inventory.read",
        "shipping.write": "shipping.read",
        "lot.read": "inventory.read",
        "purchase.read": "inventory.read",
        "purchase.write": "purchase.read",
        "sales.read": "inventory.read",
        "sales.write": "sales.read",
        "document.read": "master.read",
        "document.write": "document.read",
        "equipment.read": "master.read",
        "equipment.write": "equipment.read",
        "analytics.read": "inventory.read",
        "analytics.write": "analytics.read",
        "ai.read": "analytics.read",
        "ai.write": "ai.read",
        "settings.read": "master.read",
        "settings.write": "settings.read",
    }
    extra_dependencies = {
        "analytics.read": {"production.read", "quality.read", "shipping.read", "equipment.read"},
        "ai.write": {"analytics.write"},
        "purchase.write": {"inventory.write"},
        "sales.write": {"shipping.write"},
    }
    for permission, requirements in extra_dependencies.items():
        if permission in perms and requirements - set(perms):
            fail("업무 실행에 필요한 조회·처리 권한이 부족합니다.")
    for permission, dependency in dependencies.items():
        if permission in perms and dependency not in perms:
            fail(f"{permission}에는 {dependency} 권한이 함께 필요합니다.")


@router.get("/permissions")
async def permissions(site=Depends(scoped("access.read"))):
    return {"items": PERMISSIONS}


@router.get("/roles")
async def roles(site=Depends(scoped("access.read")), db=Depends(get_db)):
    return {
        "items": [
            public(r)
            for r in (await db.scalars(select(Role).where(Role.site_id == site).order_by(Role.name))).all()
        ]
    }


@router.post("/roles", status_code=201)
async def create_role(
    data: RoleCreate, request: Request, site=Depends(scoped("access.write")), db=Depends(get_db)
):
    check_permissions(data.permissions)
    obj = Role(site_id=site, name=data.name, permissions=sorted(set(data.permissions)))
    db.add(obj)
    await db.flush()
    audit(db, request, "ROLE_CREATE", obj.id)
    await db.commit()
    return public(obj)


@router.patch("/roles/{id}")
async def update_role(
    id: str, data: RoleUpdate, request: Request, site=Depends(scoped("access.write")), db=Depends(get_db)
):
    obj = await owned(db, Role, id, site)
    version_check(obj, data.version)
    if obj.protected:
        fail("기본 관리자 그룹은 변경할 수 없습니다.", 409, "PROTECTED_ROLE")
    check_permissions(data.permissions)
    obj.name, obj.permissions, obj.version = data.name, sorted(set(data.permissions)), obj.version + 1
    audit(db, request, "ROLE_UPDATE", id)
    await db.commit()
    return public(obj)


@router.get("/users")
async def users(site=Depends(scoped("access.read")), db=Depends(get_db)):
    users = (
        await db.scalars(
            select(User).join(Membership).where(Membership.site_id == site).distinct().order_by(User.username)
        )
    ).all()
    result = []
    for user in users:
        perms, roles = await permissions_for(db, user.id, site)
        result.append(
            {
                **public(user),
                "role_ids": [r.id for r in roles],
                "roles": [r.name for r in roles],
                "permissions": perms,
            }
        )
    return {"items": result}


@router.post("/users", status_code=201)
async def create_user(
    data: UserCreate, request: Request, site=Depends(scoped("access.write")), db=Depends(get_db)
):
    roles = await checked_roles(db, data.role_ids, site)
    obj = User(username=data.username, name=data.name, password_hash=password_hasher.hash(data.password))
    db.add(obj)
    await db.flush()
    for role in roles:
        db.add(Membership(user_id=obj.id, site_id=site, role_id=role.id))
    audit(db, request, "USER_CREATE", obj.id)
    await db.commit()
    return public(obj)


@router.patch("/users/{id}")
async def update_user(
    id: str, data: UserUpdate, request: Request, site=Depends(scoped("access.write")), db=Depends(get_db)
):
    # 사용자 활성 상태는 전체 사업장에 영향을 주므로 모든 access 변경에 전역 lock을 사용한다.
    from sqlalchemy import text

    await db.execute(text("SELECT pg_advisory_xact_lock(2026121101)"))
    obj = await db.scalar(
        select(User)
        .join(Membership)
        .where(User.id == id, Membership.site_id == site)
        .with_for_update(of=User)
        .execution_options(populate_existing=True)
    )
    if not obj:
        fail("사용자를 찾을 수 없습니다.", 404, "NOT_FOUND")
    version_check(obj, data.version)
    # 다른 사업장에도 속한 계정의 전역 상태 변경은 해당 모든 사업장 관리권한을 요구한다.
    user_sites = (
        await db.scalars(select(Membership.site_id).where(Membership.user_id == id).distinct())
    ).all()
    if obj.name != data.name or obj.active != data.active:
        for member_site in user_sites:
            actor_perms, _ = await permissions_for(db, request.state.actor.id, member_site)
            if "access.write" not in actor_perms:
                fail(
                    "여러 사업장에 속한 사용자의 전역 정보는 모든 사업장 관리권한이 필요합니다.",
                    403,
                    "FORBIDDEN",
                )
    roles = await checked_roles(db, data.role_ids, site)
    if obj.id == request.state.actor.id and not data.active:
        fail("본인 계정을 비활성화할 수 없습니다.", 409, "SELF_DISABLE")
    # 모든 사업장의 마지막 기본 관리자를 보존한다.
    admin_memberships = (
        (
            await db.execute(
                select(Membership.site_id)
                .join(Role, Role.id == Membership.role_id)
                .where(Membership.user_id == id, Role.protected.is_(True))
            )
        )
        .scalars()
        .all()
    )
    for admin_site in admin_memberships:
        losing = not data.active or (admin_site == site and not any(r.protected for r in roles))
        if losing:
            other = await db.scalar(
                select(User.id)
                .join(Membership)
                .join(Role, Role.id == Membership.role_id)
                .where(
                    Membership.site_id == admin_site,
                    Role.protected.is_(True),
                    User.active.is_(True),
                    User.id != id,
                )
                .limit(1)
            )
            if not other:
                fail("사업장의 마지막 관리자는 제거할 수 없습니다.", 409, "LAST_ADMIN")
    obj.name, obj.active, obj.version = data.name, data.active, obj.version + 1
    await db.execute(delete(Membership).where(Membership.user_id == id, Membership.site_id == site))
    for role in roles:
        db.add(Membership(user_id=id, site_id=site, role_id=role.id))
    if not data.active:
        await db.execute(delete(Session).where(Session.user_id == id))
    audit(db, request, "USER_UPDATE", id)
    await db.commit()
    return public(obj)


@router.get("/sites")
async def sites(request: Request, site=Depends(scoped("master.read")), db=Depends(get_db)):
    items = (
        await db.scalars(
            select(Site)
            .join(Membership)
            .where(Membership.user_id == request.state.actor.id)
            .distinct()
            .order_by(Site.code)
        )
    ).all()
    return {"items": [public(x) for x in items]}


@router.post("/sites", status_code=201)
async def create_site(
    data: SiteCreate, request: Request, site=Depends(scoped("access.write")), db=Depends(get_db)
):
    _, roles = await permissions_for(db, request.state.actor.id, site)
    if not any(r.protected for r in roles):
        fail("기본 관리자만 사업장을 생성할 수 있습니다.", 403, "FORBIDDEN")
    obj = Site(**data.model_dump())
    db.add(obj)
    await db.flush()
    role = Role(site_id=obj.id, name="관리자", permissions=PERMISSIONS, protected=True)
    db.add(role)
    await db.flush()
    db.add(Membership(user_id=request.state.actor.id, site_id=obj.id, role_id=role.id))
    audit(db, request, "SITE_CREATE", obj.id, site=obj.id)
    await db.commit()
    return public(obj)


@router.patch("/sites/{id}")
async def update_site(
    id: str, data: SiteUpdate, request: Request, site=Depends(scoped("access.write")), db=Depends(get_db)
):
    if id != site:
        fail("변경할 사업장으로 먼저 전환하세요.", 404, "NOT_FOUND")
    if not data.active:
        fail("현재 사업장의 비활성화는 지원하지 않습니다.", 409, "SITE_IN_USE")
    obj = await db.get(Site, id)
    version_check(obj, data.version)
    obj.name, obj.version = data.name, obj.version + 1
    audit(db, request, "SITE_UPDATE", id)
    await db.commit()
    return public(obj)
