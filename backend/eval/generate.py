"""Genera un conjunto de facturas FICTICIAS con sus valores correctos conocidos.

    uv run python -m eval.generate          (desde backend/)

Cuatro formatos (España, Colombia, Reino Unido y ticket simplificado) y, de cada
factura, dos versiones: el PDF original y una "foto escaneada" (girada, con ruido,
desenfoque y compresión JPEG). Todos los nombres y números son inventados.
La semilla es fija: el conjunto es siempre el mismo y los resultados, reproducibles.
"""

import io
import json
import random
from dataclasses import asdict, dataclass
from datetime import date, timedelta
from pathlib import Path

import pymupdf
from PIL import Image, ImageFilter

OUT = Path(__file__).parent / "dataset"
PER_TEMPLATE = 4
rng = random.Random(2026)

PREFIXES = ["Papelería", "Suministros", "Talleres", "Ferretería", "Imprenta", "Logística", "Cafetería", "Electricidad"]
NAMES = ["Montes", "del Valle", "Arboleda", "Ríos Claros", "Castellar", "Nortesur", "Herrán", "Las Lomas", "Peñaverde"]
ITEMS = ["Folios A4 (caja)", "Tóner negro", "Servicio de mantenimiento", "Cable eléctrico 2,5 mm", "Transporte urgente",
         "Café en grano 1 kg", "Tornillería surtida", "Impresión de catálogos", "Horas de consultoría"]  # fmt: skip
MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]


@dataclass
class Truth:
    vendor_name: str
    vendor_tax_id: str
    invoice_number: str
    invoice_date: str
    subtotal: float
    tax_amount: float
    total: float
    currency: str


def es_amount(v: float) -> str:  # 1234.5 -> "1.234,50"
    return f"{v:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def co_amount(v: float) -> str:  # 1250000 -> "1.250.000"
    return f"{v:,.0f}".replace(",", ".")


def lines_of_items(rate: float, scale: float) -> tuple[list[tuple[str, int, float]], float, float]:
    items = [(rng.choice(ITEMS), rng.randint(1, 5), round(rng.uniform(5, 120) * scale, 2 if scale < 100 else -2)) for _ in range(rng.randint(1, 4))]
    subtotal = round(sum(q * p for _, q, p in items), 2)
    return items, subtotal, round(subtotal * rate, 2)


class Page:
    """Ayudante mínimo para escribir texto en un PDF con PyMuPDF."""

    def __init__(self, width=595, height=842):
        self.doc = pymupdf.open()
        self.page = self.doc.new_page(width=width, height=height)

    def text(self, x, y, s, size=10, bold=False, right=False):
        font = "hebo" if bold else "helv"
        if right:
            x -= pymupdf.get_text_length(s, fontname=font, fontsize=size)
        self.page.insert_text((x, y), s, fontsize=size, fontname=font)

    def line(self, y, x0=50, x1=545):
        self.page.draw_line((x0, y), (x1, y), color=(0.7, 0.7, 0.7), width=0.6)

    def pdf(self) -> bytes:
        return self.doc.tobytes()


def spain(n: int) -> tuple[bytes, Truth]:
    vendor = f"{rng.choice(PREFIXES)} {rng.choice(NAMES)} {rng.choice(['S.L.', 'S.A.'])}"
    nif = f"{rng.choice('ABG')}{rng.randint(10_000_000, 99_999_999)}"
    number = f"F-2026/{rng.randint(1, 999):04d}"
    issued = date(2026, 1, 1) + timedelta(days=rng.randint(0, 330))
    items, subtotal, tax = lines_of_items(0.21, 1)

    p = Page()
    p.text(50, 70, vendor, 16, bold=True)
    p.text(50, 88, f"C/ {rng.choice(NAMES)} {rng.randint(1, 99)}, 280{rng.randint(10, 99)} Madrid")
    p.text(50, 102, f"CIF: {nif}")
    p.text(545, 70, "FACTURA", 20, bold=True, right=True)
    p.text(545, 92, f"Nº {number}", right=True)
    p.text(545, 106, f"Fecha de emisión: {issued:%d/%m/%Y}", right=True)
    p.text(545, 120, f"Vencimiento: {issued + timedelta(days=30):%d/%m/%Y}", right=True)
    p.text(50, 150, "Cliente: Comercial Ejemplo S.L. · CIF B87654321", 9)
    y = 190
    p.text(50, y, "Descripción", bold=True), p.text(360, y, "Cant.", bold=True), p.text(545, y, "Importe", bold=True, right=True)
    p.line(y + 6)
    for name, q, price in items:
        y += 20
        p.text(50, y, name), p.text(365, y, str(q)), p.text(545, y, f"{es_amount(q * price)} EUR", right=True)
    p.line(y + 10)
    y += 34
    for label, value, bold in [("Base imponible", subtotal, False), ("IVA 21%", tax, False), ("TOTAL", subtotal + tax, True)]:
        p.text(380, y, label, 11 if bold else 10, bold), p.text(545, y, f"{es_amount(value)} EUR", 11 if bold else 10, bold, right=True)
        y += 18
    return p.pdf(), Truth(vendor, nif, number, issued.isoformat(), subtotal, tax, round(subtotal + tax, 2), "EUR")


