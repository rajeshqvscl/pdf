"""Advanced PDF tools: compare, AI translate, searchable OCR, blank-page removal."""
from __future__ import annotations

import io
import re
import uuid
from pathlib import Path

import pymupdf

from .. import config
from . import fonts as fontmod

OUTPUT_DIR = config.OUTPUT_DIR


def _out(name: str) -> Path:
    return OUTPUT_DIR / f"{uuid.uuid4().hex[:12]}_{name}"


# --- Compare PDF -------------------------------------------------------------
def _render_pngs(pdf_path: str | Path, dpi: int = 110) -> list[bytes]:
    zoom = dpi / 72.0
    mat = pymupdf.Matrix(zoom, zoom)
    out: list[bytes] = []
    with pymupdf.open(str(pdf_path)) as doc:
        for page in doc:
            out.append(page.get_pixmap(matrix=mat).tobytes("png"))
    return out


def _png_dims(data: bytes) -> tuple[int, int]:
    from PIL import Image

    with Image.open(io.BytesIO(data)) as im:
        return im.size


def compare_pdfs(a_path: str | Path, b_path: str | Path, out_name: str = "compare.pdf") -> tuple[Path, dict]:
    """Render both PDFs page-by-page and build a side-by-side comparison PDF.
    Pages that differ are marked with a red border + 'CHANGED' label."""
    from PIL import Image, ImageChops

    a_imgs = _render_pngs(a_path)
    b_imgs = _render_pngs(b_path)
    na, nb = len(a_imgs), len(b_imgs)
    n = max(na, nb)

    identical: list[int] = []
    changed: list[int] = []
    only_a: list[int] = []
    only_b: list[int] = []
    diffs: list[float] = []

    for i in range(n):
        pno = i + 1
        if i >= na:
            only_b.append(pno)
            diffs.append(100.0)
            continue
        if i >= nb:
            only_a.append(pno)
            diffs.append(100.0)
            continue
        img_a = Image.open(io.BytesIO(a_imgs[i])).convert("RGB")
        img_b = Image.open(io.BytesIO(b_imgs[i])).convert("RGB")
        if img_a.size != img_b.size:
            img_b = img_b.resize(img_a.size)
        diff = ImageChops.difference(img_a, img_b)
        # fraction of pixels whose color changed noticeably (per-channel diff > 8)
        total_px = img_a.size[0] * img_a.size[1]
        changed_px = 0
        for band in diff.split():
            hist = band.histogram()
            changed_px += sum(hist[9:])
        ratio = changed_px / max(3 * total_px, 1) * 100.0
        diffs.append(round(ratio, 2))
        if ratio > 0.05:
            changed.append(pno)
        else:
            identical.append(pno)

    # build the side-by-side PDF with reportlab
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas as rl_canvas

    out = _out(out_name)
    c = rl_canvas.Canvas(str(out), pagesize=letter)
    margin = 24
    gap = 12
    a_name = Path(a_path).name
    b_name = Path(b_path).name

    for i in range(n):
        pno = i + 1
        if i < na:
            wa, ha = _png_dims(a_imgs[i])
        else:
            wa, ha = _png_dims(b_imgs[i])
        if i < nb:
            wb, hb = _png_dims(b_imgs[i])
        else:
            wb, hb = wa, ha
        pw = margin + wa + gap + wb + margin
        ph = margin + max(ha, hb) + 34
        c.setPageSize((pw, ph))
        status = "CHANGED" if pno in changed else "IDENTICAL"
        if pno in only_a:
            status = "ONLY IN A"
        if pno in only_b:
            status = "ONLY IN B"

        # reportlab 4.x drawImage accepts an ImageReader (bytes/stream), not a raw PIL image
        from reportlab.lib.utils import ImageReader

        if i < na:
            c.drawImage(ImageReader(io.BytesIO(a_imgs[i])), margin, margin + 30, width=wa, height=ha)
        # right = B
        if i < nb:
            c.drawImage(ImageReader(io.BytesIO(b_imgs[i])), margin + wa + gap, margin + 30, width=wb, height=hb)
        else:
            c.setFillColor(colors.HexColor("#1e293b"))
            c.rect(margin + wa + gap, margin + 30, wb, hb, fill=1, stroke=0)

        c.setFillColor(colors.HexColor("#94a3b8"))
        c.setFont("Helvetica", 9)
        c.drawString(margin, 14, f"{a_name} — page {pno}")
        c.drawString(margin + wa + gap, 14, f"{b_name} — page {pno}")
        c.setFillColor(colors.HexColor("#0ea5e9"))
        c.drawString(pw - margin - 90, ph - 18, f"Diff {diffs[i]:.1f}%")

        if status != "IDENTICAL":
            c.setStrokeColor(colors.HexColor("#ef4444"))
            c.setLineWidth(3)
            c.rect(margin - 3, margin + 27, wa + gap + wb + 6, max(ha, hb) + 6, stroke=1, fill=0)
            c.setFillColor(colors.HexColor("#ef4444"))
            c.setFont("Helvetica-Bold", 12)
            c.drawString(margin, ph - 18, status)
        c.showPage()
    c.save()

    report = {
        "a_pages": na,
        "b_pages": nb,
        "identical_pages": identical,
        "changed_pages": changed,
        "only_in_a": only_a,
        "only_in_b": only_b,
        "average_difference": round(sum(diffs) / max(len(diffs), 1), 2),
    }
    return out, report


