"""Document conversion service — every tool in one place.

All functions return the absolute path of a produced file inside OUTPUT_DIR.
"""
from __future__ import annotations

import asyncio
import base64
import io
import os
import re
import shutil
import subprocess
import tempfile
import uuid
import zipfile
from pathlib import Path
from typing import Iterable
from urllib.parse import urljoin, urlparse

import pymupdf
import pdfplumber
from docx import Document as DocxDocument
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor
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


def _find_soffice() -> str | None:
    """Locate LibreOffice's soffice binary on PATH or common Windows install
    paths. Returns the executable path or None."""
    found = shutil.which("libreoffice") or shutil.which("soffice")
    if found:
        return found
    candidates = [
        Path("C:/Program Files/LibreOffice/program/soffice.exe"),
        Path("C:/Program Files (x86)/LibreOffice/program/soffice.exe"),
        Path(os.environ.get("PROGRAMFILES", ""), "LibreOffice/program/soffice.exe"),
        Path(os.environ.get("PROGRAMFILES(X86)", ""), "LibreOffice/program/soffice.exe"),
    ]
    for cand in candidates:
        if cand.is_file():
            return str(cand)
    return None


def _soffice_convert(src: str | Path, target_fmt: str, out: Path) -> Path:
    """Convert a document with LibreOffice headless. Uses a scratch dir so the
    produced file never collides with an existing output path."""
    soffice = _find_soffice()
    if not soffice:
        raise ValueError(UNSUPPORTED)
    scratch = OUTPUT_DIR / uuid.uuid4().hex
    scratch.mkdir(parents=True, exist_ok=True)
    try:
        subprocess.run(
            [soffice, "--headless", "--convert-to", target_fmt, "--outdir", str(scratch), str(src)],
            check=True,
            capture_output=True,
            timeout=180,
        )
        produced = next(scratch.glob(f"{Path(src).stem}.*"), None)
        if produced is None or not produced.exists() or produced.stat().st_size == 0:
            raise ValueError(UNSUPPORTED)
        return produced.rename(out)
    except subprocess.TimeoutExpired:
        raise ValueError("Conversion timed out — the document may be too complex.")
    except subprocess.CalledProcessError as e:
        raise ValueError(f"LibreOffice could not process this file: {e.stderr[:200]}")
    finally:
        shutil.rmtree(scratch, ignore_errors=True)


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
# Marker helper — ML-based PDF → markdown extraction
# --------------------------------------------------------------------------
def _marker_to_markdown(pdf_path: str) -> str | None:
    """Use marker-pdf to extract structured markdown from a PDF.
    Returns the markdown string or None on failure."""
    import subprocess, tempfile, shutil, glob
    marker_bin = shutil.which("marker_single")
    if not marker_bin:
        return None
    tmpdir = tempfile.mkdtemp(prefix="marker_")
    try:
        subprocess.run(
            [marker_bin, pdf_path, "--disable_ocr", "--output_format", "markdown",
             "--output_dir", tmpdir],
            check=True, capture_output=True, timeout=300,
        )
        md_files = glob.glob(os.path.join(tmpdir, "**", "*.md"), recursive=True)
        if md_files:
            return Path(md_files[0]).read_text(encoding="utf-8")
    except Exception:
        pass
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
    return None


# --------------------------------------------------------------------------
# DOCX post-processing — fix common pdf2docx issues
# --------------------------------------------------------------------------
def _postprocess_docx(docx_path: str | Path) -> None:
    """Fix common formatting issues in converted DOCX files.
    Does NOT touch tables (merged-cell tables break when modified via python-docx)."""
    from docx import Document as _Doc
    doc = _Doc(str(docx_path))
    changed = False

    # Fix tab-separated merged text — replace \t with space to preserve spacing
    for para in doc.paragraphs:
        if "\t" in para.text:
            para.text = para.text.replace("\t", " ")
            changed = True

    # Remove excessive empty paragraphs (keep at most 1 between sections)
    empty_count = 0
    for i in range(len(doc.paragraphs) - 1, -1, -1):
        if not doc.paragraphs[i].text.strip():
            empty_count += 1
            if empty_count > 1:
                p = doc.paragraphs[i]
                p._element.getparent().remove(p._element)
                changed = True
        else:
            empty_count = 0

    # Fix paragraph spacing for better readability
    for para in doc.paragraphs:
        if para.text.strip():
            pf = para.paragraph_format
            if pf.space_before is None or pf.space_before.pt > 12:
                pf.space_before = Pt(2)
                changed = True
            if pf.space_after is None or pf.space_after.pt > 12:
                pf.space_after = Pt(4)
                changed = True

    if changed:
        doc.save(str(docx_path))


