"""Campos de una factura y normalización común a todos los motores."""

import re
from datetime import date

from pydantic import BaseModel, field_validator

CURRENCIES = {"EUR", "USD", "COP", "MXN", "ARS", "CLP", "PEN", "GBP"}
TAX_LABEL = re.compile(
    r"^(?:N\.?I\.?F|C\.?I\.?F|N\.?I\.?T|RUT|RFC|CUIT|VAT(?:\s*(?:ID|No\.?|Number|Reg\.?))?|Tax\s*ID)\s*[:.#]?\s*", re.I
)


class InvoiceFields(BaseModel):
    vendor_name: str | None = None
    vendor_tax_id: str | None = None
    invoice_number: str | None = None
    invoice_date: date | None = None
    subtotal: float | None = None
    tax_amount: float | None = None
    total: float | None = None
    currency: str | None = None

    @field_validator("vendor_name", "vendor_tax_id", "invoice_number", mode="before")
    @classmethod
    def _clean_text(cls, v):
        if v is None:
            return None
        # Sin quitar el punto final: forma parte de "S.L.", "S.A.", "Inc."…
        v = re.sub(r"\s+", " ", str(v)).strip(" :-").lstrip(".")
        return v or None

    @field_validator("vendor_tax_id", mode="after")
    @classmethod
    def _strip_tax_label(cls, v):
        # "NIT 900.123.456-7" / "VAT No. GB123…" → solo el identificador
        if v is None:
            return None
        return TAX_LABEL.sub("", v).strip() or None

    @field_validator("subtotal", "tax_amount", "total", mode="before")
    @classmethod
    def _parse_amount(cls, v):
        if v is None or isinstance(v, (int, float)):
            return v
        return parse_amount(str(v))

    @field_validator("invoice_date", mode="before")
    @classmethod
    def _parse_date(cls, v):
        if v is None or isinstance(v, date):
            return v
        return parse_date(str(v))

    @field_validator("currency", mode="before")
    @classmethod
    def _currency(cls, v):
        if not v:
            return None
        v = {"€": "EUR", "US$": "USD", "$": None}.get(str(v).strip(), str(v).strip().upper())
        return v if v in CURRENCIES else None


class ReviewedFields(InvoiceFields):
    """Los mismos campos, pero confirmados por una persona: un valor que no se entiende es un
    error que hay que mostrarle, no algo que se descarte en silencio (como con los motores)."""

    @field_validator("subtotal", "tax_amount", "total", mode="before")
    @classmethod
    def _parse_amount(cls, v):
        if v is None or isinstance(v, (int, float)):
            return v
        if not str(v).strip():
            return None
        if (parsed := parse_amount(str(v))) is None:
            raise ValueError("importe no válido")
        return parsed

    @field_validator("invoice_date", mode="before")
    @classmethod
    def _parse_date(cls, v):
        if v is None or isinstance(v, date) or str(v).strip() == "":
            return v or None
        if (parsed := parse_date(str(v))) is None:
            raise ValueError("fecha no válida")
        return parsed


FIELD_NAMES = list(InvoiceFields.model_fields)


# --- Importes --------------------------------------------------------------------

_AMOUNT_CHARS = re.compile(r"[^\d.,-]")


def parse_amount(raw: str) -> float | None:
    """Entiende 1.234,56 · 1,234.56 · 1.234.567 · 1234.5 · $ 99,90 · -12,00.

    Regla: si hay punto y coma, el último que aparece es el separador decimal.
    Si solo hay uno, es decimal cuando le siguen 1 o 2 cifras; si le siguen 3, es de miles.
    """
    s = _AMOUNT_CHARS.sub("", raw).strip(".,")
    if not s or not re.search(r"\d", s):
        return None
    negative = s.startswith("-")
    s = s.lstrip("-")

    if "," in s and "." in s:
        decimal = "," if s.rfind(",") > s.rfind(".") else "."
        s = s.replace("." if decimal == "," else ",", "").replace(decimal, ".")
    elif "," in s or "." in s:
        sep = "," if "," in s else "."
        head, _, tail = s.rpartition(sep)
        if s.count(sep) == 1 and len(tail) in (1, 2):
            s = f"{head}.{tail}"
        else:
            s = s.replace(sep, "")
    try:
        value = float(s)
    except ValueError:
        return None
    return round(-value if negative else value, 2)


# --- Fechas ----------------------------------------------------------------------

MONTHS = {
    "ene": 1, "jan": 1, "feb": 2, "mar": 3, "abr": 4, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "ago": 8, "aug": 8, "sep": 9, "set": 9, "oct": 10, "nov": 11, "dic": 12, "dec": 12,
}  # fmt: skip

DATE_PATTERNS = [
    re.compile(r"\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b"),  # 2026-12-03
    re.compile(r"\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b"),  # 03/12/2026, 03-12-26
    re.compile(r"\b(\d{1,2})\s*(?:de\s+)?([a-záéíóú]{3,})\.?\s*(?:de\s+|del\s+)?(\d{4})\b", re.I),  # 3 de diciembre de 2026
]


def parse_date(raw: str) -> date | None:
    for i, pattern in enumerate(DATE_PATTERNS):
        m = pattern.search(raw)
        if not m:
            continue
        a, b, c = m.groups()
        try:
            if i == 0:
                return date(int(a), int(b), int(c))
            if i == 1:
                year = int(c) + (2000 if len(c) == 2 else 0)
                return date(year, int(b), int(a))  # formato día/mes (España y Latinoamérica)
            month = MONTHS.get(b[:3].lower().replace("é", "e"))
            if month:
                return date(int(c), month, int(a))
        except ValueError:
            continue
    return None


def totals_match(f: InvoiceFields) -> bool | None:
    """¿Cuadra base + impuestos = total? None si faltan datos para comprobarlo."""
    if f.subtotal is None or f.tax_amount is None or f.total is None:
        return None
    return abs(f.subtotal + f.tax_amount - f.total) <= max(0.02, abs(f.total) * 0.005)