# --- AI Translate ------------------------------------------------------------
async def _translate_lines(lines: list[str], lang: str) -> list[str]:
    import asyncio
    from .llm_client import complete

    out: list[str] = []
    batch = 25
    total_batches = (len(lines) + batch - 1) // batch
    for batch_idx, start in enumerate(range(0, len(lines), batch)):
        chunk = lines[start : start + batch]
        numbered = "\n".join(f"{i}. {t}" for i, t in enumerate(chunk, 1))
        prompt = (
            f"Translate the following numbered lines to {lang}. "
            "Return ONLY the numbered translations, one per line, same order, "
            "same line count. Preserve numbers exactly. No commentary.\n\n" + numbered
        )
        try:
            raw = await complete(prompt)
        except Exception as e:  # noqa: BLE001 - provider down etc.
            # Re-raise LLMUnavailable with its descriptive message
            from .llm_client import LLMUnavailable
            if isinstance(e, LLMUnavailable):
                raise ValueError(str(e))
            raise ValueError(
                f"AI translation failed ({type(e).__name__}: {e}). "
                "Check that your API key is valid and the LLM provider is reachable."
            )
        parsed = _parse_numbered(raw)
        if parsed and len(parsed) == len(chunk):
            out.extend(parsed)
        else:
            # fallback: split raw into the same number of chunks
            parts = [p.strip() for p in re.split(r"\n+", raw.strip()) if p.strip()]
            while len(parts) < len(chunk):
                parts.append("")
            out.extend(parts[: len(chunk)])
        # Pause between batches to avoid rate limits (especially on free tiers)
        if batch_idx < total_batches - 1:
            await asyncio.sleep(1)
    return out


def _parse_numbered(raw: str) -> list[str]:
    """Parse '1. text' / '1: text' style output back into an ordered list."""
    items: list[tuple[int, str]] = []
    for m in re.finditer(r"^\s*(\d+)[.)\]]\s*(.+)$", raw, re.MULTILINE):
        items.append((int(m.group(1)), m.group(2).strip()))
    if not items:
        return []
    items.sort()
    return [t for _i, t in items]


