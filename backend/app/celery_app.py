from celery import Celery

from app.config import settings

celery = Celery("facturas", broker=settings.redis_url, backend=settings.redis_url, include=["app.tasks"])
celery.conf.update(
    task_acks_late=True,  # si el worker muere a mitad, la tarea vuelve a la cola
    worker_prefetch_multiplier=1,
    task_serializer="json",
)