# --------------------------------------------------------------------------
# Conversions
# --------------------------------------------------------------------------
def pdf_to_word(pdf_path: str | Path, out_name: str = "converted.docx") -> Path:
    """PDF -> DOCX. Uses LibreOffice for best quality, then pdf2docx,
    Docling + pandoc, image-based, and pure-Python fallback."""
    import logging
    _log = logging.getLogger(__name__)
    out = _out(out_name)

    # --- 1. LibreOffice (best quality conversion) ---
    try:
        _log.warning("[pdf_to_word] Trying LibreOffice conversion")
        
        lo_paths = [
            r"C:\Program Files\LibreOffice\program\soffice.exe",
            r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
            "/usr/bin/libreoffice",
            "/usr/bin/soffice",
            "/opt/libreoffice/program/soffice",
        ]
        soffice = None
        for p in lo_paths:
            if os.path.exists(p):
                soffice = p
                break
        if not soffice:
            soffice = shutil.which("soffice") or shutil.which("libreoffice")
        
        if soffice:
            tmp_dir = tempfile.mkdtemp()
            try:
                # Convert PDF to DOCX using LibreOffice
                cmd = [soffice, "--headless", "--convert-to", "docx", 
                       "--outdir", tmp_dir, str(pdf_path)]
                result = subprocess.run(cmd, capture_output=True, timeout=120)
                if result.returncode == 0:
                    # Find the output file
                    pdf_name = Path(pdf_path).stem
                    lo_out = Path(tmp_dir) / f"{pdf_name}.docx"
                    if lo_out.exists() and lo_out.stat().st_size > 0:
                        shutil.move(str(lo_out), str(out))
                        _log.warning("[pdf_to_word] USED: LibreOffice → %s (%d bytes)", out, out.stat().st_size)
                        return out
            except Exception as exc:
                _log.warning("[pdf_to_word] LibreOffice conversion failed: %s", exc)
            finally:
                shutil.rmtree(tmp_dir, ignore_errors=True)
    except Exception as exc:
        _log.warning("[pdf_to_word] LibreOffice FAILED: %s", exc)

    # --- 2. pdf2docx (best layout reconstruction for DOCX) ---
    try:
        from pdf2docx import Converter as _Pdf2DocxConverter
        cv = _Pdf2DocxConverter(str(pdf_path))
        # Pass layout preservation options for better formatting
        cv.convert(str(out), start=0, end=None)
        cv.close()
        if out.exists() and out.stat().st_size > 0:
            try:
                _postprocess_docx(str(out))
            except Exception:
                pass
            _log.warning("[pdf_to_word] USED: pdf2docx → %s (%d bytes)", out, out.stat().st_size)
            return out
    except Exception as exc:
        _log.warning("[pdf_to_word] pdf2docx FAILED: %s", exc)

    # --- 2. Docling + pandoc (ML-based fallback) ---
    try:
        _log.warning("[pdf_to_word] Trying docling → pandoc pipeline")
        from docling.document_converter import DocumentConverter as _DoclingConverter
        _conv = _DoclingConverter()
        _result = _conv.convert(str(pdf_path))
        _md = _result.document.export_to_markdown()
        if _md and _md.strip():
            import pypandoc
            tmp_md = tempfile.NamedTemporaryFile(suffix='.md', delete=False, mode='w', encoding='utf-8')
            tmp_md.write(_md)
            tmp_md.close()
            try:
                pypandoc.convert_file(tmp_md.name, 'docx', outputfile=str(out))
                if out.exists() and out.stat().st_size > 0:
                    _log.warning("[pdf_to_word] USED: docling+pandoc → %s (%d bytes)", out, out.stat().st_size)
                    return out
            finally:
                os.unlink(tmp_md.name)
    except Exception as exc:
        _log.warning("[pdf_to_word] docling FAILED: %s", exc)

    # --- 3. Marker + pandoc (ML-based fallback 2) ---
    try:
        _log.warning("[pdf_to_word] Trying marker → pandoc pipeline")
        _md = _marker_to_markdown(str(pdf_path))
        if _md and _md.strip():
            import pypandoc
            tmp_md = tempfile.NamedTemporaryFile(suffix='.md', delete=False, mode='w', encoding='utf-8')
            tmp_md.write(_md)
            tmp_md.close()
            try:
                pypandoc.convert_file(tmp_md.name, 'docx', outputfile=str(out))
                if out.exists() and out.stat().st_size > 0:
                    _log.warning("[pdf_to_word] USED: marker+pandoc → %s (%d bytes)", out, out.stat().st_size)
                    return out
            finally:
                os.unlink(tmp_md.name)
    except Exception as exc:
        _log.warning("[pdf_to_word] marker+pandoc FAILED: %s", exc)

    # --- 5. Image-based conversion (each page as image in DOCX) ---
    try:
        _log.warning("[pdf_to_word] Trying image-based conversion")
        doc = DocxDocument()
        try:
            doc.styles["Normal"].font.name = "Calibri"
            doc.styles["Normal"].font.size = Pt(11)
            for section in doc.sections:
                section.top_margin = Pt(36)
                section.bottom_margin = Pt(36)
                section.left_margin = Pt(36)
                section.right_margin = Pt(36)
        except Exception:
            pass

        with pymupdf.open(str(pdf_path)) as fdoc:
            for pno in range(len(fdoc)):
                page = fdoc[pno]
                # Render page as high-quality image
                mat = pymupdf.Matrix(2, 2)  # 2x zoom for better quality
                pix = page.get_pixmap(matrix=mat)
                img_data = pix.tobytes("png")
                img_stream = io.BytesIO(img_data)
                
                # Get page dimensions
                rect = page.rect
                # Convert to inches (72 points = 1 inch)
                width_in = min(rect.width / 72, 6.5)  # Max 6.5 inches for Word
                height_in = rect.height / 72 * (width_in / (rect.width / 72))
                
                # Add image to document
                doc.add_picture(img_stream, width=Inches(width_in))
                doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
                
                # Add page break except for last page
                if pno < len(fdoc) - 1:
                    doc.add_page_break()
        
        if doc.paragraphs:
            doc.save(str(out))
            if out.exists() and out.stat().st_size > 0:
                _log.warning("[pdf_to_word] USED: image-based → %s (%d bytes)", out, out.stat().st_size)
                return out
    except Exception as exc:
        _log.warning("[pdf_to_word] image-based FAILED: %s", exc)

    # --- 6. Pure-Python fallback (PyMuPDF + pdfplumber) ---
    _log.warning("[pdf_to_word] USING: pure-Python fallback")
    doc = DocxDocument()

    try:
        doc.styles["Normal"].font.name = "Calibri"
        doc.styles["Normal"].font.size = Pt(11)
        # Set better default margins (1 inch = 72 points)
        for section in doc.sections:
            section.top_margin = Pt(72)
            section.bottom_margin = Pt(72)
            section.left_margin = Pt(72)
            section.right_margin = Pt(72)
    except Exception:
        pass

    with pymupdf.open(str(pdf_path)) as fdoc:
        with pdfplumber.open(str(pdf_path)) as pdf:
            for pno in range(len(pdf.pages)):
                page = pdf.pages[pno]
                fpage = fdoc[pno]

                table_bboxes: list[tuple[float, float, float, float]] = []
                try:
                    detected = page.find_tables()
                    table_list = detected if isinstance(detected, list) else detected.tables
                    for tbl in table_list:
                        rows_data = tbl.extract()
                        rows = [[(c or "").replace("\n", " ").strip() for c in row]
                                for row in rows_data]
                        rows = [r for r in rows if any(c for c in r)]
                        if not rows:
                            continue
                        ncols = max(len(r) for r in rows)
                        t = doc.add_table(rows=len(rows), cols=ncols)
                        t.style = "Table Grid"
                        # Set column widths based on table bbox
                        tbl_width = tbl.bbox[2] - tbl.bbox[0]
                        col_width = tbl_width / ncols if ncols > 0 else Inches(1)
                        for ri, row in enumerate(rows):
                            for ci, cell in enumerate(row):
                                if ci < ncols:
                                    cell_obj = t.rows[ri].cells[ci]
                                    cell_obj.text = cell
                                    # Set column width
                                    cell_obj.width = Inches(col_width / 72)
                        doc.add_paragraph()
                        table_bboxes.append(tbl.bbox)
                except Exception:
                    pass

                try:
                    blocks = fpage.get_text("dict", sort=True).get("blocks", [])
                except Exception:
                    blocks = []

                for block in blocks:
                    btype = block.get("type", 0)

                    if btype == 1:
                        try:
                            img_data = block.get("image")
                            if img_data and isinstance(img_data, bytes) and len(img_data) > 100:
                                bbox = block["bbox"]
                                w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
                                if w > 30 and h > 30:
                                    width_in = min(w / 72, 6.5)
                                    stream = io.BytesIO(img_data)
                                    pil = Image.open(stream)
                                    if pil.width > 20 and pil.height > 20:
                                        doc.add_picture(io.BytesIO(img_data),
                                                        width=Inches(width_in))
                                        doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
                        except Exception:
                            pass
                        continue

                    if btype != 0:
                        continue

                    bx0, by0, bx1, by1 = block["bbox"]
                    if any(
                        bx0 >= tb[0] - 5 and by0 >= tb[1] - 5
                        and bx1 <= tb[2] + 5 and by1 <= tb[3] + 5
                        for tb in table_bboxes
                    ):
                        continue

                    for line in block.get("lines", []):
                        spans = line.get("spans", [])
                        if not spans:
                            continue
                        line_text = "".join(s["text"] for s in spans)
                        if not line_text.strip():
                            continue
                        max_size = max(s.get("size", 10) for s in spans)
                        is_bold = any(
                            "Bold" in s.get("font", "") or "bold" in s.get("font", "")
                            for s in spans
                        )
                        p = doc.add_paragraph()
                        # Set line spacing
                        p.paragraph_format.line_spacing = 1.15
                        for s in spans:
                            text = s["text"]
                            if not text:
                                continue
                            run = p.add_run(text)
                            run.font.size = Pt(s.get("size", 10))
                            fn = s.get("font", "")
                            if "Bold" in fn or "bold" in fn:
                                run.bold = True
                            if "Italic" in fn or "italic" in fn or "Oblique" in fn:
                                run.italic = True
                            clr = s.get("color", 0)
                            if clr and clr != 0:
                                r = (clr >> 16) & 0xFF
                                g = (clr >> 8) & 0xFF
                                b = clr & 0xFF
                                try:
                                    run.font.color.rgb = RGBColor(r, g, b)
                                except Exception:
                                    pass
                            base_fn = fn.split(",")[0].split("+")[-1] if fn else ""
                            if base_fn:
                                try:
                                    run.font.name = base_fn
                                except Exception:
                                    pass
                        # Apply heading styles based on font size and weight
                        if max_size >= 20:
                            p.style = doc.styles["Heading 1"]
                        elif max_size >= 15 and is_bold:
                            p.style = doc.styles["Heading 2"]
                        elif max_size >= 13 and is_bold:
                            p.style = doc.styles["Heading 3"]

    doc.save(str(out))
    return out


