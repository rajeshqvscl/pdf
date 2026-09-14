# Deployment

This document covers how to deploy the PDF toolkit (FastAPI backend + Next.js
frontend) to production. The project ships with a `render.yaml` blueprint for
Render; the same steps generalize to any container host.

## Architecture at deploy time

```
Browser ──► Next.js frontend ──► FastAPI backend
                                      │
                                      ├── local worker processes (PyMuPDF, reportlab, etc.)
                                      ├── OCR (PaddleOCR, optional)
                                      └── LLM provider APIs (Gemini/OpenAI, optional)
```

- The frontend is a static export (Next.js `output: export`); it talks to the
  backend only through HTTP APIs.
- The backend is stateless except for temporary upload/download files; any
  number of replicas can run behind a load balancer.
- All state is transient. No database is required. This keeps deployment
  simple and horizontally scalable.

## Prerequisites

- Python 3.11+ (3.12 recommended)
- Node.js 20+ (for building the frontend)
- The system packages required by `pymupdf` and `paddleocr` on the host (see
  `backend/requirements.txt` comments / error messages at install time)

## Environment variables

Copy `backend/.env.example` to `.env` and set:

| Variable              | Required | Purpose                                        |
| --------------------- | -------- | ---------------------------------------------- |
| `GEMINI_API_KEY`      | optional | AI tools (summarize, extract, rewrite, ...)    |
| `OPENAI_API_KEY`      | optional | Alternative AI provider                         |
| `AI_PROVIDER`         | optional | `gemini` or `openai` (default `gemini`)         |
| `AI_MODEL`            | optional | Override the model name                         |
| `PDF_TOOLS_BASE_URL`  | optional | Internal base URL for self-calls (html→pdf)     |
| `SECURITY_ENABLED`    | optional | Set `false` to disable rate limiting + headers  |
| `RATE_LIMIT_MAX`      | optional | Max requests per window (default 120)           |
| `RATE_LIMIT_WINDOW`   | optional | Window seconds (default 60)                     |
| `TRUSTED_PROXY`       | optional | Trusted proxy IP/CIDR for `X-Forwarded-For`     |

AI keys are optional: tools degrade to rule-based fallbacks when no key is
configured.

## Option A — Render (blueprint)

The repository includes `render.yaml` which defines the web service. Push to
GitHub, then create a new Blueprint from the repo:

1. Add the two services defined in `render.yaml` (backend API + frontend).
2. For the backend, add `GEMINI_API_KEY` / `OPENAI_API_KEY` as environment
   variables if you want AI tools.
3. Deploy. Render builds the backend via `runtime.txt` / `requirements.txt`
   and the frontend via `npm run build`.

## Option B — Docker / any container host

Build and run each side:

```bash
# Backend
cd backend
docker build -t pdf-tools-api .
docker run -d -p 8000:8000 \
  --env-file .env \
  pdf-tools-api

# Frontend (static export; serve with any static host or nginx)
cd frontend
npm ci
npm run build
# serve the out/ directory
```

> There is no Dockerfile in the repo yet — add one per your host's conventions
> if you deploy this way. The build commands above are the contract it must
> implement.

## Health checks and startup

- The backend exposes `GET /api/health` — use it as the load-balancer health
  check path.
- Startup loads font data and downloads OCR models lazily; expect the first
  OCR request to be slower.

## Proxies, TLS, and rate limiting

- Terminate TLS at the load balancer; the app serves plain HTTP behind it.
- The rate limiter reads `X-Forwarded-For` only when the request comes from a
  `TRUSTED_PROXY` address — configure it, otherwise the limiter falls back to
  the socket peer address.
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Content-Security-Policy`) are added by the backend and
  are safe to keep behind a CDN.

## Rollout and rollback

- Both sides are stateless, so rollback is "deploy the previous build".
- No migrations exist and none are needed (no database).

## Monitoring

Minimum viable monitoring for this app:

- **Logs:** backend logs request method/path/status via `uvicorn` access logs.
- **Health:** poll `GET /api/health`.
- **Errors:** watch for 5xx from the convert and AI routers; both return
  structured JSON errors (`{"detail": ...}`).
- **AI quota:** LLM calls can fail when provider quotas are exhausted — the AI
  router already falls back to rule-based answers, so treat these as
  degradations, not outages.

## Troubleshooting

| Symptom                                  | Likely cause                                |
| ---------------------------------------- | ------------------------------------------- |
| OCR returns errors on first request      | OCR model download in progress              |
| AI tools return fallback answers         | Missing/expired provider API key            |
| html→pdf fails with 502                  | `PDF_TOOLS_BASE_URL` not reachable from host|
| Uploads rejected                         | Magic-byte validation mismatch (wrong type) |
| Rate limited unexpectedly                | Requests behind a proxy not marked trusted  |