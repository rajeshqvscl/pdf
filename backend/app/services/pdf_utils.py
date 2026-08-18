"""Shared PDF helpers built on PyMuPDF."""
from __future__ import annotations

import re
from pathlib import Path

import pymupdf


def extract_text_pages(pdf_path: str | Path, max_pages: int | None = None) -> list[str]:
    """Return a list of per-page text strings (with basic noise trimming)."""
    pages: list[str] = []
    with pymupdf.open(str(pdf_path)) as doc:
        for i, page in enumerate(doc):
            if max_pages and i >= max_pages:
                break
            text = page.get_text("text")
            text = re.sub(r"\n{3,}", "\n\n", text or "").strip()
            pages.append(text)
    return pages


def extract_all_text(pdf_path: str | Path, max_pages: int | None = None) -> str:
    return "\n\n".join(p for p in extract_text_pages(pdf_path, max_pages) if p)


def has_meaningful_text(pdf_path: str | Path, min_chars: int = 40) -> bool:
    """Heuristic: digital PDFs contain extractable text; scanned ones don't."""
    with pymupdf.open(str(pdf_path)) as doc:
        total = sum(len(p.get_text().strip()) for p in doc[: min(10, doc.page_count)])
    return total >= min_chars


def render_pages_png(pdf_path: str | Path, dpi: int = 180, max_pages: int | None = None) -> list[bytes]:
    """Render PDF pages to PNG bytes (used for OCR & vision features)."""
    out: list[bytes] = []
    zoom = dpi / 72.0
    mat = pymupdf.Matrix(zoom, zoom)
    with pymupdf.open(str(pdf_path)) as doc:
        pages = list(doc) if max_pages is None else list(doc)[:max_pages]
        for page in pages:
            pix = page.get_pixmap(matrix=mat)
            out.append(pix.tobytes("png"))
    return out
