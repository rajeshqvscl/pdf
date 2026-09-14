"""Shared fixtures for the QV Convertly test suite.

The suite must be deterministic and offline:
* AI keys from .env are blanked so every endpoint exercises the built-in
  heuristic fallbacks (the same code path CI runs without keys).
* Rate limiting is disabled by default so tests never flake; the dedicated
  rate-limit test re-enables it with a tiny budget.
* ALLOW_PRIVATE_URL_FETCH defaults to True here because the html-to-pdf test
  serves a local page over 127.0.0.1 (dev/test-only escape hatch).
"""
from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import app


@pytest.fixture(autouse=True)
def _offline_env(monkeypatch):
    """Blank AI keys + disable rate limiting + allow private fetch for tests."""
    monkeypatch.setattr(config, "GEMINI_API_KEY", "")
    monkeypatch.setattr(config, "OPENAI_API_KEY", "")
    monkeypatch.setattr(config, "OPENAI_BASE_URL", "https://api.openai.com/v1")
    monkeypatch.setattr(config, "RATE_LIMIT_ENABLED", False)
    monkeypatch.setattr(config, "ALLOW_PRIVATE_URL_FETCH", True)


@pytest.fixture()
def client():
    return TestClient(app)


# ---------------------------------------------------------------------------
# Sample file factories
# ---------------------------------------------------------------------------
@pytest.fixture(scope="session")
def make_pdf():
    def _make(pages: int = 2, text: str | None = None) -> bytes:
        from reportlab.pdfgen import canvas

        buf = io.BytesIO()
        c = canvas.Canvas(buf)
        for i in range(1, pages + 1):
            c.drawString(72, 720, text or f"Sample page {i} with invoice number INV-2026-{i}")
            c.showPage()
        c.save()
        return buf.getvalue()

    return _make


@pytest.fixture(scope="session")
def make_scanned_pdf():
    """A page with an image and no text layer (like a scan)."""

    def _make() -> bytes:
        import pymupdf

        buf = io.BytesIO()
        doc = pymupdf.open()
        page = doc.new_page()
        from PIL import Image

        img = Image.new("RGB", (400, 200), color=(220, 220, 220))
        img_bytes = io.BytesIO()
        img.save(img_bytes, format="PNG")
        page.insert_image(page.rect, stream=img_bytes.getvalue())
        doc.save(buf)
        doc.close()
        return buf.getvalue()

    return _make


@pytest.fixture(scope="session")
def make_docx():
    def _make() -> bytes:
        from docx import Document

        d = Document()
        d.add_heading("Quarterly Report", level=1)
        d.add_paragraph("Revenue grew 20% this quarter.")
        buf = io.BytesIO()
        d.save(buf)
        return buf.getvalue()

    return _make


@pytest.fixture(scope="session")
def make_xlsx():
    def _make() -> bytes:
        from openpyxl import Workbook

        wb = Workbook()
        ws = wb.active
        ws.append(["Item", "Qty", "Price"])
        ws.append(["Widget", 3, 100])
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    return _make


@pytest.fixture(scope="session")
def make_pptx():
    def _make() -> bytes:
        from pptx import Presentation

        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[1])
        slide.shapes.title.text = "Deck Title"
        slide.placeholders[1].text = "Bullet content here"
        buf = io.BytesIO()
        prs.save(buf)
        return buf.getvalue()

    return _make


@pytest.fixture(scope="session")
def make_png():
    def _make() -> bytes:
        from PIL import Image

        buf = io.BytesIO()
        Image.new("RGB", (100, 80), color=(120, 60, 200)).save(buf, "PNG")
        return buf.getvalue()

    return _make


PDF_CT = "application/pdf"
DOCX_CT = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
XLSX_CT = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
PPTX_CT = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