def pdf_to_excel(pdf_path: str | Path, out_name: str = "converted.xlsx") -> Path:
    """PDF -> XLSX. Uses both pdfplumber table detection AND PyMuPDF structured
    text extraction to capture as much content as possible."""
    wb = Workbook()
    wb.remove(wb.active)
    out = _out(out_name)

    with pdfplumber.open(str(pdf_path)) as pdf:
        with pymupdf.open(str(pdf_path)) as fdoc:
            for pno, page in enumerate(pdf.pages, start=1):
                # 1) Extract tables via pdfplumber (best for grid data)
                tables = page.extract_tables() or []
                extracted_cells: set[tuple[int, int]] = set()
                has_content = False

                if tables:
                    for ti, table in enumerate(tables):
                        rows = [[(c or "").replace("\n", " ") for c in row] for row in table]
                        rows = [r for r in rows if any(c.strip() for c in r)]
                        if not rows:
                            continue
                        ws = wb.create_sheet(title=f"Page{pno}-T{ti + 1}"[:31])
                        for row in rows:
                            ws.append(row)
                        has_content = True

                # 2) Use PyMuPDF for structured text extraction — catches
                #    everything pdfplumber misses (multi-column, text boxes, etc.)
                fpage = fdoc[pno - 1]
                text_dict = fpage.get_text("dict", sort=True)
                blocks = text_dict.get("blocks", [])

                # Collect text spans with positions for column detection
                spans_data: list[dict] = []
                for block in blocks:
                    if block.get("type") != 0:  # skip image blocks
                        continue
                    for line in block.get("lines", []):
                        for span in line.get("spans", []):
                            txt = span.get("text", "").strip()
                            if txt:
                                spans_data.append({
                                    "text": txt,
                                    "x0": span["bbox"][0],
                                    "y": span["bbox"][1],
                                    "size": span.get("size", 10),
                                    "font": span.get("font", ""),
                                })

                if not spans_data:
                    continue

                # Group spans into rows by Y-proximity (within 3pt)
                spans_data.sort(key=lambda s: (s["y"], s["x0"]))
                row_groups: list[list[dict]] = []
                current_row: list[dict] = [spans_data[0]]
                for s in spans_data[1:]:
                    if abs(s["y"] - current_row[-1]["y"]) < 4:
                        current_row.append(s)
                    else:
                        row_groups.append(sorted(current_row, key=lambda x: x["x0"]))
                        current_row = [s]
                row_groups.append(sorted(current_row, key=lambda x: x["x0"]))

                if not row_groups:
                    continue

                # Detect columns by finding common X-start positions
                x_positions = sorted(set(round(s["x0"], -1) for s in spans_data))
                # Merge nearby X positions (within 15pt)
                col_starts: list[float] = []
                for xp in x_positions:
                    if not col_starts or xp - col_starts[-1] > 15:
                        col_starts.append(xp)
                    else:
                        # merge: keep average
                        col_starts[-1] = (col_starts[-1] + xp) / 2

                ncols = max(len(col_starts), 1)

                # Build a grid: map each span to nearest column
                text_rows: list[list[str]] = []
                for rg in row_groups:
                    cells = [""] * ncols
                    for s in rg:
                        # find nearest column
                        best_col = 0
                        best_dist = float("inf")
                        for ci, cx in enumerate(col_starts):
                            d = abs(s["x0"] - cx)
                            if d < best_dist:
                                best_dist = d
                                best_col = ci
                        if cells[best_col]:
                            cells[best_col] += " " + s["text"]
                        else:
                            cells[best_col] = s["text"]
                    # skip completely empty rows
                    if any(c.strip() for c in cells):
                        text_rows.append(cells)

                if text_rows:
                    title = f"Page{pno}"[:31]
                    # If tables were already added, use a different sheet name
                    if has_content:
                        title = f"Page{pno}-Text"[:31]
                    # Check if sheet name already exists
                    existing = [ws.title for ws in wb.worksheets]
                    if title in existing:
                        title = (title + "-2")[:31]
                    ws = wb.create_sheet(title=title)
                    for row in text_rows:
                        ws.append(row)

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

    def _get_run_color(run) -> colors.Color | None:
        """Extract font color from a docx run (handles theme and direct colors)."""
        try:
            rpr = run._element.find(".//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}rPr")
            if rpr is None:
                return None
            color_el = rpr.find("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}color")
            if color_el is not None:
                val = color_el.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val")
                if val and val.lower() != "auto":
                    try:
                        return colors.HexColor(f"#{val}")
                    except Exception:
                        pass
            # Check highlight color as fallback
            highlight = rpr.find("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}highlight")
            if highlight is not None:
                val = highlight.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val", "")
                hl_map = {"yellow": colors.yellow, "red": colors.red, "green": colors.green,
                          "blue": colors.blue, "lightGray": colors.Color(0.75, 0.75, 0.75),
                          "darkGray": colors.Color(0.25, 0.25, 0.25)}
                if val.lower() in hl_map:
                    return hl_map[val.lower()]
        except Exception:
            pass
        return None

    def _get_run_italic(run) -> bool:
        try:
            rpr = run._element.find(".//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}rPr")
            if rpr is not None:
                it = rpr.find("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}i")
                if it is not None:
                    val = it.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}val", "true")
                    return val.lower() != "false"
        except Exception:
            pass
        return False

    def _get_run_font_name(run) -> str | None:
        """Get the explicit font name for a run, if set."""
        try:
            rpr = run._element.find(".//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}rPr")
            if rpr is not None:
                rfonts = rpr.find("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}rFonts")
                if rfonts is not None:
                    # Prefer ascii font name
                    name = (rfonts.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}ascii")
                             or rfonts.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}hAnsi")
                             or rfonts.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}cs"))
                    if name:
                        return name
        except Exception:
            pass
        return None

    def _run_font(run_bold: bool, run_italic: bool) -> str:
        """Map bold/italic to a Helvetica variant (ReportLab always has these)."""
        if run_bold and run_italic:
            return "Helvetica-BoldOblique"
        if run_bold:
            return "Helvetica-Bold"
        if run_italic:
            return "Helvetica-Oblique"
        return "Helvetica"

    def _draw_paragraph(p):
        nonlocal y
        text = p.text.strip()
        if not text:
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
        line_h = size * 1.3

        # Build rich-text segments: list of (text, font, color)
        segments: list[tuple[str, str, colors.Color | None]] = []
        for run in p.runs:
            run_text = run.text
            if not run_text.strip():
                continue
            run_bold = run.bold or bold
            run_italic = _get_run_italic(run)
            run_font = _run_font(run_bold, run_italic)
            run_color = _get_run_color(run)
            segments.append((run_text, run_font, run_color))

        if not segments:
            # Fallback: plain text
            segments = [(text, font, None)]

        # Wrap each segment's text into lines that fit within box_w
        # Each entry: (line_text, font, color)
        wrapped_lines: list[list[tuple[str, str, colors.Color | None]]] = []
        current_line: list[tuple[str, str, colors.Color | None]] = []
        current_width = 0.0

        for seg_text, seg_font, seg_color in segments:
            for word in seg_text.replace("\n", " \n ").split(" "):
                if word == "\n":
                    wrapped_lines.append(current_line)
                    current_line = []
                    current_width = 0.0
                    continue
                word_w = c.stringWidth(word, seg_font, size)
                space_w = c.stringWidth(" ", seg_font, size)
                if current_line and current_width + space_w + word_w > box_w:
                    wrapped_lines.append(current_line)
                    current_line = []
                    current_width = 0.0
                if current_line:
                    current_line.append((" ", seg_font, seg_color))
                    current_width += space_w
                current_line.append((word, seg_font, seg_color))
                current_width += word_w
        if current_line:
            wrapped_lines.append(current_line)

        if not wrapped_lines:
            wrapped_lines = [[("", font, None)]]

        _ensure(len(wrapped_lines) * line_h)
        for line_segs in wrapped_lines:
            if not line_segs:
                continue
            # Calculate total line width for alignment
            line_text_full = "".join(t for t, _, _ in line_segs)
            # Use first segment's font for alignment calculation
            primary_font = line_segs[0][1]
            line_w = c.stringWidth(line_text_full, primary_font, size)
            x = MARGIN
            if align == WD_ALIGN_PARAGRAPH.CENTER:
                x = MARGIN + (box_w - line_w) / 2
            elif align == WD_ALIGN_PARAGRAPH.RIGHT:
                x = pw - MARGIN - line_w
            # Draw each segment with its own font and color
            for seg_text, seg_font, seg_color in line_segs:
                if seg_color:
                    c.setFillColor(seg_color)
                else:
                    c.setFillColor(colors.black)
                c.setFont(seg_font, size)
                c.drawString(x, y, seg_text)
                x += c.stringWidth(seg_text, seg_font, size)
            y -= line_h
        c.setFillColor(colors.black)  # reset to black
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
    """DOCX -> PDF. Tries LibreOffice (pixel-perfect layout), then MS Word
    (docx2pdf), then a pure-Python renderer so it works everywhere."""
    out = _out(out_name)
    src = str(docx_path)
    soffice = _find_soffice()
    if soffice:
        try:
            return _soffice_convert(src, "pdf", out)
        except Exception:
            pass  # fall through to docx2pdf / pure renderer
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
    """XLSX -> PDF. Prefers LibreOffice (pixel-perfect layout, real fonts,
    column widths, print settings); falls back to a pure-Python
    openpyxl + reportlab renderer when no office suite is available."""
    from openpyxl import load_workbook

    src = str(xlsx_path)
    out = _out(out_name)
    if _find_soffice():
        try:
            return _soffice_convert(src, "pdf", out)
        except Exception:
            pass  # fall through to pure-Python renderer

    wb = load_workbook(str(xlsx_path), data_only=True)
    out = _out(out_name)
    page_w, page_h = landscape(A4)
    MARGIN_X = 15 * mm
    MARGIN_Y = 15 * mm
    HEADER_H = 25  # points reserved for sheet title
    ROW_PAD = 4  # padding between rows
    MAX_COL_W = 180  # cap individual column width in points
    MIN_COL_W = 30
    CHAR_W = 5.5  # approximate width per character at 8pt

    def _auto_col_widths(data: list[list[str]], max_w: float) -> list[float]:
        """Estimate column widths from content, capped to max_w."""
        ncols = max(len(r) for r in data) if data else 1
        col_max = [0.0] * ncols
        for row in data:
            for ci, cell in enumerate(row):
                if ci < ncols:
                    col_max[ci] = max(col_max[ci], len(str(cell)) * CHAR_W + 10)
        total = sum(col_max)
        available = max_w - 2 * MARGIN_X
        if total > available and total > 0:
            scale = available / total
            col_max = [max(c * scale, MIN_COL_W) for c in col_max]
        else:
            col_max = [min(c, MAX_COL_W) for c in col_max]
        return col_max

    def _draw_page(c, data: list[list[str]], col_widths: list[float],
                   title: str, is_first: bool):
        """Draw a chunk of rows onto the current page."""
        y = page_h - MARGIN_Y
        # Title
        c.setFont("Helvetica-Bold", 12)
        c.setFillColor(colors.HexColor("#1e293b"))
        suffix = " (cont.)" if not is_first else ""
        c.drawString(MARGIN_X, y, f"{title}{suffix}")
        y -= 14
        if not data:
            return
        ncols = max(len(r) for r in data)
        # Build reportlab Table
        table_data = [r + [""] * (ncols - len(r)) for r in data]
        tbl = Table(table_data, colWidths=col_widths[:ncols], repeatRows=1)
        style_cmds = [
            ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#4f46e5")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#cbd5e1")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]
        # Alternate row shading
        for ri in range(1, len(table_data)):
            if ri % 2 == 0:
                style_cmds.append(("BACKGROUND", (0, ri), (-1, ri),
                                   colors.HexColor("#f1f5f9")))
        tbl.setStyle(TableStyle(style_cmds))
        avail_h = y - MARGIN_Y
        w, h = tbl.wrapOn(c, page_w - 2 * MARGIN_X, avail_h)
        tbl.drawOn(c, MARGIN_X, y - h)

    c = rl_canvas.Canvas(str(out), pagesize=(page_w, page_h))
    for ws in wb.worksheets:
        rows = list(ws.iter_rows(values_only=True))
        rows = [r for r in rows if any(v is not None for v in r)]
        if not rows:
            continue
        str_rows = [[str(cell).replace("\n", " ") if cell is not None else "" for cell in r]
                    for r in rows]
        col_widths = _auto_col_widths(str_rows, page_w)

        # Paginate: estimate how many rows fit per page
        usable_h = page_h - 2 * MARGIN_Y - HEADER_H - 14
        est_row_h = 14  # approximate points per row at 8pt font
        rows_per_page = max(1, int(usable_h / est_row_h))
        # Include header row on every page
        header = str_rows[0]
        data_rows = str_rows[1:]
        first_page = True
        for start in range(0, len(data_rows), rows_per_page - 1):
            chunk = data_rows[start:start + rows_per_page - 1]
            page_data = [header] + chunk
            _draw_page(c, page_data, col_widths, ws.title, first_page)
            c.showPage()
            first_page = False
    c.save()
    return out


def ppt_to_pdf(pptx_path: str | Path, out_name: str = "converted.pdf") -> Path:
    """PPTX -> PDF. Prefers LibreOffice (pixel-perfect output), then falls
    back to a pure-Python layout (text, tables and pictures) via python-pptx."""
    out = _out(out_name)
    src = str(pptx_path)
    if _find_soffice():
        try:
            return _soffice_convert(src, "pdf", out)
        except Exception:
            pass  # fall through to pure-Python renderer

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
        # Render slide background first
        _pptx_slide_bg(slide, pw, ph, c)
        for shape in slide.shapes:
            _draw_pptx_shape(c, shape, MSO_SHAPE_TYPE, EMU, ph)
        c.showPage()
    c.save()
    return out


def pdf_to_ppt(pdf_path: str | Path, out_name: str = "converted.pptx") -> Path:
    """PDF -> PPTX. Prefers LibreOffice (each PDF page becomes a slide with
    original layout), then falls back to extracting editable text blocks and
    images from each PDF page into a 16:9 slide."""
    out = _out(out_name)
    if _find_soffice():
        try:
            return _soffice_convert(str(pdf_path), "pptx", out)
        except Exception:
            pass  # fall through to the extraction path below

    try:
        from pptx import Presentation
        from pptx.util import Inches, Pt as PptxPt, Emu
    except ImportError:
        raise ValueError(UNSUPPORTED)

    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    SLIDE_W = prs.slide_width  # in EMU
    SLIDE_H = prs.slide_height
    MARGIN = Inches(0.5)
    USABLE_W = SLIDE_W - 2 * MARGIN
    USABLE_H = SLIDE_H - 2 * MARGIN

    # Points per EMU for PDF -> PPT coordinate mapping
    PDF_PT_PER_EMU = 72.0 / 914400.0  # 1 inch = 72pt = 914400 EMU

    with pymupdf.open(str(pdf_path)) as doc:
        for page in doc:
            slide = prs.slides.add_slide(blank)
            page_w = page.rect.width   # in PDF points
            page_h = page.rect.height

            # Scale factor: map PDF coords -> PPT usable area
            sx = USABLE_W / page_w
            sy = USABLE_H / page_h
            scale = min(sx, sy)
            # Center offset
            offset_x = int((SLIDE_W - int(page_w * scale)) / 2)
            offset_y = int((SLIDE_H - int(page_h * scale)) / 2)

            # Extract structured content
            text_dict = page.get_text("dict", sort=True)
            blocks = text_dict.get("blocks", [])

            has_content = False

            for block in blocks:
                btype = block.get("type", 0)

                if btype == 1:  # Image block
                    try:
                        xref = block.get("image", "")
                        if xref and isinstance(xref, str):
                            # block has raw image data in "image" key
                            img_data = block.get("image", None)
                            if img_data is None:
                                # Try to get from page
                                continue
                        bbox = block.get("bbox", [0, 0, 0, 0])
                        bx, by, bw, bh = bbox
                        left_emu = offset_x + int(bx * scale)
                        top_emu = offset_y + int(by * scale)
                        width_emu = max(int(bw * scale), Emu(1))
                        height_emu = max(int(bh * scale), Emu(1))
                        # Get the image data
                        img_data = block.get("image")
                        if img_data is not None and isinstance(img_data, bytes):
                            slide.shapes.add_picture(
                                io.BytesIO(img_data),
                                left_emu, top_emu, width_emu, height_emu
                            )
                            has_content = True
                    except Exception:
                        pass
                    continue

                if btype != 0:  # skip non-text blocks
                    continue

                # Text block: group all lines into a single text box
                lines = block.get("lines", [])
                if not lines:
                    continue

                full_text = ""
                max_size = 10.0
                is_bold = False
                first_color = None

                for line in lines:
                    for span in line.get("spans", []):
                        t = span.get("text", "")
                        if t.strip():
                            full_text += t
                            max_size = max(max_size, span.get("size", 10))
                            if "Bold" in span.get("font", ""):
                                is_bold = True
                            if first_color is None:
                                fc = span.get("color", 0)
                                if fc and fc != 0:
                                    try:
                                        first_color = fc
                                    except Exception:
                                        pass
                    full_text += "\n"

                full_text = full_text.strip()
                if not full_text:
                    continue

                bbox = block.get("bbox", [0, 0, 0, 0])
                bx, by, bw, bh = bbox

                left_emu = offset_x + int(bx * scale)
                top_emu = offset_y + int(by * scale)
                width_emu = max(int(bw * scale), Emu(1))
                height_emu = max(int(bh * scale), Emu(1))

                # Scale font size proportionally
                pdf_font_size = max_size
                ppt_font_size = max(6, pdf_font_size * (sx if sx < sy else sy) / 72 * 28.35)
                ppt_font_size = min(ppt_font_size, 36)  # cap

                txBox = slide.shapes.add_textbox(left_emu, top_emu, width_emu, height_emu)
                tf = txBox.text_frame
                tf.word_wrap = True

                # Split by newlines into paragraphs
                for para_text in full_text.split("\n"):
                    if not para_text.strip():
                        continue
                    p = tf.add_paragraph()
                    p.text = para_text
                    run = p.runs[0]
                    run.font.size = PptxPt(ppt_font_size)
                    run.font.bold = is_bold
                    if first_color is not None:
                        try:
                            run.font.color.rgb = first_color
                        except Exception:
                            pass

                has_content = True

            # Fallback: if no extractable content, render as image
            if not has_content:
                pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2))
                slide.shapes.add_picture(
                    io.BytesIO(pix.tobytes("png")),
                    0, 0, SLIDE_W, SLIDE_H
                )

    prs.save(str(out))
    return out


