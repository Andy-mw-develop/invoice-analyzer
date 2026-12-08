import uuid
from datetime import datetime

import filetype
from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_session
from app.models import Document, DocumentStatus
from app.storage import put_object
from app.tasks import process_document

router = APIRouter(prefix="/api/documents", tags=["documents"])

ALLOWED_TYPES = {"application/pdf", "image/jpeg", "image/png"}


class DocumentOut(BaseModel):
    id: uuid.UUID
    filename: str
    content_type: str
    size_bytes: int
    status: DocumentStatus
    error_message: str | None
    raw_text: str | None
    extracted: dict | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_model=DocumentOut)
def upload_document(file: UploadFile, session: Session = Depends(get_session)) -> Document:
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
    key = f"{doc_id}.{kind.extension}"
    put_object(key, data, kind.mime)

    doc = Document(
        id=doc_id,
        filename=file.filename or key,
        content_type=kind.mime,
        size_bytes=len(data),
        storage_key=key,
        status=DocumentStatus.pending,
    )
    session.add(doc)
    session.commit()
    session.refresh(doc)

    process_document.delay(str(doc_id))
    return doc


@router.get("", response_model=list[DocumentOut])
def list_documents(session: Session = Depends(get_session)) -> list[Document]:
    return list(session.scalars(select(Document).order_by(Document.created_at.desc())))


@router.get("/{doc_id}", response_model=DocumentOut)
def get_document(doc_id: uuid.UUID, session: Session = Depends(get_session)) -> Document:
    doc = session.get(Document, doc_id)
    if doc is None:
        raise HTTPException(404, "Documento no encontrado")
    return doc
