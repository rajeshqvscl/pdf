# Requirements

## Overview

QV Convertly is a web platform that turns document jobs — conversion,
organization, security, OCR and AI extraction — into one-click tools. Users
upload a file (or paste a URL), pick a tool, and download the result. Where
possible, work happens in the browser; heavy AI work happens on a FastAPI
backend.

## Functional requirements

### FR-1 Organize PDFs
- Merge multiple PDFs, split by page/range, remove pages, reorder, rotate,
  crop, compress, watermark, add/remove page numbers, reverse pages, add
  blank pages, mirror, flatten forms, edit metadata, repair corrupt files.
- Client-side tools must work with zero network uploads.

### FR-2 Convert
- PDF ⇄ Word, PDF ⇄ Excel, PPT ⇄ PDF, PDF ⇄ PPT, Images ⇄ PDF, PDF → Images,
  PDF → Markdown, PDF → Text, SVG → PDF, URL → PDF, PDF → PDF/A.
- Server converters must degrade gracefully (LibreOffice → pure-Python)
  when no office suite is installed.

### FR-3 Secure
- Password protect (AES-256) and unlock PDFs; permanently redact terms;
  sign by drawing a signature.
- Redaction must remove text from the content stream (not paint over it).

### FR-4 AI
- OCR (digital passthrough → AI vision → Tesseract → PaddleOCR), document
  detection, structured extraction, chat with page citations, searchable
  OCR, AI translate.
- All AI endpoints must work **without** an API key via deterministic
  heuristics; keys unlock higher quality.

### FR-5 Advanced
- Compare two PDFs (pixel diff + report), remove blank pages, scan-to-PDF
  from camera.

## Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 | **Privacy-first:** client-side tools never upload; server uploads are temporary (auto-purged ≤ 2 h) |
| NFR-2 | **Performance:** single-page PDF jobs complete in seconds; LLM calls bounded with timeouts |
| NFR-3 | **Availability:** AI features degrade to heuristics when providers fail |
| NFR-4 | **Security:** see [SECURITY.md](../SECURITY.md) — upload sniffing, SSRF guard, rate limits, headers |
| NFR-5 | **Portability:** runs on Render (Python 3.12) without requiring LibreOffice/Tesseract |
| NFR-6 | **Testability:** endpoint suite is offline and key-independent, runnable in CI |

## Constraints

- Backend: FastAPI on Python 3.12 (`runtime.txt`, `render.yaml`).
- Frontend: Next.js 15 (App Router) + Tailwind 4.
- Optional heavy deps (docling, marker-pdf, Playwright, LibreOffice) are
  best-effort add-ons, never hard requirements.
- No database; no long-term storage. File system only, with cleanup.

## Out of scope (next steps)

- Authentication, user accounts, quotas (free/premium tiers).
- Job queue (Redis + Celery) for batch/large files.
- Aadhaar/PAN/GSTN India-first parsers and Hindi OCR improvements.
- Document comparison with a true text-level diff.