async def translate_pdf(pdf_path: str | Path, lang: str, out_name: str = "translated.pdf") -> tuple[Path, dict]:
    """Translate a PDF with the LLM while preserving layout: original pages are
    rendered as backgrounds and translated text is drawn in the same boxes."""
    if lang not in fontmod.LANGS:
        raise ValueError(f"Unsupported target language '{lang}'.")
    font_key = fontmod.LANG_FONT.get(lang, "latin")
    font_path = fontmod.FONTS[font_key]

    # Check if any LLM provider is configured
    from .. import config as _cfg
    has_llm = bool(_cfg.GEMINI_API_KEY or _cfg.OPENAI_API_KEY)
    if not has_llm:
        raise ValueError(
            "AI translation requires an API key. Set GEMINI_API_KEY or "
            "OPENAI_API_KEY (and optionally OPENAI_BASE_URL) in your .env file. "
            "See the README for setup instructions."
        )

    out = _out(out_name)
    total_lines = 0
    skipped_pages: list[int] = []
    lang_name = fontmod.LANGS[lang]

    with pymupdf.open(str(pdf_path)) as src:
        new = pymupdf.open()
        for pno, page in enumerate(src):
            pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2))
            img_bytes = pix.tobytes("png")

            lines: list[dict] = []
            for block in page.get_text("dict").get("blocks", []):
                for line in block.get("lines", []):
                    text = "".join(s.get("text", "") for s in line.get("spans", [])).strip()
                    if not text:
                        continue
                    sizes = [s.get("size", 11) for s in line.get("spans", []) if s.get("text", "").strip()]
                    lines.append(
                        {"text": text, "bbox": line["bbox"], "size": max(sizes) if sizes else 11.0}
                    )
            if not lines:
                skipped_pages.append(pno + 1)
                translated: list[str] = []
            else:
                translated = await _translate_lines([ln["text"] for ln in lines], lang_name)
                total_lines += len(translated)

            npage = new.new_page(width=page.rect.width, height=page.rect.height)
            npage.insert_image(npage.rect, stream=img_bytes)
            if not translated:
                continue
            fn = f"f{pno}"
            npage.insert_font(fontname=fn, fontfile=str(font_path))
            for ln, tr in zip(lines, translated):
                if not tr:
                    continue
                x0, y0, x1, y1 = ln["bbox"]
                rect = pymupdf.Rect(x0, y0 - ln["size"] * 0.9, x1, y1 + ln["size"] * 0.5)
                size = min(ln["size"], 20.0)
                while size > 5.0:
                    rc = npage.insert_textbox(
                        rect, tr, fontname=fn, fontsize=size, color=(0.08, 0.08, 0.08)
                    )
                    if rc >= 0:
                        break
                    size -= 1.5
        new.save(str(out), garbage=4, deflate=True)
        new.close()

    warnings = []
    if skipped_pages:
        warnings.append(
            "No extractable text on page(s) " + ", ".join(map(str, skipped_pages)) + " — kept as image."
        )
    return out, {
        "lang": lang,
        "lang_name": lang_name,
        "lines_translated": total_lines,
        "pages": len(list(pymupdf.open(str(out)))),
        "font": font_key,
        "warnings": warnings,
    }


# --- Searchable OCR ----------------------------------------------------------
_OCR_BATCH = 4  # pages per LLM vision call (rendered as a 2x2 grid image)
_MAX_OCR_PAGES = 150  # hard cap per request, so huge scans don't run forever


