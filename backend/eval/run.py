"""Mide la precisión de cada motor de extracción sobre el conjunto de evaluación.

Se ejecuta dentro del contenedor del worker (que tiene Tesseract y llega a Ollama):

    docker compose run --rm -v ./backend/eval:/app/eval worker python -m eval.run

Escribe eval/results.md (tabla para el README) y eval/results.json (todo el detalle).
"""

import json
import re
import time
from collections import defaultdict
from pathlib import Path

from app.config import settings
from app.extraction import rules, vision
from app.extraction.fields import FIELD_NAMES, InvoiceFields
from app.extraction.pipeline import _merge
from app.extraction.text import extract_text

HERE = Path(__file__).parent
DATASET = HERE / "dataset"

FIELD_LABELS = {
    "vendor_name": "Proveedor",
    "vendor_tax_id": "NIF / NIT / VAT",
    "invoice_number": "Nº de factura",
    "invoice_date": "Fecha",
    "subtotal": "Base imponible",
    "tax_amount": "Impuestos",
    "total": "Total",
    "currency": "Moneda",
}
ENGINES = {"rules": "OCR + reglas", "vision": "IA local", "combined": "IA + reglas (producción)"}


def _norm(v) -> str:
    return re.sub(r"[^0-9a-z]", "", str(v or "").casefold())


def correct(field: str, got, expected) -> bool:
    if field in ("subtotal", "tax_amount", "total"):
        return got is not None and abs(float(got) - float(expected)) <= 0.01
    return _norm(got) == _norm(expected)


def run_engines(data: bytes, content_type: str) -> dict[str, tuple[dict | None, int]]:
    out: dict[str, tuple[dict | None, int]] = {}

    start = time.perf_counter()
    by_rules = rules.extract(extract_text(data, content_type).text)
    out["rules"] = (by_rules.model_dump(mode="json"), round((time.perf_counter() - start) * 1000))

    if vision.is_enabled():
        start = time.perf_counter()
        try:
            by_vision = vision.extract(data, content_type)
            ms = round((time.perf_counter() - start) * 1000)
            out["vision"] = (by_vision.model_dump(mode="json"), ms)
            out["combined"] = (_merge(by_vision, by_rules).model_dump(mode="json"), ms + out["rules"][1])
        except Exception as exc:
            print(f"   ! visión falló: {exc}")
            out["vision"] = out["combined"] = (None, 0)
    return out


def main() -> None:
    truth: dict[str, dict] = json.loads((DATASET / "truth.json").read_text(encoding="utf-8"))
    rows = []
    for i, (name, expected) in enumerate(sorted(truth.items()), 1):
        content_type = "application/pdf" if name.endswith(".pdf") else "image/jpeg"
        results = run_engines((DATASET / name).read_bytes(), content_type)
        row = {"file": name, "kind": "pdf" if name.endswith(".pdf") else "scan", "template": name.split("-")[0], "engines": {}}
        for engine, (fields, ms) in results.items():
            hits = {f: fields is not None and correct(f, fields.get(f), expected[f]) for f in FIELD_NAMES}
            row["engines"][engine] = {"fields": fields, "ms": ms, "hits": hits}
        rows.append(row)
        summary = "  ".join(f"{e}: {sum(r['hits'].values())}/{len(FIELD_NAMES)} ({r['ms']} ms)" for e, r in row["engines"].items())
        print(f"[{i:2}/{len(truth)}] {name:24} {summary}")

    engines = [e for e in ENGINES if all(e in r["engines"] for r in rows)]
    (HERE / "results.json").write_text(json.dumps(rows, indent=2, ensure_ascii=False), encoding="utf-8")
    (HERE / "results.md").write_text(report(rows, engines), encoding="utf-8")
    print("\n" + report(rows, engines))


def pct(hits: int, total: int) -> str:
    return f"{100 * hits / total:.0f} %" if total else "—"


def report(rows: list[dict], engines: list[str]) -> str:
    n = len(rows)
    head = "| | " + " | ".join(ENGINES[e] for e in engines) + " |\n|---|" + "---:|" * len(engines) + "\n"

    def acc(rows_subset, engine, field=None):
        fields = [field] if field else FIELD_NAMES
        hits = sum(r["engines"][engine]["hits"][f] for r in rows_subset for f in fields)
        return pct(hits, len(rows_subset) * len(fields))

    out = [f"Conjunto: {n} facturas ficticias (4 formatos × 4, cada una en PDF y escaneada).\n"]
    if "vision" in engines:
        out.append(f"Modelo de visión: `{settings.vision_model}` vía Ollama.\n")

    out.append("\n**Aciertos por campo**\n\n" + head)
    for f in FIELD_NAMES:
        out.append(f"| {FIELD_LABELS[f]} | " + " | ".join(acc(rows, e, f) for e in engines) + " |\n")

    out.append("\n**Resumen**\n\n" + head)
    by_kind = defaultdict(list)
    for r in rows:
        by_kind[r["kind"]].append(r)
    out.append("| Aciertos (todos los campos) | " + " | ".join(f"**{acc(rows, e)}**" for e in engines) + " |\n")
    out.append("| — en PDF originales | " + " | ".join(acc(by_kind["pdf"], e) for e in engines) + " |\n")
    out.append("| — en escaneos / fotos | " + " | ".join(acc(by_kind["scan"], e) for e in engines) + " |\n")
    perfect = {e: sum(all(r["engines"][e]["hits"].values()) for r in rows) for e in engines}
    out.append("| Facturas sin ningún error | " + " | ".join(f"{perfect[e]} de {n}" for e in engines) + " |\n")
    avg = {e: sum(r["engines"][e]["ms"] for r in rows) / n for e in engines}
    out.append("| Tiempo medio por factura | " + " | ".join(f"{avg[e] / 1000:.1f} s" if avg[e] >= 1000 else f"{avg[e]:.0f} ms" for e in engines) + " |\n")
    return "".join(out)


if __name__ == "__main__":
    main()
