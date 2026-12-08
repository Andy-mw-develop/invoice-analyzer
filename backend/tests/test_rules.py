"""Tests unitarios del extractor por reglas (no necesitan Docker)."""

from datetime import date

import pytest

from app.extraction.fields import parse_amount, parse_date, totals_match
from app.extraction.rules import extract


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("1.234,56", 1234.56),
        ("1,234.56", 1234.56),
        ("1.234.567", 1234567),
        ("$ 1.234.567,00", 1234567),
        ("99,9", 99.9),
        ("121,00 €", 121.0),
        ("EUR 45.50", 45.5),
        ("-12,00", -12.0),
        ("abc", None),
    ],
)
def test_parse_amount(raw, expected):
    assert parse_amount(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("03/12/2026", date(2026, 12, 3)),
        ("3-12-26", date(2026, 12, 3)),
        ("2026-12-03", date(2026, 12, 3)),
        ("3 de diciembre de 2026", date(2026, 12, 3)),
        ("15 Ene 2026", date(2026, 1, 15)),
        ("31/02/2026", None),
    ],
)
def test_parse_date(raw, expected):
    assert parse_date(raw) == expected


SPANISH_INVOICE = """
Papelería Montes S.L.
C/ Mayor 12, 28013 Madrid
CIF: B12345678

FACTURA Nº F-2026/0153
Fecha de emisión: 03/12/2026
Fecha de vencimiento: 02/01/2027

Cliente: Talleres Unidos S.A.

Descripción          Cant.   Precio    Importe
Folios A4 (caja)       2     25,00      50,00
Tóner negro            1     50,00      50,00

Base imponible:                         100,00 €
IVA 21%:                                 21,00 €
TOTAL:                                  121,00 €
"""

COLOMBIAN_INVOICE = """
DISTRIBUIDORA ANDINA SAS
NIT 900.123.456-7
Factura electrónica de venta No. FE-8812
Fecha: 15 de enero de 2026

Subtotal          $ 1.250.000
IVA 19%           $   237.500
Total a pagar     $ 1.487.500
"""


def test_extract_spanish_invoice():
    f = extract(SPANISH_INVOICE)
    assert f.vendor_name == "Papelería Montes S.L."
    assert f.vendor_tax_id == "B12345678"
    assert f.invoice_number == "F-2026/0153"
    assert f.invoice_date == date(2026, 12, 3)  # no la de vencimiento
    assert (f.subtotal, f.tax_amount, f.total) == (100.0, 21.0, 121.0)
    assert f.currency == "EUR"
    assert totals_match(f) is True


def test_extract_colombian_invoice():
    f = extract(COLOMBIAN_INVOICE)
    assert f.vendor_name == "DISTRIBUIDORA ANDINA SAS"
    assert f.vendor_tax_id == "900.123.456-7"
    assert f.invoice_number == "FE-8812"
    assert f.invoice_date == date(2026, 1, 15)
    assert (f.subtotal, f.tax_amount, f.total) == (1250000, 237500, 1487500)
    assert f.currency == "COP"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("NIT 900.123.456-7", "900.123.456-7"), ("VAT No. GB123456789", "GB123456789"), ("CIF: B12345678", "B12345678"), ("B12345678", "B12345678")],
)
def test_tax_id_label_is_stripped(raw, expected):
    from app.extraction.fields import InvoiceFields

    assert InvoiceFields(vendor_tax_id=raw).vendor_tax_id == expected


def test_extract_empty_text():
    f = extract("")
    assert f.model_dump() == {k: None for k in f.model_dump()}
