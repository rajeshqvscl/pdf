"""Minimal multi-provider LLM client (Gemini / OpenAI-compatible).

Uses plain HTTP so no extra SDK dependencies are needed. Every call is
guarded — if no API key is configured or the network call fails, callers
fall back to deterministic heuristics instead of crashing.
"""
from __future__ import annotations

import base64
import json
import re

import httpx

from .. import config


class LLMUnavailable(Exception):
    """Raised when no provider is configured or the call failed."""


def _gemini(prompt: str, images: list[bytes] | None, max_tokens: int) -> str:
    if not config.GEMINI_API_KEY:
        raise LLMUnavailable("no gemini key")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent"
    parts: list[dict] = [{"text": prompt}]
    for img in images or []:
        parts.append(
            {
                "inline_data": {
                    "mime_type": "image/png",
                    "data": base64.b64encode(img).decode(),
                }
            }
        )
    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {"temperature": 0.3, "maxOutputTokens": 4096},
    }
    resp = httpx.post(
        url,
        params={"key": config.GEMINI_API_KEY},
        json=payload,
        timeout=180,
    )
    resp.raise_for_status()
    data = resp.json()
    try:
        return data["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError):
        raise LLMUnavailable("empty gemini response")


def _openai(prompt: str, images: list[bytes] | None, max_tokens: int) -> str:
    if not config.OPENAI_API_KEY:
        raise LLMUnavailable("no openai key")
    content: list[dict] = [{"type": "text", "text": prompt}]
    for img in images or []:
        content.append(
            {
                "type": "image_url",
                "image_url": {
                    "url": f"data:image/png;base64,{base64.b64encode(img).decode()}"
                },
            }
        )
    payload = {
        # image calls (OCR / scanned docs) must go to a vision-capable model
        "model": config.OPENAI_VISION_MODEL if images else config.OPENAI_MODEL,
        "messages": [{"role": "user", "content": content}],
        "temperature": 0.3,
        "max_tokens": max_tokens,
    }
    # retry transient failures (rate limits / 5xx) with backoff. On 429 we
    # honour the provider's reset header (x-ratelimit-reset-tokens) so the
    # call waits out the window instead of hammering and giving up.
    import time

    last_err: Exception | None = None
    for attempt in range(5):
        resp = httpx.post(
            f"{config.OPENAI_BASE_URL}/chat/completions",
            headers={"Authorization": f"Bearer {config.OPENAI_API_KEY}"},
            json=payload,
            timeout=240,
        )
        if resp.status_code == 200:
            data = resp.json()
            try:
                return data["choices"][0]["message"]["content"]
            except (KeyError, IndexError):
                raise LLMUnavailable("empty openai response")
        if resp.status_code in (429, 500, 502, 503, 504):
            last_err = LLMUnavailable(f"openai http {resp.status_code}")
            wait = 2 * (attempt + 1)
            try:
                reset = float(resp.headers.get("x-ratelimit-reset-tokens", "0"))
                if reset > 0:
                    wait = reset + 2
            except (TypeError, ValueError):
                pass
            time.sleep(min(wait, 90))
            continue
        resp.raise_for_status()
    raise last_err or LLMUnavailable("openai request failed")


_THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)


def _strip_think(text: str) -> str:
    """Remove reasoning blocks (<think>…) that some models leak into output."""
    return _THINK_RE.sub("", text).strip()


async def complete(
    prompt: str,
    images: list[bytes] | None = None,
    prefer: str = "auto",
    max_tokens: int = 4096,
) -> str:
    """Get an LLM completion. Raises LLMUnavailable when nothing works."""
    providers = {"gemini": _gemini, "openai": _openai}
    order = ["gemini", "openai"] if prefer == "auto" else [prefer]
    # try preferred providers first, then whatever else is configured
    order += [p for p in providers if p not in order]
    errors: list[str] = []
    for p in order:
        try:
            return _strip_think(
                await _run_in_thread(providers[p], prompt, images, max_tokens)
            )
        except Exception as e:  # noqa: BLE001 - any provider failure -> try next
            errors.append(f"{p}: {e}")
    raise LLMUnavailable("; ".join(errors) or "no providers configured")


async def _run_in_thread(fn, prompt: str, images: list[bytes] | None, max_tokens: int) -> str:
    import asyncio

    return await asyncio.to_thread(fn, prompt, images, max_tokens)


async def extract_json(prompt: str, images: list[bytes] | None = None) -> dict | None:
    """Ask the model for strict JSON; return None on any failure."""
    wrapped = (
        "Return ONLY valid JSON, no markdown fences, no commentary.\n\n" + prompt
    )
    try:
        raw = await complete(wrapped, images=images, prefer="auto")
        raw = raw.strip()
        if raw.startswith("```"):
            raw = raw.strip("`")
            if raw.startswith("json"):
                raw = raw[4:]
        return json.loads(raw)
    except Exception:
        return None
