import hashlib
import secrets
from datetime import timedelta

from fastapi import Depends, Request
from pwdlib import PasswordHash
from sqlalchemy import select

from app.infrastructure.config import settings
from app.infrastructure.database import get_db
from app.infrastructure.errors import fail
from app.infrastructure.models import Membership, Role, Session, Site, User, now

password_hasher = PasswordHash.recommended()
DUMMY_HASH = password_hasher.hash(secrets.token_urlsafe(32))
PERMISSIONS = [
    "master.read",
    "master.write",
    "product.read",
    "product.write",
    "product.publish",
    "access.read",
    "access.write",
    "audit.read",
    "production.read",
    "production.write",
    "inventory.read",
    "inventory.write",
    "quality.read",
    "quality.write",
    "shipping.read",
    "shipping.write",
    "lot.read",
    "purchase.read",
    "purchase.write",
    "sales.read",
    "sales.write",
    "document.read",
    "document.write",
    "equipment.read",
    "equipment.write",
    "analytics.read",
    "analytics.write",
    "ai.read",
    "ai.write",
    "settings.read",
    "settings.write",
]


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def verify_password(password, stored):
    try:
        return password_hasher.verify(password, stored)
    except Exception:
        return False


async def current(request: Request, db=Depends(get_db)):
    token = request.cookies.get("mes_session", "")
    session = await db.scalar(
        select(Session).where(Session.token_hash == digest(token), Session.expires_at > now())
    )
    user = await db.get(User, session.user_id) if session else None
    if not user or not user.active:
        fail("로그인이 필요합니다.", 401, "UNAUTHORIZED")
    request.state.actor = user
    request.state.actor_id = user.id
    request.state.actor_name = user.name
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        csrf = request.headers.get("x-csrf-token", "")
        if not secrets.compare_digest(csrf, session.csrf):
            fail("보안 토큰을 확인할 수 없습니다. 새로고침 후 다시 시도하세요.", 403, "CSRF_FAILED")
    return user, session


async def permissions_for(db, user_id, site_id):
    roles = (
        await db.scalars(
            select(Role)
            .join(Membership, Membership.role_id == Role.id)
            .where(Membership.user_id == user_id, Membership.site_id == site_id)
        )
    ).all()
    return sorted({p for r in roles for p in r.permissions}), roles


def scoped(permission):
    async def dependency(request: Request, auth=Depends(current), db=Depends(get_db)):
        site_id = request.headers.get("x-site-id", "")
        site = await db.get(Site, site_id)
        perms, roles = await permissions_for(db, auth[0].id, site_id)
        if not site or not site.active or not roles:
            fail("접근 가능한 사업장이 아닙니다.", 404, "NOT_FOUND")
        request.state.site_id = site_id
        if permission not in perms:
            fail("이 작업을 수행할 권한이 없습니다.", 403, "FORBIDDEN")
        # 사업장 단위 쓰기를 직렬화한다. 초기 기준정보 단계의 충돌·동시 발행을 보장한다.
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            await db.execute(
                select(Site)
                .where(Site.id == site_id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
        return site_id

    return dependency


async def new_session(db, user, response):
    token, csrf = secrets.token_urlsafe(48), secrets.token_urlsafe(32)
    db.add(
        Session(
            user_id=user.id,
            token_hash=digest(token),
            csrf=csrf,
            expires_at=now() + timedelta(hours=settings.session_hours),
        )
    )
    response.set_cookie(
        "mes_session",
        token,
        httponly=True,
        samesite="lax",
        secure=settings.secure_cookies,
        max_age=settings.session_hours * 3600,
        path="/",
    )
    return csrf
