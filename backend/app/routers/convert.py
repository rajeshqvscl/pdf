"""Conversion & utility endpoints. Each route uploads a file, processes it,
and returns the produced file (or a zip)."""
from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Callable

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from .. import config, security
from ..services import advanced_tools as svc2
from ..services import convert_service as svc

router = APIRouter(prefix="/api/convert", tags=["convert"])

MAX_BYTES = config.MAX_UPLOAD_MB * 1024 * 1024
MAX_FILES = config.MAX_FILES_PER_REQUEST


def _reject_files(count: int) -> None:
    if count > MAX_FILES:
        raise HTTPException(413, f"Too many files — upload at most {MAX_FILES} per request.")


async def _save(upload: UploadFile) -> Path:
    data = await upload.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, f"File exceeds {config.MAX_UPLOAD_MB} MB limit.")
    if not data:
        raise HTTPException(400, "Empty file.")
    reason = security.validate_upload(upload.filename, data)
    if reason:
        raise HTTPException(400, reason)
    name = f"{uuid.uuid4().hex[:12]}_{security.sanitize_filename(upload.filename)}"
    path = config.UPLOAD_DIR / name
    path.write_bytes(data)
    return path


def _response(path: Path, media_type: str = "application/octet-stream"):
    # strip the unique internal prefix from the download filename
    name = path.name
    if "_" in name:
        name = name.split("_", 1)[1]
    return FileResponse(path, media_type=media_type, filename=name)


def _safe(fn: Callable[..., Path]) -> Path:
    """Run a conversion, mapping user-input failures to clean 4xx errors."""
    try:
        return fn()
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:  # noqa: BLE001 - corrupt/unreadable files etc.
        raise HTTPException(422, f"Could not process this file ({type(e).__name__}). "
                                 "It may be corrupt, encrypted, or not a valid PDF.")


async def _single_file(upload: UploadFile) -> Path:
    ext = Path(upload.filename or "").suffix.lower()
    if ext != ".pdf":
        raise HTTPException(400, "This tool requires a PDF file.")
    return await _save(upload)


@router.post("/merge")
async def merge(files: list[UploadFile] = File(...)):
    if len(files) < 2:
        raise HTTPException(400, "Select at least two PDF files to merge.")
    _reject_files(len(files))
    paths = [await _save(f) for f in files]
    for p in paths:
        if p.suffix.lower() != ".pdf":
            raise HTTPException(400, "Merge works on PDF files only.")
    out = _safe(lambda: svc.merge_pdfs(paths))
    return _response(out)


@router.post("/split")
async def split(file: UploadFile = File(...), ranges: str | None = Form(default=None)):
    src = await _single_file(file)
    out = _safe(lambda: svc.split_pdf(src, ranges=ranges))
    return _response(out, "application/zip")


@router.post("/compress")
async def compress(file: UploadFile = File(...), quality: int = Form(default=60)):
    src = await _single_file(file)
    out = _safe(lambda: svc.compress_pdf(src, quality=quality))
    return _response(out)


@router.post("/rotate")
async def rotate(file: UploadFile = File(...), degrees: int = Form(default=90)):
    src = await _single_file(file)
    out = _safe(lambda: svc.rotate_pdf(src, degrees=degrees))
    return _response(out)


@router.post("/watermark")
async def watermark(
    file: UploadFile = File(...),
    text: str = Form(default="CONFIDENTIAL"),
    opacity: float = Form(default=0.25),
):
    src = await _single_file(file)
    out = _safe(lambda: svc.add_watermark(src, text=text, opacity=opacity))
    return _response(out)


@router.post("/page-numbers")
async def page_numbers(file: UploadFile = File(...)):
    src = await _single_file(file)
    out = _safe(lambda: svc.add_page_numbers(src))
    return _response(out)


@router.post("/protect")
async def protect(file: UploadFile = File(...), password: str = Form(...)):
    src = await _single_file(file)
    if len(password) < 4:
        raise HTTPException(400, "Password must be at least 4 characters.")
    out = _safe(lambda: svc.protect_pdf(src, password=password))
    return _response(out)


@router.post("/unlock")
async def unlock(file: UploadFile = File(...), password: str | None = Form(default=None)):
    src = await _single_file(file)
    out = _safe(lambda: svc.unlock_pdf(src, password=password))
    return _response(out)


