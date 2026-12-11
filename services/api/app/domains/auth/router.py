from fastapi import APIRouter, Depends, Request, Response
from pydantic import Field
from sqlalchemy import delete, select

from app.infrastructure.common import audit
from app.infrastructure.config import settings
from app.infrastructure.database import get_db
from app.infrastructure.errors import fail
from app.infrastructure.models import Membership, Session, Site, User
from app.infrastructure.schemas import Input, Text
from app.infrastructure.security import (
    DUMMY_HASH,
    current,
    new_session,
    password_hasher,
    permissions_for,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["인증"])


class Login(Input):
    username: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=1, max_length=128)


class Profile(Input):
    name: Text


class Password(Input):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


@router.post("/login")
async def login(data: Login, request: Request, response: Response, db=Depends(get_db)):
    user = await db.scalar(select(User).where(User.username == data.username))
    valid = verify_password(data.password, user.password_hash if user else DUMMY_HASH)
    if not valid or not user or not user.active:
        fail("아이디 또는 비밀번호를 확인해 주세요.", 401, "INVALID_CREDENTIALS")
    request.state.actor = user
    request.state.actor_id = user.id
    request.state.actor_name = user.name
    # 이전 쿠키 세션을 교체한다.
    from app.infrastructure.security import digest

    await db.execute(
        delete(Session).where(Session.token_hash == digest(request.cookies.get("mes_session", "")))
    )
    csrf = await new_session(db, user, response)
    audit(db, request, "LOGIN", user.id)
    await db.commit()
    return {"csrf_token": csrf, "name": user.name}


@router.get("/me")
async def me(auth=Depends(current), db=Depends(get_db)):
    user, session = auth
    sites = (
        await db.scalars(
            select(Site)
            .join(Membership)
            .where(Membership.user_id == user.id, Site.active.is_(True))
            .distinct()
            .order_by(Site.name)
        )
    ).all()
    memberships = []
    for site in sites:
        perms, roles = await permissions_for(db, user.id, site.id)
        memberships.append(
            {
                "id": site.id,
                "name": site.name,
                "code": site.code,
                "permissions": perms,
                "roles": [r.name for r in roles],
            }
        )
    return {
        "id": user.id,
        "username": user.username,
        "name": user.name,
        "csrf_token": session.csrf,
        "environment": settings.environment,
        "sites": memberships,
    }


@router.post("/logout")
async def logout(request: Request, response: Response, auth=Depends(current), db=Depends(get_db)):
    await db.delete(auth[1])
    audit(db, request, "LOGOUT", auth[0].id)
    await db.commit()
    response.delete_cookie("mes_session", path="/")
    return {"message": "로그아웃했습니다."}


@router.patch("/profile")
async def profile(data: Profile, request: Request, auth=Depends(current), db=Depends(get_db)):
    await db.execute(
        select(User).where(User.id == auth[0].id).with_for_update().execution_options(populate_existing=True)
    )
    auth[0].name = data.name
    auth[0].version += 1
    audit(db, request, "PROFILE_UPDATE", auth[0].id)
    await db.commit()
    return {"name": data.name}


@router.post("/password")
async def password(
    data: Password, request: Request, response: Response, auth=Depends(current), db=Depends(get_db)
):
    await db.execute(
        select(User).where(User.id == auth[0].id).with_for_update().execution_options(populate_existing=True)
    )
    if not verify_password(data.current_password, auth[0].password_hash):
        fail("현재 비밀번호가 올바르지 않습니다.", 422, "PASSWORD_INVALID")
    auth[0].password_hash = password_hasher.hash(data.new_password)
    auth[0].version += 1
    await db.execute(delete(Session).where(Session.user_id == auth[0].id))
    audit(db, request, "PASSWORD_CHANGE", auth[0].id)
    await db.commit()
    response.delete_cookie("mes_session", path="/")
    return {"message": "비밀번호를 변경했습니다. 다시 로그인하세요."}