def _pptx_hex_color(color_int) -> str | None:
    """Convert an int RGB color to '#RRGGBB' hex string, or None."""
    try:
        if color_int and color_int != 0:
            r = (color_int >> 16) & 0xFF
            g = (color_int >> 8) & 0xFF
            b = color_int & 0xFF
            return f"#{r:02x}{g:02x}{b:02x}"
    except Exception:
        pass
    return None


def _pptx_fill_color(shape) -> colors.Color | None:
    """Extract a shape's fill color — checks high-level API then XML."""
    # 1) High-level API (solid fills)
    try:
        fill = shape.fill
        if fill.type is not None:
            try:
                if fill.fore_color and fill.fore_color.rgb:
                    return colors.HexColor(f"#{fill.fore_color.rgb}")
            except Exception:
                pass
            # Theme color (may not resolve to RGB without theme)
            try:
                if fill.fore_color and fill.fore_color.theme_color is not None:
                    # Try to resolve from slide master
                    pass  # fall through to XML
            except Exception:
                pass
    except Exception:
        pass

    # 2) XML-level extraction (handles theme colors, patterns, etc.)
    try:
        from lxml import etree
        a_ns = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
        p_ns = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
        sp = shape._element
        # spPr is under p: namespace in PPTX shapes, a: in drawing
        spPr = sp.find(f'{p_ns}spPr')
        if spPr is None:
            spPr = sp.find(f'{a_ns}spPr')
        if spPr is None:
            spPr = sp.find(f'.//{p_ns}spPr')
        if spPr is None:
            spPr = sp.find(f'.//{a_ns}spPr')
        if spPr is not None:
            # Solid fill
            solid = spPr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}solidFill')
            if solid is not None:
                srgb = solid.find('{http://schemas.openxmlformats.org/drawingml/2006/main}srgbClr')
                if srgb is not None:
                    val = srgb.get('val')
                    if val:
                        return colors.HexColor(f"#{val}")
                # Scheme/theme color - try to resolve common ones
                scheme = solid.find('{http://schemas.openxmlformats.org/drawingml/2006/main}schemeClr')
                if scheme is not None:
                    clr_name = scheme.get('val', '')
                    # Common default theme colors
                    theme_defaults = {
                        'dk1': '#000000', 'lt1': '#ffffff',
                        'dk2': '#44546a', 'lt2': '#e7e6e6',
                        'accent1': '#4472c4', 'accent2': '#ed7d31',
                        'accent3': '#a5a5a5', 'accent4': '#ffc000',
                        'accent5': '#5b9bd5', 'accent6': '#70ad47',
                        'hlink': '#0563c1', 'folHlink': '#954f72',
                    }
                    if clr_name.lower() in theme_defaults:
                        return colors.HexColor(theme_defaults[clr_name.lower()])
            # GradFill (gradient) -> use first color
            grad = spPr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}gradFill')
            if grad is not None:
                gs_lst = grad.find('{http://schemas.openxmlformats.org/drawingml/2006/main}gsLst')
                if gs_lst is not None:
                    first_gs = gs_lst.find('{http://schemas.openxmlformats.org/drawingml/2006/main}gs')
                    if first_gs is not None:
                        srgb = first_gs.find('{http://schemas.openxmlformats.org/drawingml/2006/main}srgbClr')
                        if srgb is not None:
                            val = srgb.get('val')
                            if val:
                                return colors.HexColor(f"#{val}")
            # PictFill / blipFill -> skip (image backgrounds handled separately)
            # No fill
            noFill = spPr.find('{http://schemas.openxmlformats.org/drawingml/2006/main}noFill')
            if noFill is not None:
                return None
    except Exception:
        pass
    return None


