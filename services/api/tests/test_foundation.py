import asyncio
from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy import update

from app.domains.product.models import Product
from app.infrastructure.database import SessionLocal
from app.infrastructure.models import Session, User, now

API = "/api/v1"


async def unit(c, code="KG", dimension="MASS"):
    r = await c.post(API + "/masters/units", json={"code": code, "name": code, "dimension": dimension})
    assert r.status_code == 201, r.text
    return r.json()


async def product(c, u, code="P1"):
    r = await c.post(
        API + "/products", json={"code": code, "name": "검증 품목", "type": "RAW", "unit_id": u["id"]}
    )
    assert r.status_code == 201, r.text
    return (await c.get(API + "/products/" + r.json()["id"])).json()


async def publish(c, p):
    rev = p["revisions"][0]
    r = await c.post(API + "/revisions/" + rev["id"] + "/publish", json={"version": rev["version"]})
    assert r.status_code == 200, r.text
    return r.json()


async def test_auth_csrf_and_origin(ctx):
    c = ctx["client"]
    r = await c.post(
        API + "/masters/units",
        headers={"x-csrf-token": ""},
        json={"code": "KG", "name": "kg", "dimension": "MASS"},
    )
    assert r.status_code == 403
    r = await c.post(
        API + "/masters/units",
        headers={"origin": "https://evil.invalid"},
        json={"code": "KG", "name": "kg", "dimension": "MASS"},
    )
    assert r.status_code == 403
    await c.post(API + "/auth/logout")
    assert (await c.get(API + "/products")).status_code == 401
    assert (await c.get(API + "/auth/me")).status_code == 401


async def test_session_expired_and_inactive(ctx):
    c = ctx["client"]
    async with SessionLocal() as db:
        await db.execute(
            update(Session)
            .where(Session.user_id == ctx["admin"].id)
            .values(expires_at=now() - timedelta(seconds=1))
        )
        await db.commit()
    assert (await c.get(API + "/auth/me")).status_code == 401
    r = await c.post(
        API + "/auth/login", json={"username": ctx["admin"].username, "password": ctx["password"]}
    )
    assert r.status_code == 200
    async with SessionLocal() as db:
        await db.execute(update(User).where(User.id == ctx["admin"].id).values(active=False))
        await db.commit()
    assert (await c.get(API + "/auth/me")).status_code == 401


async def test_viewer_write_and_site_isolation(ctx):
    c = ctx["client"]
    u = await unit(c)
    p = await product(c, u)
    assert (
        await c.get(API + "/products/" + p["id"], headers={"x-site-id": ctx["other"].id})
    ).status_code == 404
    async with AsyncClient(
        transport=ctx["transport"],
        base_url="http://localhost:3000",
        headers={"origin": "http://localhost:3000"},
    ) as v:
        r = await v.post(
            API + "/auth/login", json={"username": ctx["viewer"].username, "password": ctx["password"]}
        )
        v.headers.update({"x-csrf-token": r.json()["csrf_token"], "x-site-id": ctx["site"].id})
        assert (await v.get(API + "/products")).status_code == 200
        assert (
            await v.post(
                API + "/products", json={"code": "DENIED", "name": "금지", "type": "RAW", "unit_id": u["id"]}
            )
        ).status_code == 403
        assert (await v.get(API + "/audit-events")).status_code == 403
    assert (await c.get(API + "/products")).json()["total"] == 1


async def test_concurrent_duplicate_and_version(ctx):
    c = ctx["client"]
    u = await unit(c)
    payload = {"code": "SAME", "name": "중복", "type": "RAW", "unit_id": u["id"]}
    responses = await asyncio.gather(
        c.post(API + "/products", json=payload), c.post(API + "/products", json=payload)
    )
    assert sorted(r.status_code for r in responses) == [201, 409]
    p = next(r.json() for r in responses if r.status_code == 201)
    responses = await asyncio.gather(
        *[c.patch(API + "/products/" + p["id"], json={"version": 1, "active": False}) for _ in range(2)]
    )
    assert sorted(r.status_code for r in responses) == [200, 409]


