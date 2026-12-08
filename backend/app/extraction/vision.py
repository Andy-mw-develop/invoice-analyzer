"""Extractor con un modelo de visión local servido por Ollama.

El modelo "ve" la factura como una persona (logos, tablas, sellos, fotos torcidas)
y devuelve JSON que cumple un esquema: Ollama restringe la salida a ese esquema,
así que no hay que pelearse con respuestas mal formadas.
"""

import base64
import io
import json

import httpx
from PIL import Image

from app.config import settings
from app.extraction.fields import InvoiceFields
from app.extraction.text import render_pages

MAX_SIDE = 1280  # px: suficiente para leer una factura sin disparar el número de tokens de imagen
VISION_DPI = 150

PROMPT = """Eres un sistema que extrae datos de facturas. Mira la factura de la imagen y devuelve SOLO
los datos del EMISOR (quien cobra), nunca los del cliente.

- vendor_name: razón social del emisor, tal como aparece.
- vendor_tax_id: NIF/CIF/NIT/RFC/VAT del emisor, sin la etiqueta.
- invoice_number: número de factura.
- invoice_date: fecha de emisión (no la de vencimiento), copiada tal como aparece impresa.
- subtotal: base imponible antes de impuestos.
- tax_amount: importe total de impuestos (IVA…).
- total: importe total a pagar.
- currency: código ISO 4217 (EUR, USD, COP, MXN, GBP…).

Copia los importes y la fecha EXACTAMENTE como aparecen impresos (por ejemplo "1.234,56",
"$ 1.250.000" o "11-09-26"); no los conviertas.
Si un dato no aparece, usa null. No inventes nada."""

SCHEMA = {
    "type": "object",
    "properties": {
        "vendor_name": {"type": ["string", "null"]},
        "vendor_tax_id": {"type": ["string", "null"]},
        "invoice_number": {"type": ["string", "null"]},
        "invoice_date": {"type": ["string", "null"]},
        # Como texto: los modelos confunden "1.250.000" (miles) con decimales al convertirlo a número.
        # Lo interpreta parse_amount, que conoce los formatos de cada país.
        "subtotal": {"type": ["string", "null"]},
        "tax_amount": {"type": ["string", "null"]},
        "total": {"type": ["string", "null"]},
        "currency": {"type": ["string", "null"]},
    },
    "required": list(InvoiceFields.model_fields),
}


class VisionUnavailable(Exception):
    """Ollama no está configurado o no responde: se sigue solo con las reglas."""


def _to_jpeg_b64(png: bytes) -> str:
    img = Image.open(io.BytesIO(png)).convert("RGB")
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=88)
    return base64.b64encode(buf.getvalue()).decode()


def is_enabled() -> bool:
    return bool(settings.vision_model)


def extract(data: bytes, content_type: str) -> InvoiceFields:
    if not is_enabled():
        raise VisionUnavailable("modelo de visión desactivado (VISION_MODEL vacío)")

    images = [_to_jpeg_b64(p) for p in render_pages(data, content_type, VISION_DPI)[:2]]
    body = {
        "model": settings.vision_model,
        "messages": [{"role": "user", "content": PROMPT, "images": images}],
        "format": SCHEMA,
        "stream": False,
        # Usar una variante "instruct": las "thinking" razonan cientos de tokens antes de contestar
        # (1-2 min por factura) e ignoran think=False en algunas versiones de Ollama.
        "think": False,
        # num_ctx: la imagen ocupa ~1.200 tokens. num_predict: el JSON cabe de sobra en 512; si un
        # modelo se pone a divagar, se corta en vez de bloquear el worker hasta el timeout.
        "options": {"temperature": 0, "num_ctx": 8192, "num_predict": 512},
    }
    timeout = httpx.Timeout(settings.vision_timeout_seconds, connect=3)
    try:
        res = httpx.post(f"{settings.ollama_url}/api/chat", json=body, timeout=timeout)
    except httpx.ConnectError as exc:
        raise VisionUnavailable(f"Ollama no responde en {settings.ollama_url}") from exc
    if res.status_code == 404:
        raise VisionUnavailable(f"el modelo {settings.vision_model} no está descargado en Ollama")
    res.raise_for_status()
    reply = res.json()
    content = reply.get("message", {}).get("content", "").strip()
    if not content:
        reason = "se quedó sin tokens (¿es un modelo 'thinking'?)" if reply.get("done_reason") == "length" else "respuesta vacía"
        raise ValueError(f"el modelo no devolvió datos: {reason}")
    return InvoiceFields.model_validate(json.loads(content))