def _pptx_line_color(shape) -> colors.Color | None:
    """Extract a shape's line/border color — checks API then XML."""
    try:
        if shape.line and shape.line.color:
            try:
                if shape.line.color.rgb:
                    return colors.HexColor(f"#{shape.line.color.rgb}")
            except Exception:
                pass
    except Exception:
        pass
    # XML fallback
    try:
        from lxml import etree
        a_ns = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
        p_ns = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
        sp = shape._element
        spPr = sp.find(f'{p_ns}spPr')
        if spPr is None:
            spPr = sp.find(f'{a_ns}spPr')
        if spPr is None:
            spPr = sp.find(f'.//{p_ns}spPr')
        if spPr is None:
            spPr = sp.find(f'.//{a_ns}spPr')
        if spPr is not None:
            ln = spPr.find(f'{a_ns}ln')
            if ln is not None:
                solid = ln.find(f'{a_ns}solidFill')
                if solid is not None:
                    srgb = solid.find(f'{a_ns}srgbClr')
                    if srgb is not None:
                        val = srgb.get('val')
                        if val:
                            return colors.HexColor(f"#{val}")
    except Exception:
        pass
    return None


def _pptx_resolve_bg_color(bg_xml) -> colors.Color | None:
    """Parse a <p:bg> or <p:bgPr> XML element for background color."""
    if bg_xml is None:
        return None
    ns = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
    pns = '{http://schemas.openxmlformats.org/presentationml/2006/main}'
    # bgPr > solidFill
    bgPr = bg_xml.find(f'{pns}bgPr')
    if bgPr is None:
        bgPr = bg_xml  # may be bgPr directly
    solid = bgPr.find(f'{ns}solidFill')
    if solid is not None:
        srgb = solid.find(f'{ns}srgbClr')
        if srgb is not None:
            val = srgb.get('val')
            if val:
                return colors.HexColor(f"#{val}")
        scheme = solid.find(f'{ns}schemeClr')
        if scheme is not None:
            clr_name = scheme.get('val', '')
            theme_defaults = {
                'dk1': '#000000', 'lt1': '#ffffff',
                'dk2': '#44546a', 'lt2': '#e7e6e6',
                'accent1': '#4472c4', 'accent2': '#ed7d31',
                'accent3': '#a5a5a5', 'accent4': '#ffc000',
                'accent5': '#5b9bd5', 'accent6': '#70ad47',
            }
            if clr_name.lower() in theme_defaults:
                return colors.HexColor(theme_defaults[clr_name.lower()])
    # gradFill -> first color
    grad = bgPr.find(f'{ns}gradFill')
    if grad is not None:
        gs_lst = grad.find(f'{ns}gsLst')
        if gs_lst is not None:
            first_gs = gs_lst.find(f'{ns}gs')
            if first_gs is not None:
                srgb = first_gs.find(f'{ns}srgbClr')
                if srgb is not None:
                    val = srgb.get('val')
                    if val:
                        return colors.HexColor(f"#{val}")
    return None


def _pptx_find_bg(el, pns: str):
    """Find <p:bg> in an element — checks direct child, inside <p:cSld>,
    and inside <p:cSld>/<p:bg> hierarchy."""
    # Direct child
    bg = el.find(f'{pns}bg')
    if bg is not None:
        return bg
    # Inside <p:cSld> (common slide data)
    csld = el.find(f'{pns}cSld')
    if csld is not None:
        bg = csld.find(f'{pns}bg')
        if bg is not None:
            return bg
    return None


