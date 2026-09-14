# Architecture

## System context

```
Browser (Next.js)
 ├── Client-side tools  (pdf.js + pdf-lib + WASM)
 │      merge, split, rotate, watermark, images↔PDF, sign, edit,
 │      crop, reverse, flatten, metadata, extract-text, pdf→images …
 │      — files never leave the browser
 └── Server calls (FastAPI)
      ├── /api/convert/*   compress, page-numbers, word/excel/ppt→pdf,
      │                    pdf→word/excel/ppt, images, pdfa, compare,
      │                    translate, searchable-ocr, blank-pages, url→pdf
      └── /api/ai/*        ocr, detect, summarize, extract, chat
            ├── LLM (Gemini / OpenAI-compatible) → best quality
            └── Heuristics (regex + BM25 + extractive) → zero-key fallback
```

## Backend module map

```
backend/
  app/
    main.py                 FastAPI app, middleware, lifespan cleanup
    config.py               env-driven settings
    security.py             upload sniffing, sanitize, SSRF guard,
                            rate limiter, security headers
    routers/
      convert.py            25+ conversion/utility endpoints
      ai.py                 OCR + 4 AI endpoints
    services/
      convert_service.py    PyMuPDF, pdfplumber, pypdf, openpyxl,
                            python-docx, reportlab, LibreOffice glue
      advanced_tools.py     compare, translate, searchable OCR, blank pages
      ai_service.py         detection, summarization, extraction, BM25 chat
      ocr_service.py        digital → AI vision → Tesseract → PaddleOCR
      llm_client.py         Gemini/OpenAI client (optional keys)
      pdf_utils.py          shared text/render helpers
      fonts.py, icc_profiles.py   bundled fonts + sRGB profile
  tests/                    pytest suite (offline, key-independent)
  check_tools.py            live regression script (every endpoint)
```

## Request/response flow

1. Browser sends a multipart POST with file(s) + form params.
2. Routes validate: size cap, file-count cap, magic-byte sniffing,
   filename sanitization → reject early with clean 4xx errors.
3. Services write to `backend/data/uploads/<uuid>_<name>`, process into
   `backend/data/outputs/`, and return a `FileResponse` (or a `X-Tool-Report`
   / `X-Pdfa-Report` JSON header for tools that produce a report).
4. Lifespan cleanup deletes anything older than 2 hours on startup and
   periodically by request timeouts.

## Key decisions

- **Privacy-first split:** cheap organize tools run fully client-side, so the
  "secure" story is real (see SECURITY.md). Server only sees files that must
  be processed server-side.
- **Hedged converters:** PDF→Word tries LibreOffice → pdf2docx → docling →
  marker → image-based → pure-Python, so fidelity degrades gracefully instead
  of failing. Same philosophy for DOCX/XLSX/PPTX→PDF (LibreOffice then
  best-effort pure-Python renderers).
- **Zero-key AI:** `llm_client.complete()` raises `LLMUnavailable` when no key
  is set; every AI service catches it and returns heuristic results
  (regex extraction, BM25 retrieval with page citations, extractive
  summaries). The app is fully usable without any API key.
- **No database:** state lives in temp files only. Keeps ops trivial on the
  free Render tier and strengthens the privacy story.
- **Security middleware:** in-process rate limiting + security headers need
  no external services; CORS is explicit (defaults to localhost dev origins).

## Data retention

`uploads/` and `outputs/` are wiped of files older than 2 hours. On Render
(free tier, ephemeral disk) the disk is recycled on redeploy anyway.