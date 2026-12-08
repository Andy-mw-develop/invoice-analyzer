"""Notificaciones de cambios de documentos vía Redis pub/sub.

Cada cambio se publica en dos canales: el del dueño del documento y el de los
administradores (que ven todo). El endpoint SSE de la API escucha el canal que
corresponde al rol del usuario y reenvía los mensajes al navegador.
"""

import json
import uuid

import redis

from app.config import settings
from app.models import Document, User
from app.schemas import DocumentOut

ADMINS_CHANNEL = "documents:admins"

_redis = redis.Redis.from_url(settings.redis_url)


def channel_for(user: User) -> str:
    return ADMINS_CHANNEL if user.is_admin else f"documents:user:{user.id}"


def _publish(owner_id: uuid.UUID, event: str, data: str) -> None:
    message = json.dumps({"event": event, "data": data})
    _redis.publish(f"documents:user:{owner_id}", message)
    _redis.publish(ADMINS_CHANNEL, message)


def publish_document(doc: Document) -> None:
    _publish(doc.user_id, "document", DocumentOut.model_validate(doc).model_dump_json())


def publish_deleted(doc: Document) -> None:
    _publish(doc.user_id, "deleted", json.dumps({"id": str(doc.id)}))
