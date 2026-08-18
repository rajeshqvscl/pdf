"""Bundled Noto fonts used for translated / OCR text layers.

Fonts live in ``app/static/fonts/`` (Noto Sans, OFL licensed) so text in
Hindi, Bengali, Arabic and other scripts renders correctly instead of tofu
boxes. Latin + Cyrillic + Greek are covered by Noto Sans itself.
"""
from __future__ import annotations

from pathlib import Path

FONT_DIR = Path(__file__).resolve().parent.parent / "static" / "fonts"

FONTS: dict[str, Path] = {
    "latin": FONT_DIR / "NotoSans-Regular.ttf",
    "devanagari": FONT_DIR / "NotoSansDevanagari-Regular.ttf",
    "bengali": FONT_DIR / "NotoSansBengali-Regular.ttf",
    "arabic": FONT_DIR / "NotoSansArabic-Regular.ttf",
}

# target language code -> font key (everything else falls back to latin)
LANG_FONT: dict[str, str] = {
    "hi": "devanagari",  # Hindi
    "mr": "devanagari",  # Marathi
    "ne": "devanagari",  # Nepali
    "sa": "devanagari",  # Sanskrit
    "bn": "bengali",  # Bengali
    "as": "bengali",  # Assamese
    "ar": "arabic",  # Arabic
    "fa": "arabic",  # Persian
    "ur": "arabic",  # Urdu
}

# ISO 639-1 -> human label for the translate tool
LANGS: dict[str, str] = {
    "hi": "Hindi",
    "en": "English",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "pt": "Portuguese",
    "ru": "Russian",
    "ar": "Arabic",
    "bn": "Bengali",
}

# scripts that the OCR text layer should use, detected from the recognized text
_SCRIPT_MARKERS = (
    ("\u0900-\u097f", "devanagari"),  # Devanagari (Hindi etc.)
    ("\u0980-\u09ff", "bengali"),  # Bengali / Assamese
    ("\u0600-\u06ff", "arabic"),  # Arabic
)


def font_for_text(text: str) -> str:
    """Pick the font key whose script appears in the given text."""
    import re

    for rng, key in _SCRIPT_MARKERS:
        if re.search(f"[{rng}]", text):
            return key
    return "latin"
