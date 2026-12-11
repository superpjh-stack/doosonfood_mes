"""Create the first production administrator without replacing existing credentials or data."""

import asyncio
import os
from pathlib import Path

from sqlalchemy import select

from app.bootstrap import bootstrap
from app.infrastructure.database import SessionLocal, engine
from app.infrastructure.models import User


async def provision():
    username = os.environ.get("INITIAL_ADMIN_USERNAME", "admin")
    async with SessionLocal() as db:
        if await db.scalar(select(User.id).where(User.username == username)):
            print("Administrator already exists; credentials and data retained.")
            return
    path = os.environ.get("INITIAL_ADMIN_PASSWORD_FILE")
    if not path:
        raise RuntimeError("INITIAL_ADMIN_PASSWORD_FILE is required for first deployment.")
    password = Path(path).read_text().strip()
    if len(password) < 8:
        raise RuntimeError("Initial administrator password must have at least 8 characters.")
    await bootstrap(
        username,
        "두손 관리자",
        password,
        demo=False,
        site_code=os.environ.get("INITIAL_SITE_CODE", "DS-001"),
        site_name=os.environ.get("INITIAL_SITE_NAME", "두손푸드"),
    )


async def main():
    try:
        await provision()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
