"""Security hardening tests: upload sniffing, sanitization, SSRF, rate
limiting, security headers, CORS and per-request file limits."""
from __future__ import annotations


import pytest

from .conftest import PDF_CT


# ---------------------------------------------------------------------------
# Magic-byte upload sniffing (unit level)
# ---------------------------------------------------------------------------
class TestValidateUpload:
    def test_real_pdf_ok(self, make_pdf):
        from app.security import validate_upload, validate_pdf_bytes

        pdf = make_pdf()
        assert validate_upload("doc.pdf", pdf) is None
        assert validate_pdf_bytes(pdf) is None

    def test_disguised_non_pdf_rejected(self, make_png):
        from app.security import validate_upload, validate_pdf_bytes

        png = make_png()
        assert validate_upload("evil.pdf", png) is not None
        assert validate_pdf_bytes(png) is not None

    def test_png_ok_pdf_rejected(self, make_pdf, make_png):
        from app.security import validate_upload

        assert validate_upload("img.png", make_png()) is None
        assert validate_upload("img.png", make_pdf()) is not None

    def test_unknown_extension_allowed_through(self, make_pdf):
        # routers enforce allowed types; sniffing only guards known exts
        from app.security import validate_upload

        assert validate_upload("doc.xyz", make_pdf()) is None


# ---------------------------------------------------------------------------
# API-level rejection of disguised uploads
# ---------------------------------------------------------------------------
class TestApiSniffing:
    def test_png_renamed_pdf_rejected(self, client, make_png):
        r = client.post(
            "/api/convert/rotate",
            files={"file": ("fake.pdf", make_png(), "image/png")},
            data={"degrees": "90"},
        )
        assert r.status_code == 400
        assert "not a valid PDF" in r.json()["detail"]

    def test_garbage_pdf_rejected_on_ai_endpoint(self, client):
        r = client.post("/api/ai/detect", files={"file": ("nope.pdf", b"PK\x03\x04 not a pdf", PDF_CT)})
        assert r.status_code == 400

    def test_empty_file_rejected(self, client):
        r = client.post("/api/convert/rotate", files={"file": ("empty.pdf", b"", PDF_CT)})
        assert r.status_code == 400

    def test_too_large_file_rejected(self, client, make_pdf, monkeypatch):
        from app.routers import convert

        monkeypatch.setattr(convert, "MAX_BYTES", 10)  # 10 bytes cap
        r = client.post("/api/convert/rotate", files={"file": ("big.pdf", make_pdf(), PDF_CT)})
        assert r.status_code == 413

    def test_too_many_files_rejected(self, client, make_pdf):
        pdf = make_pdf()
        r = client.post(
            "/api/convert/merge",
            files=[("files", (f"f{i}.pdf", pdf, PDF_CT)) for i in range(11)],
        )
        assert r.status_code == 413


# ---------------------------------------------------------------------------
# Filename sanitization
# ---------------------------------------------------------------------------
class TestSanitize:
    def test_sanitize_strips_paths(self):
        from app.security import sanitize_filename

        assert "/" not in sanitize_filename("../../etc/passwd")
        assert "\\" not in sanitize_filename("..\\..\\evil.pdf")
        assert sanitize_filename("..\\..\\evil.pdf").endswith(".pdf")

    def test_sanitize_keeps_unicode(self):
        from app.security import sanitize_filename

        assert sanitize_filename("résumé_2026.pdf") == "résumé_2026.pdf"

    def test_sanitize_empty(self):
        from app.security import sanitize_filename

        assert sanitize_filename("") != ""

    def test_upload_with_traversal_name_is_safe(self, client, make_pdf, tmp_path, monkeypatch):
        from app import config

        monkeypatch.setattr(config, "UPLOAD_DIR", tmp_path)
        # note: router module imported UPLOAD_DIR? no — it reads config at call time
        r = client.post(
            "/api/convert/rotate",
            files={"file": ("..\\..\\evil.pdf", make_pdf(), PDF_CT)},
            data={"degrees": "90"},
        )
        assert r.status_code == 200
        # only the sanitized name exists, nothing escaped the upload dir
        files = list(tmp_path.iterdir())
        assert len(files) == 1
        assert "evil.pdf" in files[0].name and ".." not in files[0].name


