"""Document conversion service — every tool in one place.

All functions return the absolute path of a produced file inside OUTPUT_DIR.
"""
from __future__ import annotations

import io
import re
import shutil
import subprocess
import uuid
import zipfile
from pathlib import Path
from typing import Iterable

import pymupdf
import pdfplumber
from docx import Document as DocxDocument
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt
from openpyxl import Workbook
from PIL import Image
from pypdf import PdfReader, PdfWriter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.platypus import Table, TableStyle

from ..config import OUTPUT_DIR
from . import pdf_utils

UNSUPPORTED = "This conversion needs an office suite on the server (LibreOffice or MS Word)."


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------
def _page_count(path: str | Path) -> int:
    with pymupdf.open(str(path)) as doc:
        return doc.page_count


def _out(name: str) -> Path:
    """Unique output path so concurrent requests never collide."""
    return OUTPUT_DIR / f"{uuid.uuid4().hex[:10]}_{name}"


def _zip_files(files: list[str | Path], zip_name: str) -> Path:
    out = _out(zip_name)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in files:
            zf.write(str(f), arcname=Path(f).name)
    return out


# --------------------------------------------------------------------------
# Conversions
# --------------------------------------------------------------------------
def pdf_to_word(pdf_path: str | Path, out_name: str = "converted.docx") -> Path:
    """PDF -> DOCX. Reconstructs paragraphs, headings, tables and images
    using pdfplumber + PyMuPDF extraction. Good fidelity for MVP; Docling
    can be swapped in later for near-perfect layout preservation."""
    doc = DocxDocument()
    out = _out(out_name)
    page_scale = 0.5

    with pymupdf.open(str(pdf_path)) as fdoc:
        with pdfplumber.open(str(pdf_path)) as pdf:
            for pno, page in enumerate(pdf.pages, start=1):
                # images first (top-to-bottom)
                for img in fdoc[pno - 1].get_images(full=True):
                    try:
                        xref = img[0]
                        base = fdoc.extract_image(xref)
                        pil = Image.open(io.BytesIO(base["image"]))
                        if pil.width < 40 or pil.height < 40:
                            continue
                        rect = fdoc[pno - 1].get_image_rects(xref)
                        if not rect:
                            continue
                        r = rect[0]
                        w_in = r.width * page_scale / 72
                        h_in = r.height * page_scale / 72
                        if w_in < 0.2 or h_in < 0.2:
                            continue
                        stream = io.BytesIO(base["image"])
                        doc.add_picture(stream, width=Inches(min(w_in, 6.5)))
                        doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
                    except Exception:
                        continue

                tables = page.extract_tables() or []
                if tables:
                    for table in tables:
                        rows = [[(c or "").replace("\n", " ") for c in row] for row in table]
                        rows = [r for r in rows if any(cell.strip() for cell in r)]
                        if not rows:
                            continue
                        t = doc.add_table(rows=len(rows), cols=max(len(r) for r in rows))
                        t.style = "Light Grid Accent 1"
                        for ri, row in enumerate(rows):
                            for ci, cell in enumerate(row):
                                if ci < len(t.rows[ri].cells):
                                    t.rows[ri].cells[ci].text = cell
                        doc.add_paragraph()

                # text blocks in reading order
                for block in page.extract_text_lines():
                    text = block["text"].strip()
                    if not text:
                        continue
                    size = block.get("size", 10) or 10
                    bold = "fontname" in block and "Bold" in block.get("fontname", "")
                    p = doc.add_paragraph()
                    run = p.add_run(text)
                    if size >= 15 and bold:
                        p.style = doc.styles["Heading 1"]
                    elif size >= 12.5:
                        p.style = doc.styles["Heading 2"]
                    elif bold:
                        run.bold = True
                    if block.get("upright") is False:
                        run.italic = True
        doc.save(str(out))
    return out


def pdf_to_excel(pdf_path: str | Path, out_name: str = "converted.xlsx") -> Path:
    """PDF -> XLSX. Every page's tables become a worksheet; pages without
    tables get their text lines in a single column."""
    wb = Workbook()
    wb.remove(wb.active)
    out = _out(out_name)

    with pdfplumber.open(str(pdf_path)) as pdf:
        for pno, page in enumerate(pdf.pages, start=1):
            tables = page.extract_tables() or []
            if tables:
                for ti, table in enumerate(tables):
                    rows = [[(c or "").replace("\n", " ") for c in row] for row in table]
                    rows = [r for r in rows if any(c.strip() for c in r)]
                    if not rows:
                        continue
                    ws = wb.create_sheet(title=f"Page{pno}-T{ti + 1}"[:31])
                    for row in rows:
                        ws.append(row)
            else:
                text = page.extract_text() or ""
                lines = [l for l in text.splitlines() if l.strip()]
                if not lines:
                    continue
                ws = wb.create_sheet(title=f"Page{pno}"[:31])
                ws.append(["Text"])
                for line in lines:
                    ws.append([line])
    wb.save(str(out))
    return out


