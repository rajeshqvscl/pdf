"""Security helpers for QV Convertly.

* Upload hardening  — sanitize filenames, sniff magic bytes so a renamed
  .exe/.html cannot be fed to a converter as a "PDF".
* SSRF guard       — html-to-pdf fetches arbitrary URLs; refuse private,
  loopback and link-local targets unless explicitly allowed (dev/tests).
* Rate limiting    — tiny in-process sliding-window limiter per client IP
  (no Redis). Limits are generous defaults; they stop naive floods.
* Security headers — set safe defaults on every API response.
"""
from __future__ import annotations

import ipaddress
import math
import re
import socket
import threading
import time
from collections import defaultdict, deque
from urllib.parse import urlparse

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from . import config

# ---------------------------------------------------------------------------
# Filename sanitization
# ---------------------------------------------------------------------------
_SAFE_RE = re.compile(r"[^A-Za-z0-9._\u00C0-\uFFFF -]")
_TRAIL_RE = re.compile(r"[.\s]+$")


def sanitize_filename(name: str | None) -> str:
    """Return a download-safe basename: strips any directory components and
    control/odd characters, keeps unicode letters, caps the length."""
    base = (name or "file").replace("\\", "/").split("/")[-1]
    base = _SAFE_RE.sub("_", base)
    base = _TRAIL_RE.sub("", base).strip()
    return base[:150] or "file"


# ---------------------------------------------------------------------------
# Magic-byte sniffing
# ---------------------------------------------------------------------------
# extension -> list of (offset, magic_bytes) to accept
_MAGIC: dict[str, tuple[tuple[int, bytes], ...]] = {
    ".pdf": ((0, b"%PDF"),),
    ".docx": ((0, b"PK\x03\x04"),),
    ".doc": ((0, b"\xd0\xcf\x11\xe0"),),
    ".xlsx": ((0, b"PK\x03\x04"),),
    ".xls": ((0, b"\xd0\xcf\x11\xe0"),),
    ".pptx": ((0, b"PK\x03\x04"),),
    ".ppt": ((0, b"\xd0\xcf\x11\xe0"),),
    ".png": ((0, b"\x89PNG\r\n\x1a\n"),),
    ".jpg": ((0, b"\xff\xd8\xff"),),
    ".jpeg": ((0, b"\xff\xd8\xff"),),
    ".webp": ((0, b"RIFF"), (8, b"WEBP")),
    ".bmp": ((0, b"BM"),),
}

# Some producers emit a small amount of junk/BOM before %PDF — tolerate it.
_PDF_SCAN = b"%PDF"


def _matches(ext: str, data: bytes) -> bool:
    specs = _MAGIC.get(ext.lower())
    if not specs:
        return True  # unknown extension — routers validate allowed types
    for offset, magic in specs:
        if data[offset : offset + len(magic)] == magic:
            # webp: also verify the RIFF tag at offset 8
            if ext.lower() == ".webp":
                return data[8:12] == b"WEBP"
            return True
    return False


def validate_upload(filename: str | None, data: bytes) -> str | None:
    """Check that file content matches its extension. Returns None when OK,
    else a human-readable reason."""
    ext = "." + (filename or "file").rsplit(".", 1)[-1].lower() if "." in (filename or "") else ""
    # PDF special case: scan first chunk for the %PDF marker (leading junk OK).
    if ext == ".pdf":
        if _PDF_SCAN not in data[:4096]:
            return "This file is not a valid PDF."
        return None
    if not _matches(ext, data):
        return (
            f"File content does not match its {ext or 'file'} extension — "
            "the upload may be corrupted or disguised. Upload a real file of the requested type."
        )
    return None


def validate_pdf_bytes(data: bytes) -> str | None:
    """Validate raw bytes are a PDF regardless of the filename extension."""
    if _PDF_SCAN not in data[:4096]:
        return "This file is not a valid PDF."
    return None


# ---------------------------------------------------------------------------
# SSRF guard for URL -> PDF
# ---------------------------------------------------------------------------
_BLOCKED_NAMES = ("localhost",)


def _ip_is_private(addr: str) -> bool:
    try:
        ip = ipaddress.ip_address(addr.split("%")[0])
    except ValueError:
        return True  # unresolved/unparsable -> refuse
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def assert_public_url(url: str) -> None:
    """Raise ValueError when `url` targets a non-public address.

    Checks the literal host and DNS-resolved addresses so hostnames that
    resolve to internal IPs are refused too. ALLOW_PRIVATE_URL_FETCH=1
    bypasses this for local development / tests.
    """
    if config.ALLOW_PRIVATE_URL_FETCH:
        return
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only http:// and https:// URLs can be converted.")
    host = (parsed.hostname or "").lower()
    if not host:
        raise ValueError("Invalid URL — missing host.")
    if host in _BLOCKED_NAMES or host.endswith((".local", ".internal", ".lan")):
        raise ValueError("This URL points to a local/private address and cannot be fetched.")
    port = parsed.port
    if port is not None and port not in (80, 443, 8080, 8000, 3000):
        raise ValueError("Only standard web ports are allowed (80/443).")
    try:
        infos = socket.getaddrinfo(host, port or (443 if parsed.scheme == "https" else 80),
                                   proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise ValueError("Could not resolve the host — check the URL.")
    if not infos or any(_ip_is_private(info[4][0]) for info in infos):
        raise ValueError("This URL resolves to a private/internal address and cannot be fetched.")


# ---------------------------------------------------------------------------
# In-process rate limiter (sliding window, per client IP)
# ---------------------------------------------------------------------------
class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str, limit: int, window: float = 60.0) -> tuple[bool, int, float]:
        """Return (allowed, remaining_in_window, retry_after_seconds)."""
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            while q and now - q[0] > window:
                q.popleft()
            if len(q) >= limit:
                retry = q[0] + window - now
                return False, 0, max(retry, 0.0)
            q.append(now)
            return True, limit - len(q), 0.0


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Per-IP sliding-window limits for API traffic (configurable limits).

    Applies a stricter limit under config.RATE_LIMIT_AI_PREFIX (/api/ai)
    because those endpoints call external LLM providers.
    """

    def __init__(self, app) -> None:
        super().__init__(app)
        self._limiter = SlidingWindowLimiter()

    def _client_ip(self, request: Request) -> str:
        fwd = request.headers.get("x-forwarded-for")
        if fwd:
            return fwd.split(",")[0].strip()
        return request.client.host if request.client else "unknown"

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        if not config.RATE_LIMIT_ENABLED or request.method == "OPTIONS":
            return await call_next(request)
        path = request.url.path
        limit = None
        if path.startswith(config.RATE_LIMIT_AI_PREFIX):
            limit = config.RATE_LIMIT_AI_PER_MINUTE
        elif path.startswith("/api/") and path != "/api/health":
            limit = config.RATE_LIMIT_PER_MINUTE
        if limit is None or limit <= 0:
            return await call_next(request)

        key = self._client_ip(request)
        allowed, remaining, retry_after = self._limiter.allow(key, limit)
        if not allowed:
            resp = JSONResponse(
                {"detail": "Rate limit exceeded — please try again shortly."},
                status_code=429,
            )
            resp.headers["Retry-After"] = str(int(math.ceil(retry_after)))
            return resp

        resp = await call_next(request)
        resp.headers["X-RateLimit-Remaining"] = str(max(remaining - 1, 0))
        return resp


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Set conservative response headers on every reply."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        resp = await call_next(request)
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        resp.headers.setdefault("Referrer-Policy", "no-referrer")
        resp.headers.setdefault("X-XSS-Protection", "0")
        resp.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=()",
        )
        return resp