async def test_revision_immutability_and_history(ctx):
    c = ctx["client"]
    u = await unit(c)
    p = await product(c, u)
    r = await publish(c, p)
    bad = await c.patch(
        API + "/revisions/" + r["id"], json={"version": r["version"], "name": "변경금지", "unit_id": u["id"]}
    )
    assert bad.status_code == 409
    new = await c.post(
        API + "/products/" + p["id"] + "/revisions",
        json={"name": "새 개정", "unit_id": u["id"], "notes": "정정"},
    )
    assert new.status_code == 201
    assert (
        await c.post(API + "/revisions/" + new.json()["id"] + "/publish", json={"version": 1})
    ).status_code == 200
    detail = (await c.get(API + "/products/" + p["id"])).json()
    assert detail["name"] == "새 개정"
    assert {r["status"] for r in detail["revisions"]} == {"RETIRED", "PUBLISHED"}
    assert detail["revisions"][1]["name"] == "검증 품목"


async def test_bom_cycle_empty_immutable_and_concurrent_publish(ctx):
    c = ctx["client"]
    u = await unit(c)
    a = await product(c, u, "A")
    b = await product(c, u, "B")
    ar = await publish(c, a)
    br = await publish(c, b)
    item = {"material_id": b["id"], "unit_id": u["id"], "quantity": "0.125"}
    r = await c.post(API + "/boms", json={"revision_id": ar["id"], "items": [item]})
    assert r.status_code == 201, r.text
    bom = r.json()
    cycle = await c.post(
        API + "/boms",
        json={
            "revision_id": br["id"],
            "items": [{"material_id": a["id"], "unit_id": u["id"], "quantity": "1"}],
        },
    )
    assert cycle.status_code == 422
    out = await asyncio.gather(
        *[c.post(API + "/boms/" + bom["id"] + "/publish", json={"version": 1}) for _ in range(2)]
    )
    assert sorted(r.status_code for r in out) == [200, 409]
    assert (await c.patch(API + "/boms/" + bom["id"], json={"version": 2, "items": []})).status_code == 409
    assert (await c.get(API + "/boms/" + bom["id"])).json()["items"][0]["quantity"] == "0.125000"
    empty = await c.post(API + "/boms", json={"revision_id": ar["id"], "items": []})
    assert (
        await c.post(API + "/boms/" + empty.json()["id"] + "/publish", json={"version": 1})
    ).status_code == 422


async def test_unit_validation_and_referenced_delete(ctx):
    c = ctx["client"]
    u = await unit(c)
    ea = await unit(c, "EA", "COUNT")
    await product(c, u)
    r = await c.post(
        API + "/masters/conversions",
        json={
            "code": "BAD",
            "name": "잘못된 환산",
            "source_id": u["id"],
            "target_id": ea["id"],
            "factor": "1",
        },
    )
    assert r.status_code == 422
    assert (await c.delete(API + "/masters/units/" + u["id"] + "?version=1")).status_code == 409
    r = await c.patch(
        API + "/masters/units/" + u["id"],
        json={"version": 1, "code": "KG", "name": "kg", "dimension": "MASS", "active": False},
    )
    assert r.status_code == 200
    assert (
        await c.post(
            API + "/products", json={"code": "BAD", "name": "품목", "type": "RAW", "unit_id": u["id"]}
        )
    ).status_code == 422


async def test_permission_changes_and_last_admin(ctx):
    c = ctx["client"]
    r = await c.patch(
        API + "/users/" + ctx["admin"].id,
        json={"name": "관리자", "active": True, "version": 1, "role_ids": [ctx["viewer_role"].id]},
    )
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "LAST_ADMIN"
    role = await c.post(
        API + "/roles", json={"name": "편집자", "permissions": ["master.read", "master.write"]}
    )
    assert role.status_code == 201
    assert (
        await c.patch(
            API + "/roles/" + ctx["admin_role"].id, json={"version": 1, "name": "관리자", "permissions": []}
        )
    ).status_code == 409
    upd = await c.patch(
        API + "/users/" + ctx["viewer"].id,
        json={"version": 1, "name": "편집자", "active": True, "role_ids": [role.json()["id"]]},
    )
    assert upd.status_code == 200
    rows = (await c.get(API + "/users")).json()["items"]
    assert next(u for u in rows if u["id"] == ctx["viewer"].id)["permissions"] == [
        "master.read",
        "master.write",
    ]


async def test_password_change_revokes_sessions(ctx):
    c = ctx["client"]
    response = await c.post(
        API + "/auth/password",
        json={"current_password": ctx["password"], "new_password": "new-password-with-16chars"},
    )
    assert response.status_code == 200
    assert (await c.get(API + "/auth/me")).status_code == 401


