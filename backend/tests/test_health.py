"""Health, root, and OpenAPI smoke tests."""
from __future__ import annotations


def test_root(client):
    r = client.get("/")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["docs"] == "/docs"


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["ai_configured"] is False  # keys blanked in tests
    assert isinstance(body["providers"], list)


def test_health_reports_providers_when_keys_present(client, monkeypatch):
    from app import config

    monkeypatch.setattr(config, "GEMINI_API_KEY", "test-gemini")
    monkeypatch.setattr(config, "OPENAI_API_KEY", "test-openai")
    r = client.get("/api/health")
    body = r.json()
    assert body["ai_configured"] is True
    assert set(body["providers"]) == {"gemini", "openai"}


def test_openapi_has_all_tool_paths(client):
    r = client.get("/openapi.json")
    assert r.status_code == 200
    paths = r.json()["paths"]
    for p in (
        "/api/convert/merge",
        "/api/convert/split",
        "/api/convert/pdf-to-pdfa",
        "/api/convert/compare",
        "/api/convert/ocr-searchable",
        "/api/convert/remove-blank-pages",
        "/api/convert/html-to-pdf",
        "/api/ai/ocr",
        "/api/ai/chat",
    ):
        assert p in paths, f"missing {p}"


def test_unknown_route_404(client):
    assert client.get("/api/nope").status_code == 404
