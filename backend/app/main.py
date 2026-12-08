from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.documents import router as documents_router
from app.db import Base, engine
from app.storage import ensure_bucket


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Fase 1: crear tablas directamente. Más adelante: migraciones con Alembic.
    Base.metadata.create_all(engine)
    ensure_bucket()
    yield


app = FastAPI(title="Analizador de facturas", lifespan=lifespan)
app.include_router(documents_router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