# ---------------------------------------------------------------------------
# SSRF guard
# ---------------------------------------------------------------------------
class TestSsrf:
    def test_assert_public_url_blocks_private(self, monkeypatch):
        from app import config
        from app.security import assert_public_url

        monkeypatch.setattr(config, "ALLOW_PRIVATE_URL_FETCH", False)
        for url in (
            "http://127.0.0.1/x",
            "http://localhost:3000/x",
            "http://10.0.0.1/x",
            "http://192.168.1.5/x",
            "http://169.254.169.254/latest/meta-data",
            "http://[::1]/x",
            "ftp://example.com/x",
        ):
            with pytest.raises(ValueError):
                assert_public_url(url)

    def test_assert_public_url_allows_when_flag_set(self, monkeypatch):
        from app import config
        from app.security import assert_public_url

        monkeypatch.setattr(config, "ALLOW_PRIVATE_URL_FETCH", True)
        assert_public_url("http://127.0.0.1:8199/page.html")  # no raise

    def test_html_to_pdf_blocks_private_when_guard_on(self, client, monkeypatch):
        import threading
        from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

        from app import config

        monkeypatch.setattr(config, "ALLOW_PRIVATE_URL_FETCH", False)

        class _Handler(SimpleHTTPRequestHandler):
            def log_message(self, *a):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f"http://127.0.0.1:{server.server_address[1]}/page.html"
            r = client.post("/api/convert/html-to-pdf", data={"url": url})
            # blocked before any fetch: 4xx/5xx, never a PDF
            assert r.status_code in (400, 422, 502)
            assert r.content[:5] != b"%PDF-"
        finally:
            server.shutdown()


# ---------------------------------------------------------------------------
# Rate limiting
# ---------------------------------------------------------------------------
class TestRateLimit:
    def _post(self, client, path, pdf, ip, **kw):
        kw.setdefault("headers", {})
        kw["headers"]["X-Forwarded-For"] = ip
        return client.post(path, files={"file": ("t.pdf", pdf, PDF_CT)}, **kw)

    def test_ai_rate_limit_429(self, client, make_pdf, monkeypatch):
        from app import config

        monkeypatch.setattr(config, "RATE_LIMIT_ENABLED", True)
        monkeypatch.setattr(config, "RATE_LIMIT_AI_PER_MINUTE", 2)
        pdf = make_pdf()
        for _ in range(2):
            r = self._post(client, "/api/ai/detect", pdf, "10.0.0.11")
            assert r.status_code == 200
        r3 = self._post(client, "/api/ai/detect", pdf, "10.0.0.11")
        assert r3.status_code == 429
        assert "Retry-After" in r3.headers
        # a different client IP is not limited
        assert self._post(client, "/api/ai/detect", pdf, "10.0.0.99").status_code == 200

    def test_general_api_rate_limit(self, client, make_pdf, monkeypatch):
        from app import config

        monkeypatch.setattr(config, "RATE_LIMIT_ENABLED", True)
        monkeypatch.setattr(config, "RATE_LIMIT_PER_MINUTE", 3)
        pdf = make_pdf()
        for _ in range(3):
            r = self._post(client, "/api/convert/rotate", pdf, "10.0.0.22", data={"degrees": "90"})
            assert r.status_code == 200
        r4 = self._post(client, "/api/convert/rotate", pdf, "10.0.0.22", data={"degrees": "90"})
        assert r4.status_code == 429

    def test_rate_limit_disabled_by_default(self, client):
        # config autouse fixture disables it — many rapid calls still pass
        from app import config

        assert config.RATE_LIMIT_ENABLED is False


# ---------------------------------------------------------------------------
# Security headers
# ---------------------------------------------------------------------------
class TestHeaders:
    def test_headers_present_on_api(self, client):
        r = client.get("/api/health")
        for h in ("x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy"):
            assert h in r.headers, f"missing {h}"
        assert r.headers["x-content-type-options"] == "nosniff"

    def test_headers_present_on_file_download(self, client, make_pdf):
        r = client.post("/api/convert/rotate", files={"file": ("t.pdf", make_pdf(), PDF_CT)}, data={"degrees": "90"})
        assert r.status_code == 200
        assert r.headers["x-content-type-options"] == "nosniff"


# ---------------------------------------------------------------------------
# CORS
# ---------------------------------------------------------------------------
class TestCors:
    def test_allowed_origin(self, client):
        r = client.options(
            "/api/ai/detect",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert r.headers.get("access-control-allow-origin") == "http://localhost:3000"

    def test_disallowed_origin(self, client):
        r = client.options(
            "/api/ai/detect",
            headers={
                "Origin": "https://evil.example.com",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert "access-control-allow-origin" not in r.headers
