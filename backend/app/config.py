"""Central configuration for the QV Convertly backend."""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
OUTPUT_DIR = DATA_DIR / "outputs"

for d in (DATA_DIR, UPLOAD_DIR, OUTPUT_DIR):
    d.mkdir(parents=True, exist_ok=True)

# --- AI providers (all optional) -------------------------------------------
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")

GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
# Vision-capable model, used for image calls (OCR, scanned docs).
# Defaults to a multimodal model per provider: qwen3.6 on Groq, gpt-4o-mini elsewhere.
_default_vision = (
    "qwen/qwen3.6-27b"
    if "groq" in OPENAI_BASE_URL.lower()
    else "gpt-4o-mini"
)
OPENAI_VISION_MODEL = os.getenv("OPENAI_VISION_MODEL", _default_vision)

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "200"))
MAX_FILES_PER_REQUEST = int(os.getenv("MAX_FILES_PER_REQUEST", "10"))

# --- Security ---------------------------------------------------------------
# Allow html-to-pdf to fetch private/loopback addresses (local dev/testing only).
ALLOW_PRIVATE_URL_FETCH = os.getenv("ALLOW_PRIVATE_URL_FETCH", "false").lower() in (
    "1", "true", "yes",
)

# In-process per-IP rate limiting (no Redis needed). Limits are generous so
# normal usage is never affected; they stop naive floods/abuse.
RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "true").lower() in (
    "1", "true", "yes",
)
RATE_LIMIT_PER_MINUTE = int(os.getenv("RATE_LIMIT_PER_MINUTE", "240"))
RATE_LIMIT_AI_PER_MINUTE = int(os.getenv("RATE_LIMIT_AI_PER_MINUTE", "60"))
RATE_LIMIT_AI_PREFIX = "/api/ai"

CORS_ORIGINS = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:3000,http://127.0.0.1:3000",
).split(",")


def ai_available() -> bool:
    """True when at least one LLM provider is configured."""
    return bool(GEMINI_API_KEY or OPENAI_API_KEY)
