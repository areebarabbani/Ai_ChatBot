"""Page-by-page local PDF text extraction with PyMuPDF + OCR hook.

Preserves original 1-based page numbers, extracts tables as readable Markdown
when detected, and explicitly flags empty or likely-scanned (image-only) pages.
"""

from __future__ import annotations

from pathlib import Path
from typing import Callable

import pymupdf

from models.document import PageExtraction

# Optional OCR callback signature: (page_image_bytes, page_number) -> extracted_text
# Kept decoupled so Tesseract / EasyOCR / Docling can be plugged in cleanly later.
OcrHook = Callable[[bytes, int], str]


class PDFExtractionError(RuntimeError):
    """Raised when a PDF cannot be opened, parsed, or contains no readable text."""


def _table_to_markdown(table: list[list[str | None]]) -> str:
    """Convert a PyMuPDF table matrix into compact Markdown rows."""
    cleaned_rows: list[list[str]] = []
    for row in table:
        cells = [(cell or "").replace("\n", " ").strip() for cell in row]
        if any(cells):
            cleaned_rows.append(cells)
    if not cleaned_rows:
        return ""

    col_count = max(len(r) for r in cleaned_rows)
    padded = [r + [""] * (col_count - len(r)) for r in cleaned_rows]
    header = "| " + " | ".join(padded[0]) + " |"
    separator = "| " + " | ".join("---" for _ in range(col_count)) + " |"
    body = ["| " + " | ".join(r) + " |" for r in padded[1:]]
    return "\n".join([header, separator, *body])


def _extract_tables_markdown(page: pymupdf.Page) -> list[str]:
    """Best-effort table extraction via PyMuPDF's built-in table finder."""
    try:
        found = page.find_tables()
    except Exception:
        return []

    tables_md: list[str] = []
    for table in getattr(found, "tables", []):
        try:
            md = _table_to_markdown(table.extract())
            if md:
                tables_md.append(md)
        except Exception:
            continue
    return tables_md


def _try_optional_tesseract(page: pymupdf.Page) -> str:
    """OCR-compatible fallback when pytesseract + Tesseract binary are installed."""
    try:
        import pytesseract  # type: ignore[import-not-found]
        from PIL import Image  # type: ignore[import-not-found]
        import io
    except ImportError:
        return ""

    try:
        pix = page.get_pixmap(dpi=200)
        img = Image.open(io.BytesIO(pix.tobytes("png")))
        return str(pytesseract.image_to_string(img)).strip()
    except Exception:
        return ""


def extract_pdf_pages(
    pdf_path: Path,
    enable_ocr: bool = False,
    ocr_hook: OcrHook | None = None,
) -> list[PageExtraction]:
    """Extract text page by page from a local PDF file."""
    path = Path(pdf_path)
    if not path.exists():
        raise PDFExtractionError(f"PDF file not found: {path}")

    try:
        doc = pymupdf.open(str(path))
    except Exception as exc:
        raise PDFExtractionError(f"Failed to open PDF '{path.name}': {exc}") from exc

    if doc.is_encrypted:
        doc.close()
        raise PDFExtractionError(
            f"PDF '{path.name}' is password-protected/encrypted and cannot be extracted."
        )

    pages: list[PageExtraction] = []
    try:
        for idx in range(len(doc)):
            page_number = idx + 1
            page = doc[idx]
            text = (page.get_text("text") or "").strip()
            images = page.get_images(full=False)
            image_count = len(images)

            # Extract structured tables if present and append Markdown form
            tables_md = _extract_tables_markdown(page)
            has_tables = len(tables_md) > 0
            if has_tables:
                combined_tables = "\n\n".join(tables_md)
                # Append Markdown tables so structured rows stay searchable
                text = f"{text}\n\n{combined_tables}".strip() if text else combined_tables

            char_count = len(text)
            is_likely_scanned = char_count < 30 and image_count > 0
            ocr_applied = False

            if is_likely_scanned and (ocr_hook is not None or enable_ocr):
                if ocr_hook is not None:
                    pix = page.get_pixmap(dpi=200)
                    ocr_text = ocr_hook(pix.tobytes("png"), page_number).strip()
                else:
                    ocr_text = _try_optional_tesseract(page)
                if ocr_text:
                    text = ocr_text
                    char_count = len(text)
                    ocr_applied = True
                    is_likely_scanned = False

            is_empty = char_count == 0
            pages.append(
                PageExtraction(
                    page_number=page_number,
                    text=text,
                    char_count=char_count,
                    image_count=image_count,
                    is_empty=is_empty,
                    is_likely_scanned=is_likely_scanned,
                    has_tables=has_tables,
                    ocr_applied=ocr_applied,
                )
            )
    finally:
        doc.close()

    return pages
