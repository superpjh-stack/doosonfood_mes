import logging
import time
import uuid
from collections import defaultdict, deque

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.domains.access.router import router as access
from app.domains.audit.router import router as audit
from app.domains.auth.router import router as auth
from app.domains.business.router import router as business
from app.domains.master.router import router as master
from app.domains.operations.router import router as operations
from app.domains.product.router import router as product
from app.infrastructure.config import settings
from app.infrastructure.database import SessionLocal
from app.infrastructure.errors import MesError
from app.infrastructure.models import Audit

app = FastAPI(title="두손푸드 new MES", version="0.1.0")
for router in [auth, access, master, product, audit, operations, business]:
    app.include_router(router, prefix="/api/v1")
logger = logging.getLogger("dooson")
login_attempts = defaultdict(deque)


def error_response(request, status, code, message, fields=None):
    return JSONResponse(
        status_code=status,
        content={
            "error": {
                "code": code,
                "message": message,
                "field_errors": fields or [],
                "request_id": getattr(request.state, "request_id", ""),
            }
        },
    )


@app.exception_handler(MesError)
async def mes_error(request, exc):
    return error_response(request, exc.status, exc.code, exc.message)


@app.exception_handler(RequestValidationError)
async def validation_error(request, exc):
    fields = [{"field": ".".join(map(str, e["loc"])), "message": e["msg"]} for e in exc.errors()]
    return error_response(request, 422, "VALIDATION_ERROR", "입력 내용을 확인해 주세요.", fields)


@app.exception_handler(IntegrityError)
async def integrity_error(request, exc):
    return error_response(
        request, 409, "DATA_CONFLICT", "중복 코드이거나 참조 중인 데이터입니다. 최신 상태를 확인하세요."
    )


@app.middleware("http")
async def boundary(request: Request, call_next):
    request.state.request_id = str(uuid.uuid4())
    response = None
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        if request.headers.get("origin", "") not in settings.allowed_origins.split(","):
            response = error_response(request, 403, "ORIGIN_DENIED", "허용되지 않은 요청 출처입니다.")
    if request.url.path == "/api/v1/auth/login" and request.method == "POST" and response is None:
        # 단일 API 프로세스 개발 구성. 다중 프로세스 배포 시 공유 rate-limit 저장소로 교체한다.
        stamp = time.monotonic()
        key = request.client.host if request.client else "unknown"
        attempts = login_attempts[key]
        while attempts and attempts[0] < stamp - 60:
            attempts.popleft()
        if len(attempts) >= 15:
            response = error_response(
                request, 429, "RATE_LIMITED", "로그인 요청이 많습니다. 잠시 후 다시 시도하세요."
            )
        else:
            attempts.append(stamp)
    if response is None:
        try:
            response = await call_next(request)
        except Exception:
            logger.exception("request failed: %s", request.state.request_id)
            response = error_response(request, 500, "INTERNAL_ERROR", "처리 중 오류가 발생했습니다.")
    response.headers["X-Request-ID"] = request.state.request_id
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    if response.status_code >= 400 and request.url.path.startswith("/api/v1"):
        try:
            async with SessionLocal() as db:
                db.add(
                    Audit(
                        site_id=getattr(request.state, "site_id", None),
                        actor_id=getattr(request.state, "actor_id", None),
                        actor_name=getattr(request.state, "actor_name", "미인증"),
                        action=request.method + " " + request.url.path[:70],
                        result="FAILURE",
                        request_id=request.state.request_id,
                    )
                )
                await db.commit()
        except Exception:
            logger.error("failed audit persistence: %s", request.state.request_id)
    return response


@app.get("/health")
async def health():
    async with SessionLocal() as db:
        await db.execute(text("SELECT 1"))
    return {"status": "ok", "service": "dooson-new-mes", "environment": settings.environment}
