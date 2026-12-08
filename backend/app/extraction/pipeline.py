"""Orquesta los motores y decide qué campos se proponen al usuario."""

import logging
import time
from dataclasses import dataclass

from app.config import settings
from app.extraction import rules, vision
from app.extraction.fields import InvoiceFields, totals_match
from app.extraction.text import extract_text

log = logging.getLogger(__name__)


@dataclass
class ExtractionResult:
    raw_text: str
    fields: InvoiceFields
    report: dict  # se guarda en Document.extracted: qué dijo cada motor y cuánto tardó


def _ms(start: float) -> int:
    return round((time.perf_counter() - start) * 1000)


def run(data: bytes, content_type: str) -> ExtractionResult:
    start = time.perf_counter()
    text = extract_text(data, content_type)
    text_ms = _ms(start)

    start = time.perf_counter()
    by_rules = rules.extract(text.text)
    engines: dict = {
        "rules": {"fields": by_rules.model_dump(mode="json"), "ms": _ms(start) + text_ms, "text_method": text.method}
    }

    final, engine = by_rules, "rules"
    if vision.is_enabled():
        start = time.perf_counter()
        try:
            by_vision = vision.extract(data, content_type)
            engines["vision"] = {"fields": by_vision.model_dump(mode="json"), "ms": _ms(start), "model": settings.vision_model}
            final, engine = _merge(by_vision, by_rules), "vision"
        except vision.VisionUnavailable as exc:
            engines["vision"] = {"error": str(exc)}
        except Exception as exc:  # el modelo falló: no tumbamos el documento, seguimos con las reglas
            log.exception("Fallo del modelo de visión")
            engines["vision"] = {"error": f"{type(exc).__name__}: {exc}"}

    report = {
        "engine": engine,
        "engines": engines,
        "checks": {"totals_match": totals_match(final)},
    }
    return ExtractionResult(raw_text=text.text, fields=final, report=report)


def _merge(primary: InvoiceFields, fallback: InvoiceFields) -> InvoiceFields:
    """Lo que el modelo de visión no encontró se completa con lo que sacaron las reglas."""
    data = primary.model_dump()
    for name, value in fallback.model_dump().items():
        if data[name] is None:
            data[name] = value
    return InvoiceFields.model_validate(data)
