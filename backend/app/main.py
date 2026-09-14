"""QV Convertly — FastAPI backend entrypoint."""
from __future__ import annotations

import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from . import config
from .routers import ai, convert
from .security import RateLimitMiddleware, SecurityHeadersMiddleware

STATIC_DIR = Path(__file__).resolve().parent / "static"


async def _cleanup_old_files() -> None:
    """Best-effort: delete uploads/outputs older than 2 hours (avoids disk fill)."""
    cutoff = time.time() - 2 * 60 * 60
    for folder in (config.UPLOAD_DIR, config.OUTPUT_DIR):
        for f in folder.glob("*"):
            try:
                if f.is_file() and f.stat().st_mtime < cutoff:
                    f.unlink(missing_ok=True)
            except OSError:
                pass


@asynccontextmanager
async def lifespan(_: FastAPI):
    await _cleanup_old_files()
    yield


app = FastAPI(
    title="QV Convertly API",
    version="0.1.0",
    description="Universal document conversion + AI document intelligence platform.",
    lifespan=lifespan,
)

# Security middleware (added first = runs innermost; CORS added last = outermost
# so preflight OPTIONS requests bypass rate limiting).
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(convert.router)
app.include_router(ai.router)


@app.get("/")
async def root():
    return JSONResponse(
        {
            "name": app.title,
            "version": app.version,
            "status": "ok",
            "docs": "/docs",
            "health": "/api/health",
            "api_prefix": "/api",
        }
    )


@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    icon = STATIC_DIR / "favicon.ico"
    if icon.is_file():
        return FileResponse(icon, media_type="image/x-icon")
    return JSONResponse(status_code=204, content=None)


@app.get("/api/health")
async def health():
    openai_label = "groq" if "groq" in config.OPENAI_BASE_URL else "openai"
    return {
        "status": "ok",
        "ai_configured": config.ai_available(),
        "providers": [
            p
            for p, key in (
                ("gemini", config.GEMINI_API_KEY),
                (openai_label, config.OPENAI_API_KEY),
            )
            if key
        ],
    }