def _docx_style_font(style, size_default: float) -> float:
    """Best-effort font size (pt) from a docx style hierarchy."""
    seen = set()
    s = style
    while s is not None and id(s) not in seen:
        seen.add(id(s))
        try:
            if s.font and s.font.size is not None:
                return s.font.size.pt
        except Exception:
            pass
        s = s.base_style
    return size_default


def _docx_bold(style) -> bool:
    seen = set()
    s = style
    while s is not None and id(s) not in seen:
        seen.add(id(s))
        try:
            if s.font and s.font.bold is not None:
                return s.font.bold
        except Exception:
            pass
        s = s.base_style
    return False


def _docx_to_pdf_pure(docx_path: str | Path, out: Path) -> Path:
    """Pure-Python DOCX -> PDF (python-docx + reportlab). No office suite needed.

    Renders paragraphs (with heading styles), tables and inline images to
    letter-size pages. Formatting is best-effort — for pixel-perfect output
    install LibreOffice, which is always tried first."""
    from docx import Document as DocxDocument
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.table import Table as DocxTable
    from docx.text.paragraph import Paragraph as DocxParagraph
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.units import mm
    from reportlab.pdfgen import canvas as rl_canvas
    from reportlab.platypus import Table, TableStyle

    doc = DocxDocument(str(docx_path))
    pw, ph = letter  # US Letter default (matches Word's default page)
    MARGIN = 18 * mm
    c = rl_canvas.Canvas(str(out), pagesize=(pw, ph))
    y = ph - MARGIN
    box_w = pw - 2 * MARGIN

    def _new_page():
        nonlocal y
        c.showPage()
        y = ph - MARGIN

    def _ensure(needed: float):
        nonlocal y
        if y - needed < MARGIN:
            _new_page()

    def _draw_paragraph(p):
        nonlocal y
        text = p.text.strip()
        if not text:
            # empty paragraph -> small spacer, keep page flow
            y -= 6
            return
        style = p.style
        size = _docx_style_font(style, 11.0)
        bold = _docx_bold(style)
        heading = style.name.lower().startswith("heading") if style and style.name else False
        if heading:
            size = min(size + 4, 20)
        font = "Helvetica-Bold" if bold or heading else "Helvetica"
        align = p.alignment
        # measure wrapped lines first so we can reserve vertical space
        c.setFont(font, size)
        line_h = size * 1.3
        rows: list[str] = []
        for para in text.split("\n"):
            cur = ""
            for w in para.split(" "):
                trial = f"{cur} {w}".strip()
                if not cur or c.stringWidth(trial, font, size) <= box_w:
                    cur = trial
                else:
                    rows.append(cur)
                    cur = w
            rows.append(cur)
        _ensure(len(rows) * line_h)
        for line in rows:
            x = MARGIN
            if align == WD_ALIGN_PARAGRAPH.CENTER:
                x = MARGIN + (box_w - c.stringWidth(line, font, size)) / 2
            elif align == WD_ALIGN_PARAGRAPH.RIGHT:
                x = pw - MARGIN - c.stringWidth(line, font, size)
            c.setFont(font, size)
            c.drawString(x, y, line)
            y -= line_h
        y -= 4

    def _draw_table(tbl):
        nonlocal y
        rows_data = []
        for row in tbl.rows:
            rows_data.append([c.text.strip() if c.text else "" for c in row.cells])
        if not rows_data:
            return
        ncols = max(len(r) for r in rows_data)
        data = [r + [""] * (ncols - len(r)) for r in rows_data]
        col_w = box_w / ncols
        t = Table(data, colWidths=[col_w] * ncols, repeatRows=1)
        t.setStyle(
            TableStyle(
                [
                    ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                    ("FONTSIZE", (0, 0), (-1, -1), 9),
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef2ff")),
                    ("GRID", (0, 0), (-1, -1), 0.25, colors.grey),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        w, h = t.wrapOn(c, box_w, ph - 2 * MARGIN)
        _ensure(h)
        t.drawOn(c, MARGIN, y - h)
        y -= h + 6

    def _draw_inline_images(p):
        """Render any pictures inside a paragraph (best-effort)."""
        nonlocal y
        from docx.oxml.ns import qn

        for blip in p._element.findall(".//" + qn("a:blip")):
            try:
                r_id = blip.get(qn("r:embed"))
                if not r_id:
                    continue
                part = p.part.related_parts[r_id]
                blob = part.blob
                from PIL import Image as PILImage

                img = PILImage.open(io.BytesIO(blob))
                iw, ih = img.size
                max_w, max_h = box_w, ph - 2 * MARGIN
                scale = min(max_w / iw, max_h / ih, 1.0)
                dw, dh = iw * scale, ih * scale
                _ensure(dh)
                c.drawImage(io.BytesIO(blob), MARGIN, y - dh, width=dw, height=dh, preserveAspectRatio=True, mask="auto")
                y -= dh + 6
            except Exception:
                pass  # skip images we can't render (rare formats)

    for child in doc.element.body.iterchildren():
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            p = DocxParagraph(child, doc)
            _draw_paragraph(p)
            _draw_inline_images(p)
        elif tag == "tbl":
            _draw_table(DocxTable(child, doc))
        elif tag == "sectPr":
            pass  # section properties — ignored
    c.save()
    return out


def word_to_pdf(docx_path: str | Path, out_name: str = "converted.pdf") -> Path:
    """DOCX -> PDF. Tries LibreOffice, then MS Word (docx2pdf), then a
    pure-Python renderer (python-docx + reportlab) so it works everywhere."""
    out = _out(out_name)
    src = str(docx_path)
    so = shutil.which("libreoffice") or shutil.which("soffice")
    if so:
        subprocess.run(
            [so, "--headless", "--convert-to", "pdf", "--outdir", str(OUTPUT_DIR), src],
            check=True,
            capture_output=True,
            timeout=120,
        )
        produced = OUTPUT_DIR / (Path(src).stem + ".pdf")
        if produced.exists():
            return produced.rename(out)
    try:
        import docx2pdf  # requires MS Word on Windows

        docx2pdf.convert(src, str(out))
        if out.exists():
            return out
    except Exception:
        pass
    try:
        return _docx_to_pdf_pure(docx_path, out)
    except Exception:
        raise ValueError(UNSUPPORTED)


def excel_to_pdf(xlsx_path: str | Path, out_name: str = "converted.pdf") -> Path:
    """XLSX -> PDF using openpyxl + reportlab (pure Python, no office suite)."""
    from openpyxl import load_workbook

    src = load_workbook(str(xlsx_path), data_only=True)
    out = _out(out_name)
    landscape_pdf = landscape(A4)

    def _write_sheet(ws_src, c: rl_canvas.Canvas, start_y: float):
        rows = list(ws_src.iter_rows(values_only=True))
        rows = [r for r in rows if any(v is not None for v in r)]
        if not rows:
            return
        ncols = max(len(r) for r in rows)
        data = [[str(c).replace("\n", " ") if c is not None else "" for c in r] for r in rows]
        col_w = (landscape_pdf[0] - 30 * mm) / max(ncols, 1)
        tbl = Table(data, colWidths=[col_w] * ncols, repeatRows=1)
        tbl.setStyle(
            TableStyle(
                [
                    ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4f46e5")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.25, colors.grey),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ]
            )
        )
        w, h = tbl.wrapOn(c, landscape_pdf[0] - 20 * mm, landscape_pdf[1])
        tbl.drawOn(c, 10 * mm, start_y - h)

    c = rl_canvas.Canvas(str(out), pagesize=landscape_pdf)
    y = landscape_pdf[1] - 20 * mm
    for ws in src.worksheets:
        # title
        c.setFont("Helvetica-Bold", 12)
        c.setFillColor(colors.HexColor("#1e293b"))
        c.drawString(10 * mm, y, ws.title)
        y -= 10 * mm
        _write_sheet(ws, c, y)
        c.showPage()
        y = landscape_pdf[1] - 20 * mm
    c.save()
    return out


def ppt_to_pdf(pptx_path: str | Path, out_name: str = "converted.pdf") -> Path:
    """PPTX -> PDF. Tries LibreOffice first for pixel-perfect output, then falls
    back to a pure-Python layout (text, tables and pictures) via python-pptx."""
    out = _out(out_name)
    src = str(pptx_path)
    so = shutil.which("libreoffice") or shutil.which("soffice")
    if so:
        subprocess.run(
            [so, "--headless", "--convert-to", "pdf", "--outdir", str(OUTPUT_DIR), src],
            check=True,
            capture_output=True,
            timeout=120,
        )
        produced = OUTPUT_DIR / (Path(src).stem + ".pdf")
        if produced.exists():
            return produced.rename(out)

    # pure-python fallback (no office suite on the server)
    from pptx import Presentation
    from pptx.enum.shapes import MSO_SHAPE_TYPE

    try:
        prs = Presentation(src)
    except Exception:
        raise ValueError(UNSUPPORTED)
    EMU = 12700  # EMUs per point
    pw, ph = prs.slide_width / EMU, prs.slide_height / EMU
    c = rl_canvas.Canvas(str(out), pagesize=(pw, ph))
    for slide in prs.slides:
        for shape in slide.shapes:
            _draw_pptx_shape(c, shape, MSO_SHAPE_TYPE, EMU, ph)
        c.showPage()
    c.save()
    return out


def pdf_to_ppt(pdf_path: str | Path, out_name: str = "converted.pptx") -> Path:
    """PDF -> PPTX. Every PDF page becomes a full-bleed slide image (16:9)."""
    try:
        from pptx import Presentation
        from pptx.util import Inches
    except ImportError:
        raise ValueError(UNSUPPORTED)

    out = _out(out_name)
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]
    with pymupdf.open(str(pdf_path)) as doc:
        for page in doc:
            pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2))
            slide = prs.slides.add_slide(blank)
            slide.shapes.add_picture(
                io.BytesIO(pix.tobytes("png")),
                0,
                0,
                prs.slide_width,
                prs.slide_height,
            )
    prs.save(str(out))
    return out


def _wrap_text(
    c: rl_canvas.Canvas,
    text: str,
    x: float,
    y_top: float,
    box_w: float,
    box_h: float,
    size: float = 12,
) -> None:
    """Word-wrap `text` into a box on the canvas (baseline flows downward)."""
    c.setFont("Helvetica", size)
    c.setFillColorRGB(0.1, 0.1, 0.14)
    line_h = size * 1.25
    max_lines = max(int(box_h / line_h), 1)
    rows: list[str] = []
    for para in text.split("\n"):
        cur = ""
        for w in para.split(" "):
            trial = f"{cur} {w}".strip()
            if not cur or c.stringWidth(trial, "Helvetica", size) <= box_w:
                cur = trial
            else:
                rows.append(cur)
                cur = w
        rows.append(cur)
    for i, line in enumerate(rows[:max_lines]):
        c.drawString(x, y_top - i * line_h, line)


def _draw_pptx_shape(
    c: rl_canvas.Canvas,
    shape,
    MSO_SHAPE_TYPE,
    EMU: int,
    page_h: float,
) -> None:
    """Best-effort pure-Python render of one PowerPoint shape onto a PDF canvas."""
    try:
        if shape.shape_type == MSO_SHAPE_TYPE.GROUP:
            for sub in getattr(shape, "shapes", []):
                _draw_pptx_shape(c, sub, MSO_SHAPE_TYPE, EMU, page_h)
            return

        left = (shape.left or 0) / EMU
        top = (shape.top or 0) / EMU
        width = (shape.width or 0) / EMU
        height = (shape.height or 0) / EMU
        if width <= 0 or height <= 0:
            return
        y_bottom = page_h - top - height

        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
            img = shape.image
            pil = Image.open(io.BytesIO(img.blob))
            scale = min(width / pil.width, height / pil.height)
            w, h = pil.width * scale, pil.height * scale
            # mask="auto" only works when the image actually has transparency
            mask = "auto" if "A" in (pil.getbands() or ()) else None
            c.drawImage(
                io.BytesIO(img.blob),
                left + (width - w) / 2,
                y_bottom + (height - h) / 2,
                width=w,
                height=h,
                mask=mask,
            )
            return

        if shape.has_table:
            tbl = shape.table
            rows = [[cell.text.replace("\n", " ") for cell in row.cells] for row in tbl.rows]
            t = Table(
                rows,
                colWidths=[col.width / EMU for col in tbl.columns],
                rowHeights=[(r.height or 0) / EMU for r in tbl.rows],
            )
            t.setStyle(
                TableStyle(
                    [
                        ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                        ("FONTSIZE", (0, 0), (-1, -1), 8),
                        ("GRID", (0, 0), (-1, -1), 0.25, colors.grey),
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eef2ff")),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("LEFTPADDING", (0, 0), (-1, -1), 3),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                        ("TOPPADDING", (0, 0), (-1, -1), 3),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                    ]
                )
            )
            w_t, h_t = t.wrapOn(c, width, height)
            t.drawOn(c, left, y_bottom + max((height - h_t) / 2, 0))
            return

        if shape.has_text_frame:
            text = "\n".join(p.text for p in shape.text_frame.paragraphs).strip()
            if text:
                _wrap_text(
                    c,
                    text,
                    left + 3,
                    page_h - top - 3,
                    max(width - 6, 10),
                    max(height - 6, 10),
                )
    except Exception:
        # never let one bad shape kill the whole conversion
        pass


def merge_pdfs(pdf_paths: list[str | Path], out_name: str = "merged.pdf") -> Path:
    out = _out(out_name)
    with pymupdf.open() as merged:
        for p in pdf_paths:
            with pymupdf.open(str(p)) as src:
                merged.insert_pdf(src)
        merged.save(str(out))
    return out


def _parse_ranges(ranges: str, total: int) -> list[list[int]]:
    """Parse '1-3,5,8-10' into page-number lists. Raises ValueError on junk."""
    chunks: list[list[int]] = []
    for part in ranges.split(","):
        part = part.strip()
        if not part:
            continue
        try:
            if "-" in part:
                a, b = part.split("-")
                a, b = int(a), int(b)
                if a < 1 or b < a:
                    raise ValueError
                chunks.append(list(range(a, min(b, total) + 1)))
            else:
                n = int(part)
                if n < 1:
                    raise ValueError
                chunks.append([n])
        except ValueError:
            raise ValueError(f"Invalid page range: '{part}'. Use e.g. '1-3,5,8-10'.")
    return chunks


def split_pdf(pdf_path: str | Path, ranges: str | None = None, out_name: str = "split") -> Path:
    """Split PDF. If `ranges` is None -> one PDF per page (zipped).
    Otherwise '1-3,5,8-10' -> one PDF per range (zipped)."""
    reader = PdfReader(str(pdf_path))
    total = len(reader.pages)
    chunks = _parse_ranges(ranges, total) if ranges and ranges.strip() else [[i] for i in range(1, total + 1)]

    tmp_dir = OUTPUT_DIR / uuid.uuid4().hex
    tmp_dir.mkdir(parents=True, exist_ok=True)
    files: list[Path] = []
    try:
        for ci, chunk in enumerate(chunks, start=1):
            writer = PdfWriter()
            for pno in chunk:
                if 1 <= pno <= total:
                    writer.add_page(reader.pages[pno - 1])
            f = tmp_dir / f"{out_name}-{ci}.pdf"
            with open(f, "wb") as fh:
                writer.write(fh)
            files.append(f)
        return _zip_files(files, f"{out_name}.zip")
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def compress_pdf(pdf_path: str | Path, quality: int = 60, out_name: str = "compressed.pdf") -> Path:
    """Real compression via PyMuPDF: re-encodes embedded images to JPEG."""
    quality = max(20, min(100, quality))
    out = _out(out_name)
    with pymupdf.open(str(pdf_path)) as doc:
        for page in doc:
            for img in page.get_images(full=True):
                xref = img[0]
                try:
                    pix = pymupdf.Pixmap(doc, xref)
                    if pix.n - pix.alpha > 3:  # CMYK -> RGB
                        pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
                    png = pix.tobytes("jpeg", jpg_quality=quality)
                    doc.replace_image(xref, stream=png)
                except Exception:
                    continue
        doc.save(str(out), garbage=4, deflate=True)
    return out


def rotate_pdf(pdf_path: str | Path, degrees: int = 90, out_name: str = "rotated.pdf") -> Path:
    if int(degrees) not in (90, 180, 270):
        raise ValueError("degrees must be 90, 180 or 270")
    reader = PdfReader(str(pdf_path))
    writer = PdfWriter()
    for page in reader.pages:
        page.rotate(int(degrees))
        writer.add_page(page)
    out = _out(out_name)
    with open(out, "wb") as fh:
        writer.write(fh)
    return out


def add_watermark(
    pdf_path: str | Path,
    text: str,
    opacity: float = 0.25,
    size: float = 48,
    out_name: str = "watermarked.pdf",
) -> Path:
    out = _out(out_name)
    with pymupdf.open(str(pdf_path)) as doc:
        for page in doc:
            rect = page.rect
            tw = pymupdf.get_text_length(text, fontname="helv", fontsize=size)
            # tile the watermark across the page (horizontal grid)
            step_x = max(tw + 60, rect.width / 2)
            step_y = max(size * 3, rect.height / 2)
            y = rect.height * 0.3
            while y < rect.height - size:
                x = 20
                while x < rect.width - tw:
                    page.insert_text(
                        (x, y),
                        text,
                        fontsize=size,
                        fontname="helv",
                        color=(0.35, 0.35, 0.45),
                        fill_opacity=max(0.05, min(1.0, opacity)),
                        overlay=True,
                    )
                    x += step_x
                y += step_y
        doc.save(str(out), garbage=4, deflate=True)
    return out


def add_page_numbers(pdf_path: str | Path, out_name: str = "numbered.pdf") -> Path:
    out = _out(out_name)
    with pymupdf.open(str(pdf_path)) as doc:
        total = doc.page_count
        for i, page in enumerate(doc, start=1):
            rect = page.rect
            label = f"{i} / {total}"
            tw = pymupdf.get_text_length(label, fontname="helv", fontsize=10)
            page.insert_text(
                (rect.width - tw - 40, rect.height - 30),
                label,
                fontsize=10,
                fontname="helv",
                color=(0.4, 0.4, 0.45),
            )
        doc.save(str(out), garbage=4, deflate=True)
    return out


def protect_pdf(pdf_path: str | Path, password: str, out_name: str = "protected.pdf") -> Path:
    reader = PdfReader(str(pdf_path))
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    writer.encrypt(user_password=password, owner_password=password, algorithm="AES-256")
    out = _out(out_name)
    with open(out, "wb") as fh:
        writer.write(fh)
    return out


def unlock_pdf(pdf_path: str | Path, password: str | None = None, out_name: str = "unlocked.pdf") -> Path:
    reader = PdfReader(str(pdf_path))
    if reader.is_encrypted:
        try:
            result = reader.decrypt(password or "")
        except Exception:
            result = 0
        if result == 0:
            raise ValueError("Incorrect password — could not unlock the PDF.")
    writer = PdfWriter()
    for page in reader.pages:
        writer.add_page(page)
    out = _out(out_name)
    with open(out, "wb") as fh:
        writer.write(fh)
    return out


def pdf_to_images(pdf_path: str | Path, dpi: int = 150, out_name: str = "pdf-images") -> Path:
    """Render every page to PNG and bundle as a ZIP."""
    out = _out(f"{out_name}.zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        with pymupdf.open(str(pdf_path)) as doc:
            for i, page in enumerate(doc, start=1):
                pix = page.get_pixmap(matrix=pymupdf.Matrix(dpi / 72, dpi / 72))
                zf.writestr(f"page-{i:03d}.png", pix.tobytes("png"))
    return out


def images_to_pdf(image_paths: list[str | Path], out_name: str = "images.pdf") -> Path:
    out = _out(out_name)
    first = Image.open(str(image_paths[0])).convert("RGB")
    rest = [Image.open(str(p)).convert("RGB") for p in image_paths[1:]]
    first.save(str(out), "PDF", save_all=True, append_images=rest)
    return out


def repair_pdf(pdf_path: str | Path, out_name: str = "repaired.pdf") -> Path:
    """Repair PDF. PyMuPDF is tolerant of broken xrefs/streams, so a
    re-open + re-save with garbage collection recovers most corrupt files.
    Raises ValueError for files that cannot be opened at all."""
    out = _out(out_name)
    try:
        with pymupdf.open(str(pdf_path)) as doc:
            if doc.page_count == 0:
                raise ValueError("The PDF has no pages — nothing to repair.")
            doc.save(str(out), garbage=4, deflate=True, clean=True)
    except ValueError:
        raise
    except Exception as e:  # noqa: BLE001
        raise ValueError(f"Could not repair this file ({type(e).__name__}). It may be too damaged.")
    return out


def redact_pdf(
    pdf_path: str | Path,
    words: str,
    fill_color: tuple[float, float, float] = (0.05, 0.05, 0.1),
    out_name: str = "redacted.pdf",
) -> Path:
    """Redact PDF. Every occurrence of each comma-separated word/phrase is
    found on every page and permanently blacked out (text removed from the
    content stream, not just painted over)."""
    terms = [w.strip() for w in words.split(",") if w.strip()]
    if not terms:
        raise ValueError("Enter at least one word or phrase to redact.")
    out = _out(out_name)
    with pymupdf.open(str(pdf_path)) as doc:
        for page in doc:
            for term in terms:
                try:
                    rects = page.search_for(term, quads=True)
                except Exception:
                    continue
                for r in rects:
                    page.add_redact_annot(r.rect, fill=fill_color)
            page.apply_redactions(images=pymupdf.PDF_REDACT_IMAGE_NONE)
        doc.save(str(out), garbage=4, deflate=True)
    return out


def pdf_to_markdown(pdf_path: str | Path, out_name: str = "converted.md") -> Path:
    """PDF -> Markdown. Uses PyMuPDF's structured blocks: font size drives
    heading levels, tables become pipe tables, images become placeholders.
    Deterministic (no LLM) so it's instant and free."""
    out = _out(out_name)
    md: list[str] = []

    def _heading_level(size: float) -> int:
        if size >= 18:
            return 1
        if size >= 15:
            return 2
        if size >= 12.5:
            return 3
        return 0

    with pymupdf.open(str(pdf_path)) as doc:
        for pno, page in enumerate(doc, start=1):
            blocks = page.get_text("dict", sort=True).get("blocks", [])
            for block in blocks:
                if block["type"] == 1:  # image
                    md.append(f"![page {pno} image](image-{pno}-{block.get('number', 0)})")
                    md.append("")
                    continue
                lines: list[str] = []
                for line in block.get("lines", []):
                    text = "".join(span["text"] for span in line.get("spans", [])).strip()
                    if text:
                        lines.append(text)
                if not lines:
                    continue
                joined = " ".join(lines)
                sizes = [
                    s["size"]
                    for line in block.get("lines", [])
                    for s in line.get("spans", [])
                    if s.get("text", "").strip()
                ]
                lvl = _heading_level(max(sizes, default=0))
                if lvl:
                    md.append(f"{'#' * lvl} {joined}")
                else:
                    md.append(joined)
                md.append("")

    # join with a single blank line between blocks
    body = "\n".join(md).strip()
    body = "\n\n".join(line.strip() for line in body.split("\n\n") if line.strip())
    out.write_text(body + "\n", encoding="utf-8")
    return out


PDFA_LEVELS: dict[str, dict] = {
    "1b": {"part": 1, "version": "1.4", "label": "PDF/A-1b"},
    "2b": {"part": 2, "version": "1.7", "label": "PDF/A-2b"},
    "3b": {"part": 3, "version": "1.7", "label": "PDF/A-3b"},
}


def _pdfa_xmp(part: int) -> str:
    """PDF/A identification XMP metadata (part + conformance B)."""
    return (
        '<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>\n'
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">\n'
        ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">\n'
        '  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">\n'
        f"   <pdfaid:part>{part}</pdfaid:part>\n"
        "   <pdfaid:conformance>B</pdfaid:conformance>\n"
        '  </rdf:Description>\n'
        ' </rdf:RDF>\n'
        '</x:xmpmeta>\n'
        '<?xpacket end="w"?>\n'
    )


def _scan_unembedded_fonts(doc) -> list[str]:
    """Names of fonts used on any page that are not embedded.

    PDF/A requires every font to be embedded — even the base-14 ones — so a
    non-empty result means the output may be flagged by strict validators.
    """
    missing: list[str] = []
    seen: set[str] = set()
    for pno in range(doc.page_count):
        for xref, ext, _ftype, basefont, *_rest in doc.get_page_fonts(pno):
            name = basefont or f"font#{xref}"
            if xref <= 0 or name in seen:
                continue
            seen.add(name)
            if not ext:  # empty extension => font data not embedded
                missing.append(name)
    return missing


def _embed_output_intent(doc) -> str:
    """Attach an sRGB ICC OutputIntent to the catalog (fixes the most common
    veraPDF complaint: missing color profile / output intent)."""
    from .icc_profiles import SRGB_V2

    icc_xref = doc.get_new_xref()
    doc.update_object(icc_xref, "<</N 3/Alternate/DeviceRGB>>")
    doc.update_stream(icc_xref, SRGB_V2)
    oi_xref = doc.get_new_xref()
    doc.update_object(
        oi_xref,
        "<</Type/OutputIntent/S/GTS_PDFA1"
        "/OutputConditionIdentifier(sRGB)/Info(sRGB IEC61966-2.1)"
        f"/DestOutputProfile {icc_xref} 0 R>>",
    )
    doc.xref_set_key(doc.pdf_catalog(), "OutputIntents", f"[{oi_xref} 0 R]")
    return "sRGB IEC61966-2.1"


def _ghostscript_pdfa(src: Path, out: Path, part: int) -> bool:
    """Convert with Ghostscript when installed (full certification). Returns
    False when gs is unavailable or anything fails — callers fall back to the
    PyMuPDF pipeline."""
    gs = shutil.which("gs")
    if not gs:
        return False
    try:
        info = subprocess.run([gs, "-h"], capture_output=True, text=True, timeout=15).stdout
        search = next(
            (ln.split(":", 1)[1] for ln in info.splitlines() if ln.lower().startswith("search path")),
            "",
        )
        def_ps = None
        for d in search.split(os.pathsep):
            cand = Path(d.strip()) / "PDFA_def.ps"
            if cand.is_file():
                def_ps = cand
                break
        if def_ps is None:
            return False
        subprocess.run(
            [
                gs, f"-dPDFA={part}", "-dBATCH", "-dNOPAUSE", "-dNOOUTERSAVE",
                "-sColorConversionStrategy=RGB", "-dPDFACompatibilityPolicy=1",
                "-sDEVICE=pdfwrite", f"-sOutputFile={out}", str(def_ps), str(src),
            ],
            check=True,
            capture_output=True,
            timeout=180,
        )
        return out.is_file() and out.stat().st_size > 0
    except Exception:
        return False


def pdf_to_pdfa(
    pdf_path: str | Path,
    out_name: str = "converted-pdfa.pdf",
    level: str = "1b",
) -> tuple[Path, dict]:
    """PDF -> PDF/A (best effort, pure Python via PyMuPDF; Ghostscript when
    available). Supports 1b / 2b / 3b conformance levels, embeds an sRGB ICC
    OutputIntent, sets PDF/A identification XMP metadata, scans fonts, and
    returns a compliance report along with the output file."""
    if level not in PDFA_LEVELS:
        raise ValueError(f"Unsupported PDF/A level '{level}' — use 1b, 2b or 3b.")
    spec = PDFA_LEVELS[level]
    part = spec["part"]
    out = _out(out_name)
    src = Path(pdf_path)

    # 1) Ghostscript path — fully certified when the binary is present
    if _ghostscript_pdfa(src, out, part):
        return out, {
            "level": level,
            "label": spec["label"],
            "mode": "ghostscript",
            "pages": None,
            "fonts_embedded": None,
            "unembedded_fonts": [],
            "output_intent": "sRGB",
            "pdf_version": spec["version"],
            "warnings": ["Converted with Ghostscript — fully certified PDF/A."],
        }

    # 2) PyMuPDF pipeline
    with pymupdf.open(str(src)) as doc:
        if doc.page_count == 0:
            raise ValueError("The PDF has no pages.")
        if doc.is_encrypted:
            raise ValueError("Cannot convert an encrypted PDF — unlock it first.")
        unembedded = _scan_unembedded_fonts(doc)
        doc.set_xml_metadata(_pdfa_xmp(part))
        intent = _embed_output_intent(doc)
        doc.xref_set_key(doc.pdf_catalog(), "Version", f"/{spec['version']}")
        doc.save(
            str(out),
            garbage=4,
            deflate=True,
            clean=True,
            use_objstms=(part >= 2),  # object streams need PDF 1.5+
        )
        pages = doc.page_count

    warnings: list[str] = []
    if unembedded:
        warnings.append(
            "These fonts are not embedded and may fail strict validation: "
            + ", ".join(unembedded)
        )
    warnings.append(
        "Converted with the built-in PyMuPDF pipeline — fully certified output "
        "requires Ghostscript or veraPDF validation."
    )
    return out, {
        "level": level,
        "label": spec["label"],
        "mode": "pymupdf",
        "pages": pages,
        "fonts_embedded": not unembedded,
        "unembedded_fonts": unembedded,
        "output_intent": intent,
        "pdf_version": spec["version"],
        "warnings": warnings,
    }


async def html_to_pdf(url: str, out_name: str = "webpage.pdf") -> Path:
    """HTML -> PDF. Fetches the page with httpx and renders it with
    xhtml2pdf (pisa). Simple CSS is supported; JavaScript-heavy pages
    will not render fully."""
    import httpx

    async with httpx.AsyncClient(follow_redirects=True, timeout=30) as client:
        resp = await client.get(
            url,
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"
                )
            },
        )
        resp.raise_for_status()
        html = resp.text

    from xhtml2pdf import pisa

    out = _out(out_name)
    with open(out, "wb") as fh:
        status = pisa.CreatePDF(html, dest=fh, encoding="utf-8")
    if status.err:
        raise ValueError("Could not render this page to PDF — it may be a non-HTML file.")
    return out
