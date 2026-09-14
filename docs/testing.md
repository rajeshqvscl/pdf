# Testing

## Strategy

Three layers keep every tool honest:

1. **Unit tests** (`backend/tests/`) — fast, offline, key-independent.
   AI endpoints are exercised through their **heuristic fallback** path (no
   API key configured) so CI needs no secrets. AI-required paths are tested
   by mocking `llm_client.complete` / `advanced_tools._ocr_batch`.
2. **Regression script** (`backend/check_tools.py`) — hits *every* live
   endpoint with generated sample files, including the advanced PDF/A,
   compare, translate and searchable-OCR tools. It uses real AI keys when
   `.env` has them (skips translate otherwise).
3. **Frontend gates** — `tsc --noEmit`, `eslint .`, `next build`.

## Running the backend suite

```bash
cd backend
python -m pip install -r requirements-dev.txt

# offline test suite (no keys needed)
python -m pytest                       # or: python -m pytest tests/

# with coverage
python -m pytest --cov=app --cov-report=term-missing

# every endpoint, live
python check_tools.py
```

## Test layout

| File | Covers |
|---|---|
| `tests/conftest.py` | offline env fixture (blanks AI keys), client fixture, sample-file factories (PDF, scanned PDF, DOCX, XLSX, PPTX, PNG) |
| `tests/test_health.py` | `/`, `/api/health`, `/openapi.json`, routing |
| `tests/test_convert.py` | all `/api/convert/*`: merge, split, compress, rotate, watermark, page-numbers, repair, redact, protect/unlock, Word/Excel/PPT conversions, pdf→images/markdown, pdfa, compare, remove-blank-pages, html-to-pdf |
| `tests/test_ai.py` | `/api/ai/*` offline behaviour + mocked-LLM translate & searchable-OCR |
| `tests/test_security.py` | magic-byte sniffing, sanitization, traversal-safe names, SSRF guard, rate limiting, headers, CORS, file limits |

Run a single group: `python -m pytest tests/test_security.py -q`

## What the suite guards against

- **Regression:** every endpoint returns a valid file of the expected type
  (PDFs start with `%PDF-`, DOCX/XLSX are zip containers, images zip has
  safe entries).
- **Input validation:** wrong file types, bad page ranges, empty files,
  oversized files, too many files, wrong passwords, unsupported PDF/A levels,
  bad degrees.
- **Security:** disguised uploads (PNG named `.pdf`), path-traversal
  filenames, SSRF on URL→PDF, rate-limit 429s, missing security headers,
  CORS origin checks.

## Offline-ability

The `_offline_env` fixture in `conftest.py` blanks `GEMINI_API_KEY` /
`OPENAI_API_KEY` and disables rate limiting so tests are deterministic and
fast. The suite never calls external LLM providers.

## CI

`.github/workflows/ci.yml` runs the backend lint + tests + regression, and the
frontend typecheck + lint + build, on every push/PR. See [sdlc.md](sdlc.md).