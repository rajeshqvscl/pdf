"""Final regression check: every backend endpoint incl. the advanced PDF/A."""
from __future__ import annotations

import io
import json

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

passes: list[str] = []
fails: list[str] = []


def check(name: str, status: int, body: bytes) -> None:
    if status in (200, 201) and body:
        passes.append(name)
        print(f"  OK {name} ({status}, {len(body)} bytes)")
    else:
        fails.append(f"{name}: status={status} body={body[:120]!r}")
        print(f"  FAIL {name} ({status}) {body[:120]!r}")


def make_pdf(pages: int = 2) -> bytes:
    from reportlab.pdfgen import canvas
    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    for i in range(1, pages + 1):
        c.drawString(72, 720, f"Sample page {i} with invoice number INV-2026-{i}")
        c.showPage()
    c.save()
    return buf.getvalue()


def make_docx() -> bytes:
    from docx import Document
    d = Document()
    d.add_heading("Quarterly Report", level=1)
    d.add_paragraph("Revenue grew 20% this quarter.")
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def make_xlsx() -> bytes:
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.append(["Item", "Qty", "Price"])
    ws.append(["Widget", 3, 100])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def make_pptx() -> bytes:
    from pptx import Presentation
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "Deck Title"
    slide.placeholders[1].text = "Bullet content here"
    buf = io.BytesIO()
    prs.save(buf)
    return buf.getvalue()


def make_png() -> bytes:
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (100, 80), color=(120, 60, 200)).save(buf, "PNG")
    return buf.getvalue()


def main() -> None:
    pdf = make_pdf()
    pdf3 = make_pdf(3)
    docx = make_docx()
    xlsx = make_xlsx()
    pptx = make_pptx()
    png = make_png()

    files = {"file": ("test.pdf", pdf, "application/pdf")}
    files3 = {"file": ("test3.pdf", pdf3, "application/pdf")}

    r = client.post("/api/convert/merge", files=[("files", ("a.pdf", pdf, "application/pdf")), ("files", ("b.pdf", pdf, "application/pdf"))])
    check("merge", r.status_code, r.content)
    r = client.post("/api/convert/split", files=files3, data={"ranges": "1,2-3"})
    check("split", r.status_code, r.content)
    r = client.post("/api/convert/compress", files=files3, data={"quality": "60"})
    check("compress", r.status_code, r.content)
    r = client.post("/api/convert/rotate", files=files, data={"degrees": "90"})
    check("rotate", r.status_code, r.content)
    r = client.post("/api/convert/watermark", files=files, data={"text": "CONFIDENTIAL"})
    check("watermark", r.status_code, r.content)
    r = client.post("/api/convert/page-numbers", files=files3)
    check("page-numbers", r.status_code, r.content)
    r = client.post("/api/convert/pdf-to-word", files=files)
    check("pdf-to-word", r.status_code, r.content)
    r = client.post("/api/convert/pdf-to-excel", files=files)
    check("pdf-to-excel", r.status_code, r.content)
    r = client.post("/api/convert/word-to-pdf", files={"file": ("test.docx", docx, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
    check("word-to-pdf", r.status_code, r.content)
    r = client.post("/api/convert/excel-to-pdf", files={"file": ("test.xlsx", xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    check("excel-to-pdf", r.status_code, r.content)
    r = client.post("/api/convert/ppt-to-pdf", files={"file": ("test.pptx", pptx, "application/vnd.openxmlformats-officedocument.presentationml.presentation")})
    check("ppt-to-pdf", r.status_code, r.content)
    r = client.post("/api/convert/pdf-to-ppt", files=files)
    check("pdf-to-ppt", r.status_code, r.content)
    r = client.post("/api/convert/pdf-to-images", files=files)
    check("pdf-to-images", r.status_code, r.content)
    r = client.post("/api/convert/images-to-pdf", files=[("files", ("a.png", png, "image/png")), ("files", ("b.png", png, "image/png"))])
    check("images-to-pdf", r.status_code, r.content)
    r = client.post("/api/convert/pdf-to-markdown", files=files)
    check("pdf-to-markdown", r.status_code, r.content)

    # --- advanced PDF/A ---
    for level in ("1b", "2b", "3b"):
        r = client.post("/api/convert/pdf-to-pdfa", files=files, data={"level": level})
        ok = r.status_code == 200 and r.content and "X-Pdfa-Report" in r.headers
        if ok:
            report = json.loads(r.headers["X-Pdfa-Report"])
            ok = report.get("level") == level and "output_intent" in report and "warnings" in report
        if ok:
            passes.append(f"pdf-to-pdfa/{level}")
            print(f"  OK pdf-to-pdfa/{level} ({r.status_code}, {len(r.content)} bytes, report ok)")
        else:
            fails.append(f"pdf-to-pdfa/{level}: status={r.status_code}")
            print(f"  FAIL pdf-to-pdfa/{level} ({r.status_code})")
    r = client.post("/api/convert/pdf-to-pdfa", files=files, data={"level": "bad"})
    check("pdf-to-pdfa/invalid-level-rejected", r.status_code, b"")

    r = client.post("/api/convert/protect", files=files, data={"password": "secret123"})
    check("protect", r.status_code, r.content)
    protected = r.content
    r = client.post("/api/convert/unlock", files={"file": ("test.pdf", protected, "application/pdf")}, data={"password": "secret123"})
    check("unlock (password)", r.status_code, r.content)
    r = client.post("/api/convert/unlock", files=files)
    check("unlock (open pdf)", r.status_code, r.content)
    r = client.post("/api/convert/redact", files=files, data={"words": "invoice"})
    check("redact", r.status_code, r.content)
    r = client.post("/api/convert/repair", files=files)
    check("repair", r.status_code, r.content)
    r = client.post("/api/ai/ocr", files=files)
    check("ai/ocr", r.status_code, r.content)
    r = client.post("/api/ai/detect", files=files)
    check("ai/detect", r.status_code, r.content)
    r = client.post("/api/ai/summarize", files=files)
    check("ai/summarize", r.status_code, r.content)
    r = client.post("/api/ai/extract", files=files)
    check("ai/extract", r.status_code, r.content)
    r = client.post("/api/ai/chat", files=files, data={"question": "What is the total?"})
    check("ai/chat", r.status_code, r.content)

    print(f"\n{len(passes)} passed, {len(fails)} failed")
    for f in fails:
        print("  FAIL:", f)
    raise SystemExit(1 if fails else 0)


if __name__ == "__main__":
    main()