def _pptx_slide_bg(slide, page_w: float, page_h: float, c: rl_canvas.Canvas):
    """Render slide background: checks slide XML, then layout XML, then theme."""
    bg_drawn = False
    try:
        from lxml import etree
        pns = '{http://schemas.openxmlformats.org/presentationml/2006/main}'

        # 1) Slide-level background (inside <p:cSld><p:bg>)
        slide_el = slide._element
        bg_xml = _pptx_find_bg(slide_el, pns)
        if bg_xml is not None:
            clr = _pptx_resolve_bg_color(bg_xml)
            if clr:
                c.setFillColor(clr)
                c.rect(0, 0, page_w, page_h, fill=1, stroke=0)
                bg_drawn = True

        # 2) Slide layout background
        if not bg_drawn:
            layout = slide.slide_layout
            if layout is not None:
                layout_el = layout._element
                layout_bg = _pptx_find_bg(layout_el, pns)
                if layout_bg is not None:
                    clr = _pptx_resolve_bg_color(layout_bg)
                    if clr:
                        c.setFillColor(clr)
                        c.rect(0, 0, page_w, page_h, fill=1, stroke=0)
                        bg_drawn = True

        # 3) Slide master background
        if not bg_drawn:
            try:
                master = slide.slide_layout.slide_master
                master_el = master._element
                master_bg = _pptx_find_bg(master_el, pns)
                if master_bg is not None:
                    clr = _pptx_resolve_bg_color(master_bg)
                    if clr:
                        c.setFillColor(clr)
                        c.rect(0, 0, page_w, page_h, fill=1, stroke=0)
                        bg_drawn = True
            except Exception:
                pass
    except Exception:
        pass

    if not bg_drawn:
        c.setFillColor(colors.white)
        c.rect(0, 0, page_w, page_h, fill=1, stroke=0)


def _wrap_text(
    c: rl_canvas.Canvas,
    text: str,
    x: float,
    y_top: float,
    box_w: float,
    box_h: float,
    size: float = 12,
    color: colors.Color | None = None,
) -> None:
    """Word-wrap `text` into a box on the canvas (baseline flows downward)."""
    c.setFont("Helvetica", size)
    c.setFillColor(color or colors.Color(0.1, 0.1, 0.14))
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
    c.setFillColor(colors.Color(0.1, 0.1, 0.14))  # reset


def _pptx_shape_name(shape) -> str:
    """Get the shape's MSO preset name (e.g. 'rect', 'roundRect', 'ellipse')."""
    try:
        # python-pptx 1.x
        from pptx.enum.shapes import MSO_SHAPE
        return shape.shape_type.name.lower() if hasattr(shape.shape_type, 'name') else ''
    except Exception:
        pass
    try:
        from lxml import etree
        ns = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
        sp = shape._element
        spPr = sp.find(f'.//{ns}prstGeom')
        if spPr is not None:
            return spPr.get('prst', '')
    except Exception:
        pass
    return ''