def colombia(n: int) -> tuple[bytes, Truth]:
    vendor = f"{rng.choice(PREFIXES).upper()} {rng.choice(NAMES).upper()} S.A.S."
    nit = f"900.{rng.randint(100, 999)}.{rng.randint(100, 999)}-{rng.randint(0, 9)}"
    number = f"FE-{rng.randint(1000, 9999)}"
    issued = date(2026, 1, 1) + timedelta(days=rng.randint(0, 330))
    items, subtotal, tax = lines_of_items(0.19, 1000)
    subtotal, tax = round(subtotal), round(subtotal * 0.19)

    p = Page()
    p.text(297, 60, vendor, 14, bold=True, right=False)
    p.text(50, 80, f"NIT {nit} · Régimen común")
    p.text(50, 94, f"Carrera {rng.randint(1, 90)} # {rng.randint(1, 99)}-{rng.randint(1, 99)}, Medellín")
    p.text(50, 130, f"FACTURA ELECTRÓNICA DE VENTA No. {number}", 12, bold=True)
    p.text(50, 148, f"Fecha: {issued.day} de {MONTHS_ES[issued.month - 1]} de {issued.year}")
    p.text(50, 162, "Adquiriente: Comercializadora Ejemplo Ltda. NIT 800.000.000-1", 9)
    y = 200
    for name, q, price in items:
        p.text(50, y, f"{q} x {name}"), p.text(545, y, f"$ {co_amount(q * price)}", right=True)
        y += 18
    p.line(y)
    y += 22
    for label, value in [("Subtotal", subtotal), ("IVA 19%", tax), ("Total a pagar", subtotal + tax)]:
        p.text(360, y, label, bold=label.startswith("Total")), p.text(545, y, f"$ {co_amount(value)}", bold=label.startswith("Total"), right=True)
        y += 18
    p.text(50, y + 30, "CUFE: " + "".join(rng.choices("abcdef0123456789", k=48)), 7)
    return p.pdf(), Truth(vendor, nit, number, issued.isoformat(), subtotal, tax, subtotal + tax, "COP")


def uk(n: int) -> tuple[bytes, Truth]:
    vendor = f"{rng.choice(['Northgate', 'Riverside', 'Oakfield', 'Brightwell'])} {rng.choice(['Supplies', 'Printing', 'Services'])} Ltd"
    vat = f"GB{rng.randint(100_000_000, 999_999_999)}"
    number = f"INV-{rng.randint(10000, 99999)}"
    issued = date(2026, 1, 1) + timedelta(days=rng.randint(0, 330))
    items, subtotal, tax = lines_of_items(0.20, 1)

    p = Page()
    p.text(50, 70, "INVOICE", 22, bold=True)
    p.text(545, 60, vendor, 12, bold=True, right=True)
    p.text(545, 76, "12 High Street, Leeds LS1 4AB", 9, right=True)
    p.text(545, 90, f"VAT No. {vat}", 9, right=True)
    p.text(50, 110, f"Invoice #: {number}")
    p.text(50, 124, f"Date: {issued:%Y-%m-%d}")
    p.text(50, 138, f"Due date: {issued + timedelta(days=14):%Y-%m-%d}")
    y = 180
    for name, q, price in items:
        p.text(50, y, f"Item {rng.randint(100, 999)} ({q} units)"), p.text(545, y, f"£{q * price:,.2f}", right=True)
        y += 18
    p.line(y)
    y += 22
    for label, value in [("Subtotal", subtotal), ("VAT 20%", tax), ("Total due", subtotal + tax)]:
        p.text(380, y, label, bold=label == "Total due"), p.text(545, y, f"£{value:,.2f}", bold=label == "Total due", right=True)
        y += 18
    return p.pdf(), Truth(vendor, vat, number, issued.isoformat(), subtotal, tax, round(subtotal + tax, 2), "GBP")


