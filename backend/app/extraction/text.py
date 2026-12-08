"""Obtener el texto de un documento: texto nativo del PDF u OCR con Tesseract."""

import io
from dataclasses import dataclass

import pymupdf
import pytesseract
from PIL import Image, ImageOps

MAX_PAGES = 3  # las facturas casi nunca tienen más; acota el tiempo de OCR
MIN_NATIVE_CHARS = 40  # menos que esto: PDF escaneado, hay que hacer OCR
OCR_DPI = 300


@dataclass
class TextResult:
    text: str
    method: str  # "pdf-text" | "ocr"


def render_pages(data: bytes, content_type: str, dpi: int) -> list[bytes]:
    """Páginas como PNG (para el OCR y para el modelo de visión). Una imagen se devuelve tal cual."""
    if content_type != "application/pdf":
        return [data]
    with pymupdf.open(stream=data, filetype="pdf") as pdf:
        return [page.get_pixmap(dpi=dpi).tobytes("png") for page in list(pdf)[:MAX_PAGES]]


def _prepare(png: bytes) -> Image.Image:
    """Preprocesado sencillo que mejora mucho a Tesseract con fotos de móvil."""
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(png)))  # respeta la rotación de la cámara
    img = ImageOps.grayscale(img)
    if img.width < 1500:  # Tesseract rinde mejor con texto de ~30 px de alto
        scale = 1500 / img.width
        img = img.resize((int(img.width * scale), int(img.height * scale)), Image.LANCZOS)
    return ImageOps.autocontrast(img, cutoff=1)


def ocr(png: bytes) -> str:
    # psm 4: una columna de texto de tamaños variables, el caso típico de una factura
    return pytesseract.image_to_string(_prepare(png), lang="spa+eng", config="--psm 4")


def extract_text(data: bytes, content_type: str) -> TextResult:
    if content_type == "application/pdf":
        with pymupdf.open(stream=data, filetype="pdf") as pdf:
            native = "\n".join(page.get_text() for page in list(pdf)[:MAX_PAGES])
        if len(native.strip()) >= MIN_NATIVE_CHARS:
            return TextResult(native, "pdf-text")
    pages = render_pages(data, content_type, OCR_DPI)
    return TextResult("\n".join(ocr(png) for png in pages), "ocr")