@router.post("/pdf-to-word")
async def pdf_to_word(file: UploadFile = File(...)):
    src = await _single_file(file)
    out = _safe(lambda: svc.pdf_to_word(src))
    return _response(out, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")


@router.post("/pdf-to-excel")
async def pdf_to_excel(file: UploadFile = File(...)):
    src = await _single_file(file)
    out = _safe(lambda: svc.pdf_to_excel(src))
    return _response(out, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@router.post("/word-to-pdf")
async def word_to_pdf(file: UploadFile = File(...)):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in (".docx", ".doc"):
        raise HTTPException(400, "Upload a Word (.docx) file.")
    src = await _save(file)
    try:
        out = svc.word_to_pdf(src)
    except ValueError as e:
        raise HTTPException(501, str(e))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(422, f"Could not convert this Word file ({type(e).__name__}).")
    return _response(out)


@router.post("/excel-to-pdf")
async def excel_to_pdf(file: UploadFile = File(...)):
    if Path(file.filename or "").suffix.lower() not in (".xlsx", ".xls"):
        raise HTTPException(400, "Upload an Excel (.xlsx) file.")
    src = await _save(file)
    out = _safe(lambda: svc.excel_to_pdf(src))
    return _response(out)


@router.post("/ppt-to-pdf")
async def ppt_to_pdf(file: UploadFile = File(...)):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in (".pptx", ".ppt"):
        raise HTTPException(400, "Upload a PowerPoint (.pptx) file.")
    src = await _save(file)
    try:
        out = svc.ppt_to_pdf(src)
    except ValueError as e:
        raise HTTPException(501, str(e))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(422, f"Could not convert this PowerPoint file ({type(e).__name__}).")
    return _response(out)


@router.post("/pdf-to-ppt")
async def pdf_to_ppt(file: UploadFile = File(...)):
    src = await _single_file(file)
    try:
        out = svc.pdf_to_ppt(src)
    except ValueError as e:
        raise HTTPException(501, str(e))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(422, f"Could not convert this PDF to PPT ({type(e).__name__}).")
    return _response(out, "application/vnd.openxmlformats-officedocument.presentationml.presentation")


@router.post("/pdf-to-images")
async def pdf_to_images(file: UploadFile = File(...), dpi: int = Form(default=150)):
    src = await _single_file(file)
    out = _safe(lambda: svc.pdf_to_images(src, dpi=dpi))
    return _response(out, "application/zip")


@router.post("/images-to-pdf")
async def images_to_pdf(files: list[UploadFile] = File(...)):
    if len(files) < 1:
        raise HTTPException(400, "Select at least one image.")
    _reject_files(len(files))
    paths = [await _save(f) for f in files]
    for p in paths:
        if p.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp", ".bmp"):
            raise HTTPException(400, "Only image files are supported.")
    out = _safe(lambda: svc.images_to_pdf(paths))
    return _response(out)


@router.post("/repair")
async def repair(file: UploadFile = File(...)):
    src = await _single_file(file)
    out = _safe(lambda: svc.repair_pdf(src))
    return _response(out)


@router.post("/redact")
async def redact(file: UploadFile = File(...), words: str = Form(...)):
    src = await _single_file(file)
    if not words.strip():
        raise HTTPException(400, "Enter at least one word or phrase to redact.")
    out = _safe(lambda: svc.redact_pdf(src, words=words))
    return _response(out)


@router.post("/pdf-to-markdown")
async def pdf_to_markdown(file: UploadFile = File(...)):
    src = await _single_file(file)
    out = _safe(lambda: svc.pdf_to_markdown(src))
    return _response(out, "text/markdown")


@router.post("/pdf-to-pdfa")
async def pdf_to_pdfa(file: UploadFile = File(...), level: str = Form(default="1b")):
    src = await _single_file(file)
    if level not in svc.PDFA_LEVELS:
        raise HTTPException(400, "Unsupported PDF/A level — use 1b, 2b or 3b.")
    out, report = _safe(lambda: svc.pdf_to_pdfa(src, level=level))
    resp = _response(out)
    resp.headers["X-Pdfa-Report"] = json.dumps(report)
    return resp


@router.post("/compare")
async def compare(files: list[UploadFile] = File(...)):
    """Compare two PDFs side-by-side; returns a comparison PDF + report header."""
    if len(files) < 2:
        raise HTTPException(400, "Upload two PDFs to compare.")
    _reject_files(len(files))
    paths = [await _save(f) for f in files[:2]]
    for p in paths:
        if p.suffix.lower() != ".pdf":
            raise HTTPException(400, "Compare works on PDF files only.")
    out, report = _safe(lambda: svc2.compare_pdfs(paths[0], paths[1]))
    resp = _response(out)
    resp.headers["X-Tool-Report"] = json.dumps(report)
    return resp


@router.post("/translate")
async def translate(file: UploadFile = File(...), lang: str = Form(default="hi")):
    """AI translate a PDF, preserving layout."""
    src = await _single_file(file)
    try:
        out, report = await svc2.translate_pdf(src, lang=lang)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(422, f"Could not translate this PDF ({type(e).__name__}).")
    resp = _response(out)
    resp.headers["X-Tool-Report"] = json.dumps(report)
    return resp


@router.post("/ocr-searchable")
async def ocr_searchable(file: UploadFile = File(...)):
    """Add an invisible text layer to scanned pages (searchable PDF)."""
    src = await _single_file(file)
    try:
        out, report = await svc2.ocr_to_searchable_pdf(src)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:  # noqa: BLE001
        raise HTTPException(422, f"Could not OCR this PDF ({type(e).__name__}).")
    resp = _response(out)
    resp.headers["X-Tool-Report"] = json.dumps(report)
    return resp


@router.post("/remove-blank-pages")
async def remove_blank_pages(file: UploadFile = File(...), threshold: int = Form(default=5)):
    """Auto-delete blank pages."""
    src = await _single_file(file)
    threshold = max(0, min(threshold, 50))
    out, report = _safe(lambda: svc2.remove_blank_pages(src, threshold=threshold))
    resp = _response(out)
    resp.headers["X-Tool-Report"] = json.dumps(report)
    return resp


@router.post("/html-to-pdf")
async def html_to_pdf(url: str = Form(...)):
    """Fetch a public URL and render it to PDF."""
    url = url.strip()
    if not url.lower().startswith(("http://", "https://")):
        raise HTTPException(400, "Enter a valid URL starting with http:// or https://")
    try:
        out = await svc.html_to_pdf(url)
    except ValueError as e:
        raise HTTPException(422, str(e))
    except Exception as e:  # noqa: BLE001 - network errors, blocked sites, etc.
        raise HTTPException(502, f"Could not fetch that page ({type(e).__name__}). "
                                 "It may be down, blocked, or behind a login.")
    return _response(out)
