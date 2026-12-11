import asyncio
from alembic import context
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import pool
from app.infrastructure.config import settings
from app.infrastructure.database import Base
from app.infrastructure import models  # noqa: F401
from app.domains.master import models as master_models  # noqa: F401
from app.domains.product import models as product_models  # noqa: F401

from app.domains.operations import models as operations_models  # noqa: F401

from app.domains.business import models as business_models  # noqa: F401

target_metadata = Base.metadata


def configure(connection):
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


async def run():
    engine = create_async_engine(settings.database_url, poolclass=pool.NullPool)
    async with engine.connect() as connection:
        await connection.run_sync(configure)
    await engine.dispose()


if context.is_offline_mode():
    context.configure(url=settings.database_url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    asyncio.run(run())
