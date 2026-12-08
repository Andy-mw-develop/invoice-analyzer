"""Extractor por reglas: expresiones regulares sobre el texto (nativo u OCR).

No necesita GPU ni red y tarda milisegundos. Es el motor de respaldo y la
referencia con la que se compara el modelo de visión.
"""

import re

from app.extraction.fields import InvoiceFields, parse_amount, parse_date

# Un importe: 1.234,56 · 1,234.56 · 1.234.567 · 99,9 — opcionalmente con símbolo de moneda
AMOUNT = r"(?:[$€]|US\$|EUR|USD|COP)?\s*-?\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?|-?\d+(?:[.,]\d{1,2})?"
AMOUNT_RE = re.compile(rf"(?<![\d%])({AMOUNT})(?!\s*%|\d)")

TOTAL_LABEL = re.compile(r"\b(total\s*(a\s*pagar|factura|general|due)?|importe\s*total|amount\s*due|valor\s*total)\b", re.I)
SUBTOTAL_LABEL = re.compile(r"\b(sub\s*-?\s*total|base\s*imponible|base|neto|importe\s*neto|valor\s*antes\s*de\s*iva)\b", re.I)
TAX_LABEL = re.compile(r"\b(i\.?v\.?a\.?|impuestos?|igic|vat|tax|cuota)\b", re.I)
# No es el total si la línea EMPIEZA por otro concepto ("Subtotal", "IVA 21 %…") o es "Total IVA".
# "TOTAL (IVA incl.)" sí es el total.
NOT_TOTAL = re.compile(
    r"^\W*(sub\s*-?\s*total|base|i\.?v\.?a|impuesto|tax|vat|neto|descuento|unidades|items?)\b"
    r"|\btotal\s+(i\.?v\.?a|impuestos?|tax|vat)\b(?!\s*incl)",
    re.I,
)
# Una línea de identificación fiscal no es una línea de importe de impuestos ("VAT No. GB123…")
TAX_ID_LINE = re.compile(r"\b(n\.?i\.?f|c\.?i\.?f|n\.?i\.?t|vat\s*(no|id|number|reg)|tax\s*id|rfc|cuit)\b", re.I)

TAX_ID = re.compile(
    r"\b(?:N\.?I\.?F|C\.?I\.?F|N\.?I\.?T|RUT|RFC|VAT\s*(?:ID|No\.?|Number|Reg\.?)?|CUIT)\s*[:.#]?\s*"
    r"([A-Z]{0,2}[-\s]?\d[\d.\-\s]{5,}\d[A-Z]?|[A-Z]\d{7}[A-Z0-9])",
    re.I,
)
# Marca de número: Nº / N° / No. / Núm. / # — el OCR suele leer "º" como "*" u "o"
NUM_MARK = r"(?:n\s?[º°o*]\.?|n[úu]m(?:ero)?\.?|no\.|#)"
INVOICE_ID = r"([A-Z]{0,4}[-/]?\d[\w\-/]{2,20})"
INVOICE_NO = re.compile(  # "Factura Nº F-001", "Invoice #: INV-1", "Factura de venta No. FE-8"
    rf"\b(?:factura|invoice|fact\.?)(?:\s+\w+){{0,3}}?\s*{NUM_MARK}\s*[:.]?\s*{INVOICE_ID}", re.I
)
INVOICE_NO_ALT = re.compile(rf"(?:^|\s){NUM_MARK}\s*(?:de\s+factura)?\s*[:.]?\s*{INVOICE_ID}", re.I | re.M)
INVOICE_NO_LOOSE = re.compile(rf"\b(?:factura|invoice)\s*:\s*{INVOICE_ID}", re.I)
# Títulos del documento que el OCR pega a la línea del proveedor (columnas mezcladas)
DOC_TITLE = re.compile(r"\s*\b(factura(\s+(simplificada|electr[oó]nica))?|invoice|recibo|ticket)\b\s*$", re.I)
DATE_LABEL = re.compile(r"\b(fecha(\s+de)?(\s+(emisi[oó]n|factura|expedici[oó]n))?|date|issued)\b", re.I)
VENDOR_LABEL = re.compile(r"\b(proveedor|emisor|raz[oó]n\s+social|vendedor|from|de)\s*:\s*(.+)", re.I)
SKIP_VENDOR = re.compile(r"\b(factura|invoice|fecha|date|cliente|n[º°o]|nif|cif|nit|tel|email|www|p[aá]gina|original|copia)\b", re.I)


