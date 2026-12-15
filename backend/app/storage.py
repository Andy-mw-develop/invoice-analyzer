import logging
import time

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from app.config import settings

log = logging.getLogger(__name__)

_s3 = boto3.client(
    "s3",
    endpoint_url=settings.s3_endpoint,
    aws_access_key_id=settings.s3_access_key,
    aws_secret_access_key=settings.s3_secret_key,
    region_name="us-east-1",
)


def _ensure_bucket_once() -> None:
    try:
        _s3.head_bucket(Bucket=settings.s3_bucket)
    except ClientError as e:
        if e.response.get("Error", {}).get("Code") not in ("404", "NoSuchBucket"):
            raise
        _s3.create_bucket(Bucket=settings.s3_bucket)


def ensure_bucket(timeout: float = 60) -> None:
    """Crea el bucket si falta. Reintenta mientras S3 arranca: su healthcheck
    pasa antes de que la pasarela S3 acepte peticiones."""
    deadline = time.monotonic() + timeout
    while True:
        try:
            _ensure_bucket_once()
            return
        except (BotoCoreError, ClientError) as e:
            if time.monotonic() >= deadline:
                raise
            log.warning("S3 aún no está listo (%s); reintentando…", e)
            time.sleep(2)


def put_object(key: str, data: bytes, content_type: str) -> None:
    _s3.put_object(Bucket=settings.s3_bucket, Key=key, Body=data, ContentType=content_type)


def get_object(key: str) -> bytes:
    return _s3.get_object(Bucket=settings.s3_bucket, Key=key)["Body"].read()


def delete_object(key: str) -> None:
    _s3.delete_object(Bucket=settings.s3_bucket, Key=key)