def _render_batch_image(pages: list[pymupdf.Page], offset: int) -> bytes:
    """Render up to 4 pages as one PNG (2x2 grid, each cell labelled PAGE n)."""
    from PIL import Image, ImageDraw

    cell_imgs: list[Image.Image] = []
    for page in pages:
        r = page.rect
        # keep images small-ish: smaller images = fewer vision tokens, so a
        # 4-page batch stays well under the provider's tokens/minute limit
        zoom = min(800.0 / max(r.width, r.height), 3.0)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom))
        cell_imgs.append(Image.frombytes("RGB", (pix.width, pix.height), pix.samples))

    n = len(cell_imgs)
    cw = max(im.width for im in cell_imgs)
    ch = max(im.height for im in cell_imgs)
    canvas = Image.new("RGB", (2 * cw, ((n + 1) // 2) * ch), "white")
    draw = ImageDraw.Draw(canvas)
    for i, im in enumerate(cell_imgs):
        x = (i % 2) * cw + (cw - im.width) // 2
        y = (i // 2) * ch + (ch - im.height) // 2
        canvas.paste(im, (x, y))
        draw.rectangle([x, y, x + im.width, y + 24], fill="black")
        draw.text((x + 6, y + 4), f"PAGE {offset + i + 1}", fill="white")
    buf = io.BytesIO()
    canvas.save(buf, format="PNG")
    return buf.getvalue()


async def _ocr_batch(pages: list[pymupdf.Page], offset: int) -> tuple[list[str], str]:
    """OCR a batch of pages with ONE vision call. Returns (texts, mode)."""
    from .llm_client import complete

    img = _render_batch_image(pages, offset)
    labels = ", ".join(f"PAGE {offset + i + 1}" for i in range(len(pages)))
    prompt = (
        "This image contains document pages arranged in a grid (top-left first, "
        "then left-to-right, top-to-bottom). The pages are labelled in the image: "
        f"{labels}.\n"
        "Transcribe ALL text from each page, preserving reading order and table "
        "rows. Include Hindi and other languages verbatim.\n"
        "Output exactly one block per page, starting with a line `[PAGE n]` "
        "(n = the label number) followed by that page's text."
    )
    try:
        raw = (await complete(prompt, images=[img], max_tokens=1536)).strip()
    except Exception:
        raw = ""
    if raw:
        texts: dict[int, str] = {}
        for m in re.finditer(r"\[PAGE\s+(\d+)\](.*?)(?=\[PAGE\s+\d+\]|\Z)", raw, re.DOTALL):
            num = int(m.group(1))
            if offset + 1 <= num <= offset + len(pages):
                texts[num] = m.group(2).strip()
        out = [texts.get(offset + i + 1, "") for i in range(len(pages))]
        if any(out):
            return out, "ai-vision"
        # unparsed — put everything on the first page so content isn't lost
        return [raw] + [""] * (len(pages) - 1), "ai-vision"

    # LLM unavailable -> fall back to Tesseract per page
    import shutil
    import subprocess

    tesseract = shutil.which("tesseract")
    if not tesseract:
        return [""] * len(pages), "none"
    texts_out: list[str] = []
    for page in pages:
        pix = page.get_pixmap(matrix=pymupdf.Matrix(2, 2))
        tmp = config.UPLOAD_DIR / f"_ocr_{uuid.uuid4().hex[:8]}.png"
        tmp.write_bytes(pix.tobytes("png"))
        try:
            res = subprocess.run(
                [tesseract, str(tmp), "stdout", "-l", "eng+hin"],
                capture_output=True,
                timeout=120,
            )
            texts_out.append(res.stdout.decode("utf-8", errors="ignore").strip())
        finally:
            tmp.unlink(missing_ok=True)
    return texts_out, "tesseract"


async def ocr_to_searchable_pdf(pdf_path: str | Path, out_name: str = "searchable.pdf") -> tuple[Path, dict]:
    """Add an invisible text layer to scanned pages so the PDF becomes
    searchable/copyable. Digital pages are left untouched."""
    out = _out(out_name)
    processed = 0
    processed_pages: list[int] = []
    modes: dict[str, int] = {}
    warnings: list[str] = []

    with pymupdf.open(str(pdf_path)) as doc:
        todo = [i for i, page in enumerate(doc) if len((page.get_text() or "").strip()) < 10]
        if len(todo) > _MAX_OCR_PAGES:
            warnings.append(
                f"Only the first {_MAX_OCR_PAGES} scanned pages were processed "
                f"(file has {len(todo)} pages without a text layer)."
            )
            todo = todo[:_MAX_OCR_PAGES]
        for start in range(0, len(todo), _OCR_BATCH):
            batch = todo[start : start + _OCR_BATCH]
            texts, mode = await _ocr_batch([doc[i] for i in batch], batch[0])
            for pno, text in zip(batch, texts):
                if not text.strip():
                    warnings.append(f"Page {pno + 1}: no text recognized.")
                    continue
                modes[mode] = modes.get(mode, 0) + 1
                font_key = fontmod.font_for_text(text)
                fn = f"ocr{pno}"
                page = doc[pno]
                page.insert_font(fontname=fn, fontfile=str(fontmod.FONTS[font_key]))
                rect = pymupdf.Rect(page.rect.x0 + 5, page.rect.y0 + 5, page.rect.x1 - 5, page.rect.y1 - 5)
                page.insert_textbox(rect, text, fontname=fn, fontsize=11, render_mode=3)
                processed += 1
                processed_pages.append(pno + 1)
        doc.save(str(out), garbage=3, deflate=True)

    return out, {
        "pages": processed,
        "processed_pages": processed_pages,
        "modes": modes,
        "warnings": warnings,
    }


# --- Remove blank pages ------------------------------------------------------
def remove_blank_pages(pdf_path: str | Path, out_name: str = "cleaned.pdf", threshold: int = 5) -> tuple[Path, dict]:
    """Delete pages that contain no text and no images."""
    out = _out(out_name)
    removed: list[int] = []
    with pymupdf.open(str(pdf_path)) as doc:
        total = doc.page_count
        for pno in range(total - 1, -1, -1):
            page = doc[pno]
            text_len = len((page.get_text() or "").strip())
            has_images = len(page.get_images(full=True)) > 0
            has_drawings = len(page.get_drawings()) > 0
            if text_len <= threshold and not has_images and not has_drawings:
                removed.append(pno + 1)
                doc.delete_page(pno)
        if doc.page_count == 0:
            raise ValueError("Every page in this PDF looks blank — nothing left to save.")
        doc.save(str(out), garbage=3, deflate=True)
    removed.sort()
    return out, {
        "total_pages": total,
        "removed_pages": removed,
        "kept_pages": total - len(removed),
    }