def _amounts(line: str) -> list[float]:
    values = [parse_amount(m.group(1)) for m in AMOUNT_RE.finditer(line)]
    return [v for v in values if v is not None]


def _labeled_amount(lines: list[str], label: re.Pattern, exclude: re.Pattern | None = None, last: bool = False) -> float | None:
    """Importe en la línea de una etiqueta (o en la siguiente, si la etiqueta va sola)."""
    found = None
    for i, line in enumerate(lines):
        if not label.search(line) or (exclude and exclude.search(line)):
            continue
        after_label = line[label.search(line).end():]
        values = _amounts(after_label) or (_amounts(lines[i + 1]) if i + 1 < len(lines) and not _amounts(line) else [])
        if values:
            found = values[-1]
            if not last:
                return found
    return found


def _currency(text: str) -> str | None:
    if "€" in text or re.search(r"\bEUR\b", text):
        return "EUR"
    if "£" in text or re.search(r"\bGBP\b", text):
        return "GBP"
    if re.search(r"\b(USD|US\$)\b", text):
        return "USD"
    if re.search(r"\bCOP\b", text) or (re.search(r"\bNIT\b", text) and "$" in text):
        return "COP"
    if re.search(r"\bMXN\b|\bRFC\b", text):
        return "MXN"
    return None


def _vendor(lines: list[str]) -> str | None:
    for line in lines[:25]:
        if m := VENDOR_LABEL.search(line):
            return m.group(2)
    # Si no hay etiqueta: la primera línea "con pinta de nombre" de la cabecera
    for line in lines[:8]:
        line = DOC_TITLE.sub("", line)
        if len(line) >= 3 and re.search(r"[A-Za-zÁÉÍÓÚÑáéíóúñ]{3}", line) and not SKIP_VENDOR.search(line) and not _amounts(line):
            return line
    return None


def _date(lines: list[str], text: str):
    for i, line in enumerate(lines):
        if DATE_LABEL.search(line) and not re.search(r"vencimiento|due\s*date|entrega", line, re.I):
            if d := parse_date(line) or (parse_date(lines[i + 1]) if i + 1 < len(lines) else None):
                return d
    return parse_date(text)


def extract(text: str) -> InvoiceFields:
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.splitlines()]
    lines = [line for line in lines if line]

    invoice_no = INVOICE_NO.search(text) or INVOICE_NO_ALT.search(text) or INVOICE_NO_LOOSE.search(text)
    tax_id = TAX_ID.search(text)

    return InvoiceFields(
        vendor_name=_vendor(lines),
        vendor_tax_id=re.sub(r"\s", "", tax_id.group(1)) if tax_id else None,
        invoice_number=invoice_no.group(1) if invoice_no else None,
        invoice_date=_date(lines, text),
        subtotal=_labeled_amount(lines, SUBTOTAL_LABEL),
        tax_amount=_labeled_amount(
            lines,
            TAX_LABEL,
            exclude=re.compile(rf"\b(total|sin\s+iva|antes\s+de\s+iva|base)\b|{TAX_ID_LINE.pattern}", re.I),
        ),
        # El total "de verdad" suele ser la última línea de total (tras subtotal e impuestos)
        total=_labeled_amount(lines, TOTAL_LABEL, exclude=NOT_TOTAL, last=True),
        currency=_currency(text),
    )
