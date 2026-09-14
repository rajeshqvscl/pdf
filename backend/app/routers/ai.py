"""AI endpoints: OCR, document detection, summary, structured extraction,
and chat with citations."""
from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from .. import config, security
from ..services import ai_service, ocr_service

router = APIRouter(prefix="/api/ai", tags=["ai"])

MAX_BYTES = config.MAX_UPLOAD_MB * 1024 * 1024


async def _save(upload: UploadFile) -> Path:
    data = await upload.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, f"File exceeds {config.MAX_UPLOAD_MB} MB limit.")
    if not data:
        raise HTTPException(400, "Empty file.")
    reason = security.validate_upload(upload.filename, data) or security.validate_pdf_bytes(data)
    if reason:
        raise HTTPException(400, reason)
    name = f"{uuid.uuid4().hex[:12]}_{security.sanitize_filename(upload.filename)}"
    path = config.UPLOAD_DIR / name
    path.write_bytes(data)
    return path


class ChatRequest(BaseModel):
    question: str


@router.post("/ocr")
async def ocr(file: UploadFile = File(...)):
    if Path(file.filename or "").suffix.lower() != ".pdf":
        raise HTTPException(400, "OCR works on PDF files.")
    src = await _save(file)
    # /api/ai endpoints always expect PDFs even when the uploader names the file otherwise
    try:
        result = await ocr_service.ocr_pdf(src)
    except ValueError as e:
        raise HTTPException(501, str(e))
    return result


@router.post("/detect")
async def detect(file: UploadFile = File(...)):
    src = await _save(file)
    try:
        return await ai_service.detect_pdf(src)
    except ValueError as e:
        raise HTTPException(422, str(e))


@router.post("/summarize")
async def summarize(file: UploadFile = File(...)):
    src = await _save(file)
    return await ai_service.summarize_pdf(src)


@router.post("/extract")
async def extract(file: UploadFile = File(...), doc_type: str | None = Form(default=None)):
    src = await _save(file)
    return await ai_service.extract_structured(src, doc_type=doc_type)


@router.post("/chat")
async def chat(file: UploadFile = File(...), question: str = Form(...)):
    src = await _save(file)
    if not question.strip():
        raise HTTPException(400, "Ask a question.")
    return await ai_service.chat_with_documents([src], question)
