"""OCR pipeline.

1. If the PDF already contains digital text -> return it as-is.
2. Else render pages to images and transcribe with the configured vision LLM
   (Gemini / OpenAI) — this gives excellent quality incl. Hindi/regional text.
3. Else try local OCR engines (Tesseract binary, then PaddleOCR) if installed.
4. Else raise a helpful error.
"""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from . import pdf_utils
from .llm_client import complete


async def ocr_pdf(pdf_path: str | Path, lang: str = "eng+hin") -> dict:
    # 1) digital text passthrough
    if pdf_utils.has_meaningful_text(pdf_path):
        text = pdf_utils.extract_all_text(pdf_path, max_pages=200)
        return {"text": text, "mode": "digital", "pages_processed": None}

    # 2) AI vision OCR
    images = pdf_utils.render_pages_png(pdf_path, dpi=180, max_pages=30)
    prompt = (
        "Transcribe ALL text from these document page images, preserving tables and "
        "layout order. Output plain text, one line per table row. Include Hindi and "
        "other languages verbatim where present."
    )
    try:
        out = await complete(prompt, images=images[:12])
        return {"text": out.strip(), "mode": "ai-vision", "pages_processed": min(len(images), 12)}
    except Exception:
        pass

    # 3) local OCR engines
    tesseract = shutil.which("tesseract")
    if tesseract:
        parts: list[str] = []
        tmp_dir = Path(pdf_path).parent
        for i, img in enumerate(pdf_utils.render_pages_png(pdf_path, dpi=200, max_pages=30)):
            img_path = tmp_dir / f"_ocr_{i}.png"
            img_path.write_bytes(img)
            try:
                res = subprocess.run(
                    [tesseract, str(img_path), "stdout", "-l", lang],
                    capture_output=True,
                    timeout=120,
                )
                parts.append(res.stdout.decode("utf-8", errors="ignore"))
            finally:
                img_path.unlink(missing_ok=True)
        if any(p.strip() for p in parts):
            return {"text": "\n\n".join(parts).strip(), "mode": "tesseract", "pages_processed": len(parts)}

    try:
        from paddleocr import PaddleOCR  # type: ignore

        ocr = PaddleOCR(lang="en", show_log=False)
        parts = []
        for i, img in enumerate(pdf_utils.render_pages_png(pdf_path, dpi=200, max_pages=20)):
            img_path = Path(pdf_path).parent / f"_paddle_{i}.png"
            img_path.write_bytes(img)
            try:
                result = ocr.ocr(str(img_path))
                if result:
                    lines = [line[1][0] for block in result if block for line in block]
                    parts.append("\n".join(lines))
            finally:
                img_path.unlink(missing_ok=True)
        if any(p.strip() for p in parts):
            return {"text": "\n\n".join(parts).strip(), "mode": "paddleocr", "pages_processed": len(parts)}
    except Exception:
        pass

    raise ValueError(
        "Scanned PDF detected, but no OCR engine is available. "
        "Add GEMINI_API_KEY or OPENAI_API_KEY for AI vision OCR, or install Tesseract/PaddleOCR."
    )
