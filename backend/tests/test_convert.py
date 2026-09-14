"""End-to-end tests for every /api/convert endpoint.

These run through the real FastAPI app (TestClient) with generated sample
files. AI-backed advanced tools (translate, searchable OCR) are covered
separately in test_ai_advanced.py because they need LLM mocking.
"""
from __future__ import annotations

import io
import json
import zipfile


from .conftest import DOCX_CT, PDF_CT, PPTX_CT, XLSX_CT


def _pdf_files(files: list[tuple[str, bytes]], ct: str = PDF_CT):
    return [("files", (name, data, ct)) for name, data in files]


def _is_zip(data: bytes) -> bool:
    return data[:4] == b"PK\x03\x04"


def _zip_names(data: bytes) -> list[str]:
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        return zf.namelist()


def _is_pdf(data: bytes) -> bool:
    return data[:5] == b"%PDF-"


# ---------------------------------------------------------------------------
# Organize / basic PDF tools
# ---------------------------------------------------------------------------
class TestBasicPdfTools:
    def test_merge(self, client, make_pdf):
        pdf = make_pdf(2)
        r = client.post(
            "/api/convert/merge",
            files=[("files", ("a.pdf", pdf, PDF_CT)), ("files", ("b.pdf", pdf, PDF_CT))],
        )
        assert r.status_code == 200
        assert _is_pdf(r.content)
        assert "attachment" in r.headers.get("content-disposition", "")

    def test_merge_needs_two_files(self, client, make_pdf):
        r = client.post("/api/convert/merge", files=[("files", ("a.pdf", make_pdf(), PDF_CT))])
        assert r.status_code == 400

    def test_merge_rejects_non_pdf(self, client, make_pdf):
        pdf = make_pdf()
        r = client.post(
            "/api/convert/merge",
            files=[("files", ("a.pdf", pdf, PDF_CT)), ("files", ("b.txt", b"hello", "text/plain"))],
        )
        assert r.status_code == 400

    def test_split_all_pages(self, client, make_pdf):
        r = client.post("/api/convert/split", files={"file": ("t.pdf", make_pdf(3), PDF_CT)})
        assert r.status_code == 200
        names = _zip_names(r.content)
        assert len(names) == 3

    def test_split_ranges(self, client, make_pdf):
        r = client.post(
            "/api/convert/split",
            files={"file": ("t.pdf", make_pdf(4), PDF_CT)},
            data={"ranges": "1-2,4"},
        )
        assert r.status_code == 200
        assert len(_zip_names(r.content)) == 2

    def test_split_bad_ranges(self, client, make_pdf):
        r = client.post(
            "/api/convert/split",
            files={"file": ("t.pdf", make_pdf(3), PDF_CT)},
            data={"ranges": "9-12,xyz"},
        )
        assert r.status_code in (400, 200)  # out-of-range is clamped; junk 400s

    def test_compress(self, client, make_pdf):
        pdf = make_pdf(3)
        r = client.post("/api/convert/compress", files={"file": ("t.pdf", pdf, PDF_CT)}, data={"quality": "60"})
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_rotate(self, client, make_pdf):
        r = client.post("/api/convert/rotate", files={"file": ("t.pdf", make_pdf(), PDF_CT)}, data={"degrees": "90"})
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_rotate_bad_degrees(self, client, make_pdf):
        r = client.post("/api/convert/rotate", files={"file": ("t.pdf", make_pdf(), PDF_CT)}, data={"degrees": "45"})
        assert r.status_code == 400

    def test_watermark(self, client, make_pdf):
        r = client.post(
            "/api/convert/watermark",
            files={"file": ("t.pdf", make_pdf(), PDF_CT)},
            data={"text": "CONFIDENTIAL"},
        )
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_page_numbers(self, client, make_pdf):
        r = client.post("/api/convert/page-numbers", files={"file": ("t.pdf", make_pdf(3), PDF_CT)})
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_repair(self, client, make_pdf):
        r = client.post("/api/convert/repair", files={"file": ("t.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_redact(self, client, make_pdf):
        r = client.post("/api/convert/redact", files={"file": ("t.pdf", make_pdf(), PDF_CT)}, data={"words": "invoice"})
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_redact_requires_words(self, client, make_pdf):
        r = client.post("/api/convert/redact", files={"file": ("t.pdf", make_pdf(), PDF_CT)}, data={"words": "  "})
        assert r.status_code == 400


# ---------------------------------------------------------------------------
# Converters
# ---------------------------------------------------------------------------
class TestConverters:
    def test_pdf_to_word(self, client, make_pdf):
        r = client.post("/api/convert/pdf-to-word", files={"file": ("t.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 200
        assert r.content[:4] == b"PK\x03\x04"  # docx is a zip

    def test_pdf_to_excel(self, client, make_pdf):
        r = client.post("/api/convert/pdf-to-excel", files={"file": ("t.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 200
        assert r.content[:4] == b"PK\x03\x04"

    def test_pdf_to_ppt(self, client, make_pdf):
        r = client.post("/api/convert/pdf-to-ppt", files={"file": ("t.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 200
        assert r.content[:4] == b"PK\x03\x04"

    def test_pdf_to_images(self, client, make_pdf):
        r = client.post("/api/convert/pdf-to-images", files={"file": ("t.pdf", make_pdf(2), PDF_CT)})
        assert r.status_code == 200
        names = _zip_names(r.content)
        assert len(names) == 2 and all(n.endswith(".png") for n in names)
        # no path traversal in zip entries
        assert all("/" not in n and ".." not in n for n in names)

    def test_pdf_to_markdown(self, client, make_pdf):
        r = client.post("/api/convert/pdf-to-markdown", files={"file": ("t.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 200
        assert b"Sample page" in r.content

    def test_word_to_pdf(self, client, make_docx):
        r = client.post("/api/convert/word-to-pdf", files={"file": ("t.docx", make_docx(), DOCX_CT)})
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_excel_to_pdf(self, client, make_xlsx):
        r = client.post("/api/convert/excel-to-pdf", files={"file": ("t.xlsx", make_xlsx(), XLSX_CT)})
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_ppt_to_pdf(self, client, make_pptx):
        r = client.post("/api/convert/ppt-to-pdf", files={"file": ("t.pptx", make_pptx(), PPTX_CT)})
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_images_to_pdf(self, client, make_png):
        png = make_png()
        r = client.post(
            "/api/convert/images-to-pdf",
            files=[("files", ("a.png", png, "image/png")), ("files", ("b.png", png, "image/png"))],
        )
        assert r.status_code == 200
        assert _is_pdf(r.content)

    def test_pdf_to_pdfa(self, client, make_pdf):
        for level in ("1b", "2b", "3b"):
            r = client.post(
                "/api/convert/pdf-to-pdfa",
                files={"file": ("t.pdf", make_pdf(), PDF_CT)},
                data={"level": level},
            )
            assert r.status_code == 200, level
            assert _is_pdf(r.content)
            report = json.loads(r.headers["X-Pdfa-Report"])
            assert report["level"] == level

    def test_pdf_to_pdfa_bad_level(self, client, make_pdf):
        r = client.post(
            "/api/convert/pdf-to-pdfa",
            files={"file": ("t.pdf", make_pdf(), PDF_CT)},
            data={"level": "zzz"},
        )
        assert r.status_code == 400


# ---------------------------------------------------------------------------
# Secure
# ---------------------------------------------------------------------------
class TestSecure:
    def test_protect_then_unlock(self, client, make_pdf):
        pdf = make_pdf()
        r = client.post("/api/convert/protect", files={"file": ("t.pdf", pdf, PDF_CT)}, data={"password": "secret123"})
        assert r.status_code == 200
        protected = r.content
        r2 = client.post(
            "/api/convert/unlock",
            files={"file": ("t.pdf", protected, PDF_CT)},
            data={"password": "secret123"},
        )
        assert r2.status_code == 200
        assert _is_pdf(r2.content)

    def test_protect_short_password(self, client, make_pdf):
        r = client.post("/api/convert/protect", files={"file": ("t.pdf", make_pdf(), PDF_CT)}, data={"password": "ab"})
        assert r.status_code == 400

    def test_unlock_wrong_password(self, client, make_pdf):
        pdf = make_pdf()
        r = client.post("/api/convert/protect", files={"file": ("t.pdf", pdf, PDF_CT)}, data={"password": "secret123"})
        protected = r.content
        r2 = client.post(
            "/api/convert/unlock",
            files={"file": ("t.pdf", protected, PDF_CT)},
            data={"password": "wrong-pass"},
        )
        assert r2.status_code == 400


# ---------------------------------------------------------------------------
# Compare / advanced PDF tools
# ---------------------------------------------------------------------------
class TestAdvanced:
    def test_compare_identical(self, client, make_pdf):
        pdf = make_pdf(2)
        r = client.post(
            "/api/convert/compare",
            files=[("files", ("a.pdf", pdf, PDF_CT)), ("files", ("b.pdf", pdf, PDF_CT))],
        )
        assert r.status_code == 200
        assert _is_pdf(r.content)
        report = json.loads(r.headers["X-Tool-Report"])
        assert report["a_pages"] == 2 and report["b_pages"] == 2

    def test_compare_different(self, client, make_pdf):
        a = make_pdf(2, text="Original quarterly report contents here")
        b = make_pdf(2, text="Changed quarterly report contents here")
        r = client.post(
            "/api/convert/compare",
            files=[("files", ("a.pdf", a, PDF_CT)), ("files", ("b.pdf", b, PDF_CT))],
        )
        assert r.status_code == 200
        report = json.loads(r.headers["X-Tool-Report"])
        assert report["changed_pages"]  # at least one changed page

    def test_remove_blank_pages(self, client, make_pdf):
        # Build a pdf with a genuinely blank page inside.
        import pymupdf

        buf = io.BytesIO()
        doc = pymupdf.open()
        doc.new_page()  # blank page 1
        p2 = doc.new_page()
        p2.insert_text((72, 720), "Real content here")
        doc.save(buf)
        doc.close()
        r = client.post("/api/convert/remove-blank-pages", files={"file": ("t.pdf", buf.getvalue(), PDF_CT)})
        assert r.status_code == 200
        assert _is_pdf(r.content)
        report = json.loads(r.headers["X-Tool-Report"])
        assert 1 in report["removed_pages"]

    def test_html_to_pdf(self, client):
        import os
        import threading
        from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

        import tempfile

        tmp = tempfile.mkdtemp()
        with open(os.path.join(tmp, "page.html"), "w", encoding="utf-8") as f:
            f.write("<!doctype html><html><head><title>Hi</title></head><body><h1>Hello World</h1></body></html>")

        class _Handler(SimpleHTTPRequestHandler):
            def __init__(self, *a, **kw):
                super().__init__(*a, directory=tmp, **kw)

        server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{server.server_address[1]}/page.html"
            r = client.post("/api/convert/html-to-pdf", data={"url": url})
            assert r.status_code == 200
            assert _is_pdf(r.content)
        finally:
            server.shutdown()

    def test_html_to_pdf_rejects_bad_url(self, client):
        r = client.post("/api/convert/html-to-pdf", data={"url": "not-a-url"})
        assert r.status_code == 400
