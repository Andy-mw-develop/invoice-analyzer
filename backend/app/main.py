from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.auth import router as auth_router
from app.api.documents import router as documents_router
from app.api.users import router as users_router
from app.storage import ensure_bucket


@asynccontextmanager
async def lifespan(_: FastAPI):
    # El esquema de la BD lo gestiona Alembic (`alembic upgrade head` al arrancar el contenedor)
    ensure_bucket()
    yield


app = FastAPI(title="Analizador de facturas", lifespan=lifespan)
app.include_router(auth_router)
app.include_router(documents_router)
app.include_router(users_router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
