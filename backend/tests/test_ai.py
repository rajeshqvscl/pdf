"""/api/ai endpoints — offline mode (keys blanked → heuristic fallbacks)."""
from __future__ import annotations

import json


from .conftest import PDF_CT


class TestOcr:
    def test_ocr_digital_pdf(self, client, make_pdf):
        r = client.post("/api/ai/ocr", files={"file": ("t.pdf", make_pdf(2), PDF_CT)})
        assert r.status_code == 200
        body = r.json()
        assert body["mode"] == "digital"
        assert "Sample page 1" in body["text"]

    def test_ocr_rejects_non_pdf(self, client, make_png):
        r = client.post("/api/ai/ocr", files={"file": ("t.png", make_png(), "image/png")})
        assert r.status_code == 400

    def test_ocr_scanned_pdf_falls_back_gracefully(self, client, make_scanned_pdf):
        # No AI key and no local OCR engine -> clean 5xx-ish error, not a crash.
        r = client.post("/api/ai/ocr", files={"file": ("scan.pdf", make_scanned_pdf(), PDF_CT)})
        assert r.status_code in (200, 501)


class TestDetect:
    def test_detect_invoice(self, client, make_pdf):
        r = client.post("/api/ai/detect", files={"file": ("t.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 200
        body = r.json()
        assert body["type"] == "invoice"
        assert 0 < body["confidence"] <= 1
        assert isinstance(body["suggested_actions"], list)

    def test_detect_resume(self, client, make_pdf):
        text = (
            "Rahul Sharma\nCurriculum Vitae\nWork Experience\nSkills: python, react\n"
            "Education: B.Tech\nSummary: backend engineer\n"
        )
        import pymupdf

        import io

        buf = io.BytesIO()
        doc = pymupdf.open()
        page = doc.new_page()
        page.insert_text((72, 100), text)
        doc.save(buf)
        doc.close()
        r = client.post("/api/ai/detect", files={"file": ("cv.pdf", buf.getvalue(), PDF_CT)})
        assert r.status_code == 200
        assert r.json()["type"] == "resume"


class TestSummarize:
    def test_summarize(self, client, make_pdf):
        r = client.post("/api/ai/summarize", files={"file": ("t.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 200
        body = r.json()
        assert body["mode"] in ("extractive", "llm", "none")
        assert "summary" in body

    def test_summarize_empty_pdf(self, client, make_pdf):
        import io

        import pymupdf

        buf = io.BytesIO()
        doc = pymupdf.open()
        doc.new_page()
        doc.save(buf)
        doc.close()
        r = client.post("/api/ai/summarize", files={"file": ("blank.pdf", buf.getvalue(), PDF_CT)})
        assert r.status_code == 200


class TestExtract:
    def test_extract_invoice_fields(self, client, make_pdf):
        r = client.post(
            "/api/ai/extract",
            files={"file": ("inv.pdf", make_pdf(), PDF_CT)},
            data={"doc_type": "invoice"},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["type"] == "invoice"
        assert "fields" in body
        assert "invoice_number" in body["fields"]

    def test_extract_autodetect(self, client, make_pdf):
        r = client.post("/api/ai/extract", files={"file": ("t.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 200
        assert r.json()["type"] == "invoice"


class TestChat:
    def test_chat_offline_retrieval(self, client, make_pdf):
        r = client.post(
            "/api/ai/chat",
            files={"file": ("t.pdf", make_pdf(), PDF_CT)},
            data={"question": "What is the invoice number?"},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["mode"] == "retrieval"
        assert body["citations"]
        assert body["citations"][0]["page"] >= 1

    def test_chat_requires_question(self, client, make_pdf):
        r = client.post("/api/ai/chat", files={"file": ("t.pdf", make_pdf(), PDF_CT)}, data={"question": "  "})
        assert r.status_code == 400


# ---------------------------------------------------------------------------
# Advanced tools that use the LLM when configured
# ---------------------------------------------------------------------------
class TestTranslate:
    def test_translate_requires_key(self, client, make_pdf):
        # keys blanked by conftest -> must fail cleanly with a helpful 400
        r = client.post("/api/convert/translate", files={"file": ("t.pdf", make_pdf(), PDF_CT)}, data={"lang": "hi"})
        assert r.status_code == 400
        assert "API key" in r.json()["detail"]

    def test_translate_success_with_mocked_llm(self, client, make_pdf, monkeypatch):
        from app import config
        from app.services import llm_client

        monkeypatch.setattr(config, "OPENAI_API_KEY", "test-key")
        calls = []

        async def fake_complete(prompt, images=None, prefer="auto", max_tokens=4096):
            calls.append(prompt)
            # echo the numbered lines back so the parser can pair them
            lines = [ln for ln in prompt.splitlines() if ln and ln[0].isdigit()]
            return "\n".join(lines)

        monkeypatch.setattr(llm_client, "complete", fake_complete)
        # translate uses the async client through the sync TestClient
        r = client.post(
            "/api/convert/translate",
            files={"file": ("t.pdf", make_pdf(), PDF_CT)},
            data={"lang": "hi"},
        )
        assert r.status_code == 200, r.text
        assert r.content[:5] == b"%PDF-"
        report = json.loads(r.headers["X-Tool-Report"])
        assert report["lines_translated"] > 0


class TestSearchableOcr:
    def test_digital_pdf_passthrough(self, client, make_pdf):
        r = client.post("/api/convert/ocr-searchable", files={"file": ("t.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 200
        assert r.content[:5] == b"%PDF-"
        report = json.loads(r.headers["X-Tool-Report"])
        assert "modes" in report

    def test_scanned_pdf_with_mocked_ocr(self, client, make_scanned_pdf, monkeypatch):
        from app.services import advanced_tools as at

        async def fake_batch(pages, offset):
            return [f"recognized text page {offset + 1}", "more text"], "ai-vision"

        monkeypatch.setattr(at, "_ocr_batch", fake_batch)
        r = client.post("/api/convert/ocr-searchable", files={"file": ("scan.pdf", make_scanned_pdf(), PDF_CT)})
        assert r.status_code == 200
        report = json.loads(r.headers["X-Tool-Report"])
        assert report["pages"] >= 1
        assert report["modes"].get("ai-vision", 0) >= 1