def ticket(n: int) -> tuple[bytes, Truth]:
    vendor = f"{rng.choice(['Cafetería', 'Panadería', 'Bazar'])} {rng.choice(NAMES)} S.L."
    nif = f"B{rng.randint(10_000_000, 99_999_999)}"
    number = f"T{rng.randint(100, 999)}-{rng.randint(10000, 99999)}"
    issued = date(2026, 1, 1) + timedelta(days=rng.randint(0, 330))
    total = round(rng.uniform(3, 60), 2)
    subtotal = round(total / 1.10, 2)
    tax = round(total - subtotal, 2)

    p = Page(width=226, height=420)  # ticket de 80 mm
    c = 113
    for i, (s, size, bold) in enumerate([(vendor, 9, True), (f"NIF {nif}", 8, False), ("FACTURA SIMPLIFICADA", 8, True)]):
        p.text(c - pymupdf.get_text_length(s, fontname="hebo" if bold else "helv", fontsize=size) / 2, 30 + i * 13, s, size, bold)
    p.text(12, 80, f"Nº {number}", 8)
    p.text(12, 92, f"{issued:%d-%m-%y} {rng.randint(8, 21):02d}:{rng.randint(0, 59):02d}", 8)
    p.line(100, 12, 214)
    p.text(12, 116, f"Consumición varia", 8), p.text(214, 116, es_amount(total), 8, right=True)
    p.line(124, 12, 214)
    p.text(12, 140, "TOTAL (IVA incl.)", 9, bold=True), p.text(214, 140, f"{es_amount(total)} EUR", 9, bold=True, right=True)
    p.text(12, 156, "Base 10%", 8), p.text(214, 156, es_amount(subtotal), 8, right=True)
    p.text(12, 168, "Cuota IVA", 8), p.text(214, 168, es_amount(tax), 8, right=True)
    p.text(40, 200, "Gracias por su visita", 8)
    return p.pdf(), Truth(vendor, nif, number, issued.isoformat(), subtotal, tax, total, "EUR")


def scan(pdf: bytes) -> bytes:
    """Simula una foto/escaneo: 150 ppp, girada, con ruido, algo borrosa y en JPEG."""
    with pymupdf.open(stream=pdf, filetype="pdf") as doc:
        img = Image.open(io.BytesIO(doc[0].get_pixmap(dpi=150).tobytes("png"))).convert("L")
    img = img.rotate(rng.uniform(-1.8, 1.8), expand=True, fillcolor=255, resample=Image.BICUBIC)
    noise = Image.effect_noise(img.size, rng.uniform(12, 22))
    img = Image.blend(img, noise, 0.08).filter(ImageFilter.GaussianBlur(rng.uniform(0.3, 0.7)))
    buf = io.BytesIO()
    img.convert("RGB").save(buf, "JPEG", quality=rng.randint(55, 75))
    return buf.getvalue()


def main() -> None:
    OUT.mkdir(exist_ok=True)
    truth = {}
    for template in (spain, colombia, uk, ticket):
        for i in range(PER_TEMPLATE):
            pdf, t = template(i)
            base = f"{template.__name__}-{i + 1}"
            (OUT / f"{base}.pdf").write_bytes(pdf)
            (OUT / f"{base}-scan.jpg").write_bytes(scan(pdf))
            truth[f"{base}.pdf"] = truth[f"{base}-scan.jpg"] = asdict(t)
    (OUT / "truth.json").write_text(json.dumps(truth, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"{len(truth)} documentos en {OUT}")


if __name__ == "__main__":
    main()
