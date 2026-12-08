import uuid

from botocore.exceptions import EndpointConnectionError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import ObjectDeletedError, StaleDataError

from app.celery_app import celery
from app.db import SessionLocal
from app.events import publish_document
from app.extraction import pipeline
from app.models import Document, DocumentStatus
from app.storage import get_object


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
            result = pipeline.run(get_object(doc.storage_key), doc.content_type)
            doc.raw_text = result.raw_text
            doc.extracted = result.report
            doc.data = result.fields.model_dump(mode="json")
            doc.reviewed_at = doc.reviewed_by_id = None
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
