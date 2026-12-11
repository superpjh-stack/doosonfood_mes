# ruff: noqa: E402
# DATABASE_URL은 앱 모듈 import 전에 전용 테스트 DB로 전환해야 한다.
import os
import subprocess
import uuid

import pytest_asyncio
from dotenv import dotenv_values

values = dotenv_values(".env")
url = values["TEST_DATABASE_URL"]
if not url.endswith("/dooson_test"):
    raise RuntimeError("전용 dooson_test DB만 사용할 수 있습니다.")
os.environ["DATABASE_URL"] = url
subprocess.run([".venv/bin/alembic", "upgrade", "head"], check=True, env=os.environ)

from httpx import ASGITransport, AsyncClient

from app.infrastructure.database import SessionLocal, engine
from app.infrastructure.models import Membership, Role, Site, User
from app.infrastructure.security import PERMISSIONS, password_hasher
from app.main import app, login_attempts


@pytest_asyncio.fixture
async def ctx():
    login_attempts.clear()
    token = uuid.uuid4().hex[:10]
    password = "test-password-" + token
    async with SessionLocal() as db:
        site = Site(code="T" + token, name="테스트 사업장")
        other = Site(code="O" + token, name="격리 사업장")
        db.add_all([site, other])
        await db.flush()
        admin_role = Role(site_id=site.id, name="관리자", permissions=PERMISSIONS, protected=True)
        viewer_role = Role(site_id=site.id, name="조회", permissions=["master.read", "product.read"])
        db.add_all([admin_role, viewer_role])
        await db.flush()
        admin = User(username="a" + token, name="관리자", password_hash=password_hasher.hash(password))
        viewer = User(username="v" + token, name="조회 사용자", password_hash=password_hasher.hash(password))
        db.add_all([admin, viewer])
        await db.flush()
        db.add_all(
            [
                Membership(site_id=site.id, user_id=admin.id, role_id=admin_role.id),
                Membership(site_id=site.id, user_id=viewer.id, role_id=viewer_role.id),
            ]
        )
        await db.commit()
    transport = ASGITransport(app=app)
    async with AsyncClient(
        transport=transport, base_url="http://localhost:3000", headers={"origin": "http://localhost:3000"}
    ) as client:
        response = await client.post(
            "/api/v1/auth/login", json={"username": admin.username, "password": password}
        )
        assert response.status_code == 200, response.text
        client.headers.update({"x-csrf-token": response.json()["csrf_token"], "x-site-id": site.id})
        yield {
            "client": client,
            "site": site,
            "other": other,
            "admin": admin,
            "viewer": viewer,
            "password": password,
            "viewer_role": viewer_role,
            "admin_role": admin_role,
            "transport": transport,
        }
    await engine.dispose()