def _draw_pptx_shape(
    c: rl_canvas.Canvas,
    shape,
    MSO_SHAPE_TYPE,
    EMU: int,
    page_h: float,
) -> None:
    """Best-effort pure-Python render of one PowerPoint shape onto a PDF canvas.
    Handles backgrounds, fills, colors, lines, tables, images, text,
    gradients, and various shape types."""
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

        fill_clr = _pptx_fill_color(shape)
        line_clr = _pptx_line_color(shape)

        # --- PICTURE ---
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
            try:
                img = shape.image
                pil = Image.open(io.BytesIO(img.blob))
                scale = min(width / pil.width, height / pil.height)
                w, h = pil.width * scale, pil.height * scale
                mask = "auto" if "A" in (pil.getbands() or ()) else None
                c.drawImage(
                    io.BytesIO(img.blob),
                    left + (width - w) / 2,
                    y_bottom + (height - h) / 2,
                    width=w,
                    height=h,
                    mask=mask,
                )
            except Exception:
                pass
            return

        # --- Draw shape geometry (fill + stroke) BEFORE text/table ---
        if fill_clr or line_clr:
            prst = _pptx_shape_name(shape)
            line_w = 0.5
            try:
                if shape.line and shape.line.width:
                    line_w = max(shape.line.width / EMU, 0.25)
            except Exception:
                pass

            if fill_clr:
                c.setFillColor(fill_clr)
            if line_clr:
                c.setStrokeColor(line_clr)
                c.setLineWidth(line_w)
            else:
                c.setStrokeColor(fill_clr or colors.Color(0, 0, 0))
                c.setLineWidth(0)

            do_fill = 1 if fill_clr else 0
            do_stroke = 1 if line_clr else 0

            if prst in ('ellipse', 'ellipse買い'):
                c.ellipse(left, y_bottom, left + width, y_bottom + height,
                          fill=do_fill, stroke=do_stroke)
            elif prst == 'roundRect':
                # Rounded rectangle: draw with small radius
                r = min(width, height) * 0.1  # 10% corner radius
                c.roundRect(left, y_bottom, width, height, r,
                            fill=do_fill, stroke=do_stroke)
            elif prst in ('triangle', 'rtTriangle', 'isoscelesTriangle'):
                # Triangle via path
                p = c.beginPath()
                p.moveTo(left, y_bottom)
                p.lineTo(left + width, y_bottom)
                p.lineTo(left + width / 2, y_bottom + height)
                p.close()
                c.drawPath(p, fill=do_fill, stroke=do_stroke)
            elif prst in ('diamond', 'diagStripe'):
                p = c.beginPath()
                p.moveTo(left + width / 2, y_bottom + height)
                p.lineTo(left + width, y_bottom + height / 2)
                p.lineTo(left + width / 2, y_bottom)
                p.lineTo(left, y_bottom + height / 2)
                p.close()
                c.drawPath(p, fill=do_fill, stroke=do_stroke)
            elif prst == 'arrow' or 'arrow' in prst:
                # Right arrow
                p = c.beginPath()
                p.moveTo(left, y_bottom + height * 0.3)
                p.lineTo(left + width * 0.6, y_bottom + height * 0.3)
                p.lineTo(left + width * 0.6, y_bottom)
                p.lineTo(left + width, y_bottom + height / 2)
                p.lineTo(left + width * 0.6, y_bottom + height)
                p.lineTo(left + width * 0.6, y_bottom + height * 0.7)
                p.lineTo(left, y_bottom + height * 0.7)
                p.close()
                c.drawPath(p, fill=do_fill, stroke=do_stroke)
            else:
                # Default: rectangle (covers rect, plus, minus, etc.)
                c.rect(left, y_bottom, width, height,
                       fill=do_fill, stroke=do_stroke)

        # --- TABLE ---
        if shape.has_table:
            tbl = shape.table
            rows = [[cell.text.replace("\n", " ") for cell in row.cells] for row in tbl.rows]
            col_widths = [col.width / EMU for col in tbl.columns]
            total_cw = sum(col_widths)
            if total_cw > width and total_cw > 0:
                scale_f = width / total_cw
                col_widths = [cw * scale_f for cw in col_widths]
            row_heights = [(r.height or 0) / EMU for r in tbl.rows]
            t = Table(rows, colWidths=col_widths, rowHeights=row_heights)
            style_cmds = [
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
            for ri in range(1, len(rows)):
                if ri % 2 == 0:
                    style_cmds.append(("BACKGROUND", (0, ri), (-1, ri),
                                       colors.HexColor("#f8fafc")))
            t.setStyle(TableStyle(style_cmds))
            w_t, h_t = t.wrapOn(c, width, height)
            t.drawOn(c, left, y_bottom + max((height - h_t) / 2, 0))
            return

        # --- TEXT ---
        if shape.has_text_frame:
            text = "\n".join(p.text for p in shape.text_frame.paragraphs).strip()
            if text:
                txt_color = None
                try:
                    for para in shape.text_frame.paragraphs:
                        for run in para.runs:
                            if run.font.color and run.font.color.rgb:
                                txt_color = colors.HexColor(f"#{run.font.color.rgb}")
                                break
                        if txt_color:
                            break
                except Exception:
                    pass
                txt_size = 12
                try:
                    for para in shape.text_frame.paragraphs:
                        for run in para.runs:
                            if run.font.size:
                                txt_size = run.font.size.pt
                                break
                        if txt_size != 12:
                            break
                except Exception:
                    pass
                _wrap_text(
                    c,
                    text,
                    left + 3,
                    page_h - top - 3,
                    max(width - 6, 10),
                    max(height - 6, 10),
                    size=txt_size,
                    color=txt_color,
                )
    except Exception:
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
    """Real compression via PyMuPDF's built-in image rewriter: re-encodes and
    downscales embedded images (JPEG for photos, JPEG for PNG screenshots, etc.)
    and cleans up the document."""
    quality = max(20, min(100, quality))
    out = _out(out_name)
    with pymupdf.open(str(pdf_path)) as doc:
        # Lower quality slider -> also lower resolution target. Matches a 20-100
        # slider: light (≈200dpi) to aggressive (≈96dpi).
        dpi_target = {
            85: 200,   # quality >= 85  -> light
            60: 150,   # quality >= 60  -> standard
            40: 130,   # quality >= 40  -> medium
            25: 110,   # quality >= 25  -> strong
        }
        threshold = 96
        for above, dpi in dpi_target.items():
            if quality >= above:
                threshold = dpi
                break
        doc.rewrite_images(
            quality=quality,
            dpi_target=threshold,
            lossy=True,
            lossless=True,
            bitonal=True,
            color=True,
            gray=True,
        )
        doc.save(str(out), garbage=4, deflate=True, clean=True)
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
    """PDF -> Markdown. Rich extraction: headings by font size, bold/italic
    inline formatting, code blocks for monospace text, bullet/numbered lists,
    tables as pipe tables, and image placeholders."""
    out = _out(out_name)
    md: list[str] = []
    _MONO = re.compile(r"courier|consolas|monaco|mono|fixed|typewriter", re.I)

    def _heading_level(size: float, is_bold: bool) -> int:
        if size >= 20 and is_bold:
            return 1
        if size >= 16 and is_bold:
            return 2
        if size >= 13 and is_bold:
            return 3
        if size >= 11.5 and is_bold:
            return 4
        return 0

    def _is_list_marker(text: str) -> tuple[bool, str]:
        """Check if text starts with a bullet or number marker.
        Returns (is_list, marker_char_or_number)."""
        t = text.strip()
        # Bullet chars
        for ch in ("\u2022", "\u25cf", "\u25cb", "\u2023", "\u25aa", "\u25ab", "\u2043", "\u2219"):
            if t.startswith(ch):
                return True, "-"
        # Word bullets
        for kw in ("bullet", "point"):
            if t.lower().startswith(kw):
                return True, "-"
        # Numbered: 1. / 1) / (1)
        m = re.match(r"^(\d+)[.)\]]\s+", t)
        if m:
            return True, m.group(1)
        m = re.match(r"^\((\d+)\)\s+", t)
        if m:
            return True, m.group(1)
        # Lettered: a) / A.
        m = re.match(r"^([a-zA-Z])[.)\]]\s+", t)
        if m:
            return True, m.group(1) + ")"
        return False, ""

    def _fmt_spans(spans: list[dict]) -> str:
        """Convert a list of spans to markdown with inline formatting."""
        parts: list[str] = []
        for span in spans:
            txt = span.get("text", "")
            if not txt:
                continue
            font = span.get("font", "")
            size = span.get("size", 11)
            flags = span.get("flags", 0)
            is_bold = bool(flags & 2**4) or "bold" in font.lower() or "Bold" in font
            is_italic = bool(flags & 2**1) or "italic" in font.lower() or "Italic" in font
            is_mono = bool(_MONO.search(font))
            if is_mono:
                parts.append(f"`{txt}`")
            elif is_bold and is_italic:
                parts.append(f"***{txt}***")
            elif is_bold:
                parts.append(f"**{txt}**")
            elif is_italic:
                parts.append(f"*{txt}*")
            else:
                parts.append(txt)
        return "".join(parts)

    def _is_mono_block(block: dict) -> bool:
        """Check if a text block is predominantly monospace (code)."""
        mono_count = 0
        total = 0
        for line in block.get("lines", []):
            for span in line.get("spans", []):
                t = span.get("text", "").strip()
                if t:
                    total += 1
                    if _MONO.search(span.get("font", "")):
                        mono_count += 1
        return total > 0 and mono_count / max(total, 1) > 0.5

    with pymupdf.open(str(pdf_path)) as doc:
        for pno, page in enumerate(doc, start=1):
            blocks = page.get_text("dict", sort=True).get("blocks", [])
            for block in blocks:
                if block["type"] == 1:  # image
                    md.append(f"![page {pno} image](image-{pno}-{block.get('number', 0)})")
                    md.append("")
                    continue
                lines_data = block.get("lines", [])
                if not lines_data:
                    continue
                # Check if this is a code block (monospace)
                if _is_mono_block(block):
                    code_lines: list[str] = []
                    for line in lines_data:
                        code_text = "".join(s.get("text", "") for s in line.get("spans", []))
                        code_lines.append(code_text.rstrip())
                    md.append("```")
                    md.extend(code_lines)
                    md.append("```")
                    md.append("")
                    continue
                # Process text lines with inline formatting
                line_texts: list[str] = []
                all_sizes: list[float] = []
                all_bold = False
                first_text = ""
                for line in lines_data:
                    spans = line.get("spans", [])
                    for s in spans:
                        if s.get("text", "").strip():
                            all_sizes.append(s.get("size", 11))
                            if "bold" in s.get("font", "").lower():
                                all_bold = True
                    fmt = _fmt_spans(spans)
                    if fmt.strip():
                        line_texts.append(fmt.strip())
                        if not first_text:
                            first_text = fmt.strip()
                if not line_texts:
                    continue
                joined = " ".join(line_texts)
                max_size = max(all_sizes) if all_sizes else 11
                # Heading detection
                lvl = _heading_level(max_size, all_bold)
                if lvl:
                    # Strip inline formatting from headings (markdown doesn't support it in #)
                    clean = re.sub(r"[*`]", "", joined)
                    md.append(f"{'#' * lvl} {clean}")
                    md.append("")
                    continue
                # List detection
                is_list, marker = _is_list_marker(first_text)
                if is_list:
                    # Strip the marker from the text and re-add as markdown
                    clean = re.sub(r"^[*\u2022\u25cf\u25cb\u2023\u25aa\u25ab\u2043\u2219]+\s*", "", first_text)
                    clean = re.sub(r"^\d+[.)\]]\s*", "", clean)
                    clean = re.sub(r"^\(\d+\)\s*", "", clean)
                    clean = re.sub(r"^[a-zA-Z][.)\]]\s*", "", clean)
                    if marker == "-":
                        md.append(f"- {clean}")
                    else:
                        md.append(f"{marker} {clean}")
                    # Subsequent lines of the same block as continuation
                    for extra in line_texts[1:]:
                        md.append(f"  {extra}")
                    md.append("")
                    continue
                # Regular paragraph
                md.append(joined)
                md.append("")

    # Post-process: detect table-like patterns and convert to pipe tables
    result: list[str] = []
    i = 0
    while i < len(md):
        line = md[i]
        # Look for sequences of lines with multiple tab or multi-space separators
        # that look like table rows
        table_lines: list[str] = []
        j = i
        while j < len(md):
            l = md[j].strip()
            if not l:
                break
            # Table row heuristic: line contains at least 2 tabs or 3+ consecutive spaces
            if "\t" in l and l.count("\t") >= 1:
                table_lines.append(l)
                j += 1
            else:
                break
        if len(table_lines) >= 2:
            # Convert tab-separated to pipe table
            result.append("")
            for ti, tl in enumerate(table_lines):
                cells = [c.strip() for c in tl.split("\t")]
                result.append("| " + " | ".join(cells) + " |")
                if ti == 0:
                    result.append("| " + " | ".join(["---"] * len(cells)) + " |")
            result.append("")
            i = j
            continue
        result.append(line)
        i += 1

    body = "\n".join(result).strip()
    # Clean up excessive blank lines
    body = re.sub(r"\n{3,}", "\n\n", body)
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


# --------------------------------------------------------------------------
# HTML -> PDF
# --------------------------------------------------------------------------
# Render quality ladder (best first, graceful fallback):
#   1. Playwright / headless Chromium  — full browser fidelity (JS, CSS, images)
#   2. PyMuPDF Story + inlined CSS/images — solid modern-CSS support, no deps
#   3. reportlab plain-text extraction — last resort, text only
# --------------------------------------------------------------------------
_HTML_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"
)
_STORY_CSS = """
@page {
    size: A4 portrait;
    margin: 12mm;
}
html, body {
    background: #ffffff;
    -fs-print-color-adjust: exact;
    print-color-adjust: exact;
}
body {
    font-family: sans-serif;
    color: #000000;
}
"""

_TAG_LINK = re.compile(r"<link\b[^>]*?>", re.IGNORECASE)
_TAG_IMG = re.compile(r"<img\b[^>]*?>", re.IGNORECASE)
_IS_STYLESHEET = re.compile(r'\brel\s*=\s*["\']stylesheet["\']', re.IGNORECASE)
_IS_HTTP = re.compile(r"^https?://", re.IGNORECASE)
_IS_DATA = re.compile(r"^data:", re.IGNORECASE)
_CSS_URL = re.compile(r"url\(\s*(['\"]?)([^'\")\s]+)\1\s*\)", re.IGNORECASE)
_CSS_IMPORT = re.compile(r"@import\s+(?:url\()?\s*['\"]?([^'\")\s;]+)['\"]?\s*\)?\s*;?", re.IGNORECASE)
_MAX_ASSET_BYTES = 8 * 1024 * 1024