async def test_audit_and_new_connection_persistence(ctx):
    c = ctx["client"]
    u = await unit(c)
    p = await product(c, u)
    await c.patch(API + "/products/" + p["id"], json={"version": 99, "active": False})
    rows = (await c.get(API + "/audit-events")).json()["items"]
    assert any(r["action"] == "PRODUCT_CREATE" and r["actor_id"] == ctx["admin"].id for r in rows)
    assert any(r["result"] == "FAILURE" for r in rows)
    async with SessionLocal() as db:
        saved = await db.get(Product, p["id"])
        assert saved.active
        assert saved.name == "검증 품목"


async def test_invalid_quantity_rollback(ctx):
    c = ctx["client"]
    u = await unit(c)
    a = await product(c, u, "A")
    b = await product(c, u, "B")
    r = await publish(c, a)
    response = await c.post(
        API + "/boms",
        json={
            "revision_id": r["id"],
            "items": [{"material_id": b["id"], "unit_id": u["id"], "quantity": "-1"}],
        },
    )
    assert response.status_code == 422
    assert (await c.get(API + "/boms")).json()["items"] == []
    assert "input" not in str(response.json()["error"]["field_errors"])


async def test_openapi(ctx):
    schema = (await ctx["client"].get("/openapi.json")).json()
    assert "/api/v1/boms/{id}/publish" in schema["paths"]
    assert "/api/v1/auth/me" in schema["paths"]


async def test_duplicate_failure_audit_persists(ctx):
    c = ctx["client"]
    await unit(c)
    r = await c.post(API + "/masters/units", json={"code": "KG", "name": "중복", "dimension": "MASS"})
    assert r.status_code == 409
    request_id = r.json()["error"]["request_id"]
    rows = (await c.get(API + "/audit-events")).json()["items"]
    assert any(x["request_id"] == request_id and x["result"] == "FAILURE" for x in rows)


async def test_cross_site_reference_rejected(ctx):
    c = ctx["client"]
    from app.domains.master.models import Master

    async with SessionLocal() as db:
        foreign = Master(
            site_id=ctx["other"].id, kind="units", code="KG", name="타 사업장 단위", dimension="MASS"
        )
        db.add(foreign)
        await db.commit()
        foreign_id = foreign.id
    r = await c.post(
        API + "/products", json={"code": "INVALID", "name": "교차 참조", "type": "RAW", "unit_id": foreign_id}
    )
    assert r.status_code == 404
    assert (await c.get(API + "/products")).json()["total"] == 0


async def test_permission_revoke_effective_on_existing_session(ctx):
    c = ctx["client"]
    async with AsyncClient(
        transport=ctx["transport"],
        base_url="http://localhost:3000",
        headers={"origin": "http://localhost:3000"},
    ) as viewer:
        r = await viewer.post(
            API + "/auth/login", json={"username": ctx["viewer"].username, "password": ctx["password"]}
        )
        viewer.headers.update({"x-site-id": ctx["site"].id, "x-csrf-token": r.json()["csrf_token"]})
        assert (await viewer.get(API + "/products")).status_code == 200
        r = await c.patch(
            API + "/roles/" + ctx["viewer_role"].id,
            json={"version": 1, "name": "기준조회만", "permissions": ["master.read"]},
        )
        assert r.status_code == 200
        assert (await viewer.get(API + "/products")).status_code == 403
        assert (await viewer.get(API + "/masters/units")).status_code == 200


async def test_role_permission_dependencies(ctx):
    r = await ctx["client"].post(
        API + "/roles", json={"name": "잘못된 권한조합", "permissions": ["product.write"]}
    )
    assert r.status_code == 422


async def test_concurrent_self_user_and_site_updates(ctx):
    c = ctx["client"]
    payload = {"version": 1, "name": "관리자 수정", "active": True, "role_ids": [ctx["admin_role"].id]}
    results = await asyncio.gather(
        *[c.patch(API + "/users/" + ctx["admin"].id, json=payload) for _ in range(2)]
    )
    assert sorted(r.status_code for r in results) == [200, 409]
    results = await asyncio.gather(
        *[
            c.patch(
                API + "/sites/" + ctx["site"].id, json={"version": 1, "name": "사업장 수정", "active": True}
            )
            for _ in range(2)
        ]
    )
    assert sorted(r.status_code for r in results) == [200, 409]
