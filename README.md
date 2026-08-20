# AI Document Studio 📄✨

**Upload anything. AI does the rest.**

An AI-native document platform — universal conversion, OCR, AI summaries, chat with page-level citations and structured extraction. Built with a privacy-first architecture: basic tools run **100% in the browser** (WebAssembly), heavy AI work happens on your own FastAPI backend.

## ✨ Features

| Category | Tools | Where |
|---|---|---|
| Organize | Merge, Split, Compress, Rotate, Watermark, Page Numbers | Merge/Split/Rotate/Watermark run **in-browser** |
| Convert | PDF ⇄ Word, PDF ⇄ Excel, Images ⇄ PDF, PDF → Images | PDF→Word/Excel on server (pdfplumber + python-docx/openpyxl) |
| Secure | Password protect, Unlock | Server (pypdf, AES-256) |
| AI | **AI Detect**, **AI Summary**, **Structured Extract** (invoice/resume/contract/bank), **Chat with citations**, OCR | Server (LLM-backed with rule-based fallback) |

**AI works even without an API key** — detection, extractive summaries, regex extraction and BM25 retrieval with citations work out of the box. Add `GEMINI_API_KEY` or `OPENAI_API_KEY` to unlock LLM-powered summaries, smarter extraction and grounded chat answers.

## 🏗 Architecture

```
Browser (Next.js)
 ├── Client-side tools (pdf-lib + pdf.js + WASM) — merge, split, rotate,
 │    watermark, images↔PDF, preview — files never leave the browser
 └── Server calls (FastAPI)
      ├── /api/convert/*   — compress, page-numbers, PDF↔Word/Excel,
      │                      Word→PDF, protect/unlock, pdf→images
      └── /api/ai/*        — OCR, detect, summarize, extract, chat
            ├── LLM (Gemini / OpenAI)  → best quality
            └── Heuristics (BM25 + regex + extractive) → zero-key fallback
```

```
backend/
  app/
    main.py                 FastAPI app + CORS
    routers/convert.py      14 conversion/utility endpoints
    routers/ai.py           OCR + 4 AI endpoints
    services/
      convert_service.py    PyMuPDF, pdfplumber, pypdf, openpyxl, python-docx, reportlab
      ai_service.py         detection, summarization, extraction, BM25 chat
      ocr_service.py        digital text → AI vision → Tesseract → PaddleOCR
      llm_client.py         Gemini/OpenAI client (optional keys)
      pdf_utils.py          shared text/render helpers
frontend/
  app/                      landing (/) + workspace (/app)
  components/workspace/     sidebar, upload, preview (pdf.js), AI panel
  lib/
    clientPdf.ts            browser-side tools (pdf-lib)
    api.ts                  server API client
```

## 🚀 Run locally

### 1. Backend (FastAPI, port 1000)

```bash
cd backend
python -m pip install -r requirements.txt
python run.py                # or: python -m uvicorn app.main:app --port 1000
```

Optional AI keys (`.env` or environment variables — everything works without them):

```bash
export GEMINI_API_KEY=...    # or OPENAI_API_KEY=...
```

### 2. Frontend (Next.js, port 3000)

```bash
cd frontend
npm install
# pdf.js worker is served from /public — re-copy after upgrading pdfjs-dist:
cp node_modules/pdfjs-dist/build/pdf.worker.min.mjs public/
npm run dev                 # or npm run build && npm start
```

Open http://localhost:3000

> **Word → PDF** tries LibreOffice/MS Word first for pixel-perfect output, and falls
> back to a built-in pure-Python renderer (python-docx + reportlab) so it works on
> any server. **OCR** auto-uses AI vision when a key is present; otherwise falls
> back to Tesseract/PaddleOCR if installed.
>
> **URL → PDF** renders the live page with headless Chromium, so PDFs look exactly
> like the website. Install once with `pip install playwright && playwright install chromium`.
> Without it, it gracefully falls back to PyMuPDF's CSS engine (external stylesheets
> and images are inlined automatically).

## 🧪 API cheat-sheet

```
POST /api/convert/merge            (multiple files)
POST /api/convert/split            (ranges: "1-3,5")
POST /api/convert/compress         (quality 20-100)
POST /api/convert/rotate           (degrees 90/180/270)
POST /api/convert/watermark        (text, opacity)
POST /api/convert/page-numbers
POST /api/convert/protect          (password)
POST /api/convert/unlock           (password)
POST /api/convert/pdf-to-word
POST /api/convert/pdf-to-excel
POST /api/convert/word-to-pdf
POST /api/convert/excel-to-pdf
POST /api/convert/pdf-to-images
POST /api/convert/images-to-pdf    (multiple files)
POST /api/ai/ocr
POST /api/ai/detect
POST /api/ai/summarize
POST /api/ai/extract
POST /api/ai/chat                  (question)
```

## 📚 Learn by doing

**Learn by copying and reverse-engineering** — Treat the work of the people you admire as a laboratory. Dissect their models, code, or research papers the way a mechanic takes apart a car, and rebuild them yourself. This “copy-copy-copy” stage is how you acquire a personal style and voice, not plagiarism but purposeful practice.

If you’re an AI engineer, this advice points toward a handful of practical habits to pick up:

1. **Learn to code and build a web presence.** “Learn to code. Figure out how to make a website… Figure out blogging. Figure out Twitter and social media” so you can showcase your projects and connect with others.
2. **Share small, useful bits of your work.** Instead of dumping everything, post “a sketch or a doodle or a snippet… a handy tip you’ve discovered while working” to give value to the community.
3. **Copy what you love and reverse-engineer it.** “Copying is about reverse-engineering… like a mechanic taking apart a car to see how it works” — a direct way to understand existing AI models and techniques.
4. **Emulate proven masters.** Just as musicians practice scales and painters reproduce masterpieces, start by reproducing classic AI architectures (e.g., the original Transformer, ResNet, BERT). Once you can rebuild them, you’ll be ready to innovate and create your own variants, much like The Beatles began as a cover band before writing original songs.
5. **Surround yourself with smarter people.** Follow “the best people online — the people who are way smarter and better than you… pay attention to what they’re talking about” so you stay on top of cutting-edge AI research and practice.
6. **Create a personal knowledge system.** Start a “swipe file,” keep a “logbook,” buy a… *(ye point bhi cut off tha — aage ka text bhejo, main complete kar dunga)*

## 🗺 Next steps

- [ ] Auth (JWT) + user dashboard + usage quotas (free/premium tiers)
- [ ] Job queue (Redis + Celery) for batch processing & 500-page files
- [ ] Document classification → one-click suggested actions (agentic flow)
- [ ] India-first parsers: Aadhaar, PAN, GSTN, Hindi OCR
- [ ] Document comparison (two contracts → diff)
- [ ] Docling/MinerU swap-in for near-perfect PDF→Word fidelity