def _html_attr(tag: str, name: str) -> str | None:
    m = re.search(rf"{name}\s*=\s*(?:\"([^\"]*)\"|'([^']*)'|([^\s\"'>]+))", tag, re.IGNORECASE)
    if not m:
        return None
    return m.group(1) or m.group(2) or m.group(3) or None


async def _fetch_asset(client, url: str) -> bytes | None:
    try:
        resp = await client.get(url, follow_redirects=True, timeout=20)
        resp.raise_for_status()
        data = resp.content
        if len(data) > _MAX_ASSET_BYTES:
            return None
        return data
    except Exception:
        return None


async def _replace_async(text: str, pattern, resolver) -> str:
    """Replace regex matches with results of an async resolver."""
    refs = list(pattern.finditer(text))
    if not refs:
        return text
    results = await asyncio.gather(*[resolver(m) for m in refs])
    out: list[str] = []
    last = 0
    for m, r in zip(refs, results):
        out.append(text[last:m.start()])
        out.append(r or m.group(0))
        last = m.end()
    out.append(text[last:])
    return "".join(out)


async def _inline_css(client, base_url: str, css_url: str, _depth: int = 0) -> str | None:
    """Fetch a stylesheet and inline its @import + url() assets as data URIs."""
    if _depth > 2:
        return None
    data = await _fetch_asset(client, urljoin(base_url, css_url))
    if data is None:
        return None
    css = data.decode("utf-8", "ignore")

    async def import_resolver(m: re.Match) -> str:
        u = m.group(1).strip().strip('"\'')
        if not u or _IS_DATA.match(u):
            return ""
        inner = await _inline_css(client, base_url, u, _depth + 1)
        return f"{inner or ''}\n" if inner else ""

    async def url_resolver(m: re.Match) -> str:
        u = m.group(2).strip()
        if _IS_DATA.match(u) or u.startswith("#") or u.startswith("//"):
            return m.group(0)
        full = urljoin(base_url, u)
        blob = await _fetch_asset(client, full)
        if blob is None:
            return m.group(0)
        from mimetypes import guess_type

        mime = guess_type(urlparse(full).path)[0] or "application/octet-stream"
        b64 = base64.b64encode(blob).decode()
        return f"url(data:{mime};base64,{b64})"

    css = await _replace_async(css, _CSS_IMPORT, import_resolver)
    css = await _replace_async(css, _CSS_URL, url_resolver)
    return css


async def _inline_web_assets(url: str, html: str) -> str:
    """Inline external stylesheets (<link>) and images (<img>) so the built-in
    renderer sees them. Also injects <base> for any residual relative URLs."""
    import httpx

    async with httpx.AsyncClient(follow_redirects=True, timeout=20, headers={"User-Agent": _HTML_UA}) as client:
        async def link_resolver(m: re.Match) -> str | None:
            tag = m.group(0)
            if not _IS_STYLESHEET.search(tag):
                return tag
            href = _html_attr(tag, "href")
            if not href or _IS_DATA.match(href):
                return None
            css = await _inline_css(client, url, href)
            return f"<style>\n{css or ''}\n</style>" if css else None

        async def img_resolver(m: re.Match) -> str:
            tag = m.group(0)
            src = _html_attr(tag, "src")
            if not src or _IS_DATA.match(src):
                return tag
            full = urljoin(url, src)
            blob = await _fetch_asset(client, full)
            if blob is None:
                return tag
            from mimetypes import guess_type

            mime = guess_type(urlparse(full).path)[0] or "application/octet-stream"
            b64 = base64.b64encode(blob).decode()
            return tag.replace(src, f"data:{mime};base64,{b64}", 1)

        html = await _replace_async(html, _TAG_LINK, link_resolver)
        html = await _replace_async(html, _TAG_IMG, img_resolver)

    base = urljoin(url, "/")
    if re.search(r"<head\b", html, re.IGNORECASE):
        html = re.sub(r"(<head[^>]*>)", rf"\1<base href=\"{base}\">", html, count=1, flags=re.IGNORECASE)
    elif "<html" in html.lower():
        html = html.replace("<html>", "<html><head><base href=\"{}\"></head>".format(base), 1)
    else:
        html = f'<base href="{base}">' + html
    return html


def _render_story(html: str, out: Path) -> bool:
    """Render HTML via PyMuPDF's Story engine (flexbox/grid/gradients/shadows).
    Uses DocumentWriter so content flows across multiple A4 pages."""
    try:
        writer = pymupdf.DocumentWriter(str(out))
        story = pymupdf.Story(html=html, user_css=_STORY_CSS)

        def rectfn(rect_num: int, filled) -> tuple:
            r = pymupdf.paper_rect("a4")
            return r, r, None

        story.write(writer, rectfn)
        writer.close()
        return out.is_file() and out.stat().st_size > 0
    except Exception:
        return False


async def _render_playwright(url: str, out: Path) -> bool:
    """Render with headless Chromium — pixel-perfect CSS/JS. Soft-depends on
    `playwright` + `playwright install chromium` being installed."""
    try:
        from playwright.async_api import async_playwright
    except ImportError:
        return False
    try:
        async with async_playwright() as p:
            try:
                browser = await p.chromium.launch(
                    args=["--no-sandbox", "--disable-dev-shm-usage"]
                )
            except Exception:
                return False
            try:
                page = await browser.new_page()
                await page.goto(url, wait_until="networkidle", timeout=45000)
                # Render like the *visible* website (not print styles) so the PDF
                # mirrors the on-screen design: colors, heroes, images all kept.
                await page.pdf(
                    path=str(out),
                    format="A4",
                    print_background=True,
                    prefer_css_page_size=True,
                    margin={"top": "10mm", "bottom": "10mm", "left": "10mm", "right": "10mm"},
                )
            finally:
                await browser.close()
        return out.is_file() and out.stat().st_size > 0
    except Exception:
        return False


def _render_legacy_text(html: str, out: Path) -> Path:
    """Last resort: strip the HTML and put the text on pages with reportlab."""
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas as rl_canvas
    from html.parser import HTMLParser

    class _HTMLStripper(HTMLParser):
        def __init__(self):
            super().__init__()
            self._parts: list[str] = []
            self._skip = False
        def handle_starttag(self, tag, attrs):
            if tag in ('script', 'style', 'noscript'):
                self._skip = True
        def handle_endtag(self, tag):
            if tag in ('script', 'style', 'noscript'):
                self._skip = False
            if tag in ('p', 'div', 'br', 'h1', 'h2', 'h3', 'h4', 'li', 'tr', 'td', 'th'):
                self._parts.append('\n')
        def handle_data(self, data):
            if not self._skip:
                self._parts.append(data)
        def get_text(self):
            return ''.join(self._parts)

    stripper = _HTMLStripper()
    stripper.feed(html)
    text = re.sub(r'\n{3,}', '\n\n', stripper.get_text().strip())
    if not text:
        raise ValueError("Could not render this page to PDF — it may be a non-HTML file.")

    pw, ph = A4
    c = rl_canvas.Canvas(str(out), pagesize=A4)
    y = ph - 40
    for line in text.split('\n'):
        line = line.strip()
        if not line:
            y -= 12
            if y < 40:
                c.showPage()
                y = ph - 40
            continue
        c.setFont('Helvetica', 10)
        c.setFillColor(colors.black)
        words = line.split()
        cur = ''
        for w in words:
            trial = f'{cur} {w}'.strip()
            if c.stringWidth(trial, 'Helvetica', 10) > pw - 80:
                c.drawString(40, y, cur)
                y -= 14
                cur = w
                if y < 40:
                    c.showPage()
                    y = ph - 40
            else:
                cur = trial
        if cur:
            c.drawString(40, y, cur)
            y -= 14
    c.save()
    return out


async def html_to_pdf(url: str, out_name: str = "webpage.pdf") -> Path:
    """HTML -> PDF. Tries, in order: Playwright (best fidelity), PyMuPDF Story
    with inlined CSS/images, and finally a plain-text reportlab fallback."""
    import httpx

    async with httpx.AsyncClient(
        follow_redirects=True, timeout=30, headers={"User-Agent": _HTML_UA}
    ) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        html = resp.text

    out = _out(out_name)

    # 1) Playwright (if the chromium browser is installed)
    if await _render_playwright(url, out):
        return out

    # 2) Inline external CSS + images, then render with PyMuPDF Story
    try:
        inlined = await _inline_web_assets(url, html)
        if _render_story(inlined, out):
            return out
    except Exception:
        pass

    # 3) Plain-text fallback
    return _render_legacy_text(html, out)
