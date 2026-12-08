import uuid

import pymupdf
from botocore.exceptions import EndpointConnectionError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import ObjectDeletedError, StaleDataError

from app.celery_app import celery
from app.db import SessionLocal
from app.events import publish_document
from app.models import Document, DocumentStatus
from app.storage import get_object


def extract_pdf_text(data: bytes) -> str:
    with pymupdf.open(stream=data, filetype="pdf") as pdf:
        return "\n".join(page.get_text() for page in pdf)


def _save(session: Session, doc: Document) -> None:
    """Guarda y avisa al navegador del cambio de estado."""
    session.commit()
    session.refresh(doc)
    publish_document(doc)


@celery.task(
    bind=True,
    autoretry_for=(EndpointConnectionError, ConnectionError),
    retry_backoff=True,  # espera exponencial entre reintentos
    max_retries=5,
)
def process_document(self, document_id: str) -> None:
    try:
        _process(document_id)
    except (StaleDataError, ObjectDeletedError):
        pass  # un administrador borró el documento mientras se procesaba


def _process(document_id: str) -> None:
    with SessionLocal() as session:
        doc = session.get(Document, uuid.UUID(document_id))
        if doc is None:
            return
        doc.status = DocumentStatus.processing
        _save(session, doc)

        try:
            data = get_object(doc.storage_key)
            if doc.content_type == "application/pdf":
                doc.raw_text = extract_pdf_text(data)
            else:
                # Fase 3: OCR / modelo de visión para imágenes
                doc.raw_text = None
            doc.status = DocumentStatus.completed
            doc.error_message = None
        except (EndpointConnectionError, ConnectionError):
            doc.status = DocumentStatus.pending
            _save(session, doc)
            raise  # Celery reintenta con backoff
        except Exception as exc:  # error definitivo: se registra el motivo
            doc.status = DocumentStatus.error
            doc.error_message = f"{type(exc).__name__}: {exc}"
        _save(session, doc)
