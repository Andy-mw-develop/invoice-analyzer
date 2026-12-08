import json
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from urllib.parse import quote

import filetype
import redis.asyncio as aioredis
from fastapi import APIRouter, Depends, HTTPException, Request, Response, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import authenticate, get_current_user, require_admin
from app.config import settings
from app.db import SessionLocal, get_session
from app.events import channel_for, publish_deleted, publish_document
from app.extraction.fields import ReviewedFields
from app.models import Document, DocumentStatus, User
from app.schemas import DocumentOut
from app.storage import delete_object, get_object, put_object
from app.tasks import process_document

router = APIRouter(prefix="/api/documents", tags=["documents"])

ALLOWED_TYPES = {"application/pdf", "image/jpeg", "image/png"}
KEEPALIVE_SECONDS = 15


def _visible_to(session: Session, user: User) -> list[Document]:
    """El administrador ve todos los documentos; un empleado, solo los suyos."""
    stmt = select(Document).order_by(Document.created_at.desc())
    if not user.is_admin:
        stmt = stmt.where(Document.user_id == user.id)
    return list(session.scalars(stmt))


def _get_visible(session: Session, doc_id: uuid.UUID, user: User) -> Document:
    doc = session.get(Document, doc_id)
    # 404 también si no tiene permiso: no revelamos que existe
    if doc is None or not (user.is_admin or doc.user_id == user.id):
        raise HTTPException(404, "Documento no encontrado")
    return doc


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_model=DocumentOut)
def upload_document(
    file: UploadFile, user: User = Depends(get_current_user), session: Session = Depends(get_session)
) -> Document:
    # Endpoint síncrono: FastAPI lo ejecuta en un threadpool, así no bloquea el event loop
    max_bytes = settings.max_upload_mb * 1024 * 1024
    data = file.file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(413, f"El archivo supera {settings.max_upload_mb} MB")

    # Validar el tipo REAL por sus bytes, no por la extensión ni el header del cliente
    kind = filetype.guess(data)
    if kind is None or kind.mime not in ALLOWED_TYPES:
        raise HTTPException(415, "Solo se aceptan PDF, JPG o PNG")

    doc_id = uuid.uuid4()
    key = f"{user.id}/{doc_id}.{kind.extension}"
    put_object(key, data, kind.mime)

    doc = Document(
        id=doc_id,
        user_id=user.id,
        filename=file.filename or key,
        content_type=kind.mime,
        size_bytes=len(data),
        storage_key=key,
        status=DocumentStatus.pending,
    )
    session.add(doc)
    session.commit()
    session.refresh(doc)

    publish_document(doc)
    process_document.delay(str(doc_id))
    return doc


@router.get("", response_model=list[DocumentOut])
def list_documents(user: User = Depends(get_current_user), session: Session = Depends(get_session)) -> list[Document]:
    return _visible_to(session, user)


@router.get("/events")
async def document_events(request: Request) -> StreamingResponse:
    """Stream SSE: un `snapshot` con la lista al conectar y luego `document` / `deleted` por cada cambio."""

    # Sesiones cortas: no queremos una conexión a la BD abierta mientras dure el stream
    def current_user() -> User:
        with SessionLocal() as session:
            return authenticate(request, session)

    def still_active() -> bool:
        with SessionLocal() as session:
            fresh = session.get(User, user.id)
            return fresh is not None and fresh.is_active and fresh.role == user.role

    def load_snapshot() -> str:
        with SessionLocal() as session:
            docs = [DocumentOut.model_validate(d) for d in _visible_to(session, user)]
            return "[" + ",".join(d.model_dump_json() for d in docs) + "]"

    async def stream() -> AsyncIterator[str]:
        client = aioredis.from_url(settings.redis_url)
        pubsub = client.pubsub()
        try:
            # Suscribirse ANTES de leer la lista, para no perder cambios entre ambos pasos
            await pubsub.subscribe(channel_for(user))
            yield f"event: snapshot\ndata: {await run_in_threadpool(load_snapshot)}\n\n"
            while not await request.is_disconnected():
                msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=KEEPALIVE_SECONDS)
                if msg:
                    payload = json.loads(msg["data"])
                    yield f"event: {payload['event']}\ndata: {payload['data']}\n\n"
                elif await run_in_threadpool(still_active):
                    yield ": ping\n\n"  # mantiene viva la conexión a través de proxies
                else:
                    break  # le desactivaron o le cambiaron el rol: se corta el stream
        finally:
            await pubsub.aclose()
            await client.aclose()

    user = await run_in_threadpool(current_user)  # 401 aquí si no hay sesión válida
    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/{doc_id}", response_model=DocumentOut)
def get_document(
    doc_id: uuid.UUID, user: User = Depends(get_current_user), session: Session = Depends(get_session)
) -> Document:
    return _get_visible(session, doc_id, user)


@router.get("/{doc_id}/file")
def get_document_file(
    doc_id: uuid.UUID, user: User = Depends(get_current_user), session: Session = Depends(get_session)
) -> Response:
    """Devuelve el archivo original para previsualizarlo (el tipo ya se validó al subirlo)."""
    doc = _get_visible(session, doc_id, user)
    return Response(
        get_object(doc.storage_key),
        media_type=doc.content_type,
        headers={
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(doc.filename)}",
            "Cache-Control": "private, max-age=3600",  # el archivo nunca cambia
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.put("/{doc_id}/review", response_model=DocumentOut)
def review_document(
    doc_id: uuid.UUID,
    fields: ReviewedFields,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
) -> Document:
    """Guarda los campos corregidos y confirmados por una persona."""
    doc = _get_visible(session, doc_id, user)
    if doc.status != DocumentStatus.completed:
        raise HTTPException(409, "El documento aún no se ha procesado")
    doc.data = fields.model_dump(mode="json")
    doc.reviewed_at = datetime.now(UTC)
    doc.reviewed_by_id = user.id
    session.commit()
    session.refresh(doc)
    publish_document(doc)
    return doc


@router.post("/{doc_id}/reprocess", status_code=status.HTTP_202_ACCEPTED, response_model=DocumentOut)
def reprocess_document(
    doc_id: uuid.UUID, user: User = Depends(get_current_user), session: Session = Depends(get_session)
) -> Document:
    """Vuelve a extraer los datos (p. ej. tras activar el modelo de visión). Descarta la revisión."""
    doc = _get_visible(session, doc_id, user)
    if doc.status in (DocumentStatus.pending, DocumentStatus.processing):
        raise HTTPException(409, "El documento ya se está procesando")
    doc.status = DocumentStatus.pending
    session.commit()
    session.refresh(doc)
    publish_document(doc)
    process_document.delay(str(doc.id))
    return doc


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    doc_id: uuid.UUID, admin: User = Depends(require_admin), session: Session = Depends(get_session)
) -> None:
    doc = _get_visible(session, doc_id, admin)
    session.delete(doc)
    session.commit()
    delete_object(doc.storage_key)
    publish_deleted(doc)
