"""Embedded ICC color profiles for PDF/A conversion.

The sRGB profile below is a compact ICC v2 display profile (456 bytes) from
the Compact-ICC-Profiles project (public domain / CC0). ICC v2 profiles are
valid for all PDF/A levels (1b, 2b, 3b), so a single profile covers them all.
"""
from __future__ import annotations

import base64

# sRGB v2.1 (mntr / RGB), 456 bytes
_SRGB_V2_B64 = (
    "AAAByGxjbXMCEAAAbW50clJHQiBYWVogB+IAAwAUAAkADgAdYWNzcE1TRlQAAAAAc2F3c2N0cmwA"
    "AAAAAAAAAAAAAAAAAPbWAAEAAAAA0y1oYW5knZEAPUCAsD1AdCyBnqUijgAAAAAAAAAAAAAAAAAA"
    "AAAAAAAAAAAAAAAAAAAAAAAJZGVzYwAAAPAAAABfY3BydAAAAQwAAAAMd3RwdAAAARgAAAAUclhZ"
    "WgAAASwAAAAUZ1hZWgAAAUAAAAAUYlhZWgAAAVQAAAAUclRSQwAAAWgAAABgZ1RSQwAAAWgAAABg"
    "YlRSQwAAAWgAAABgZGVzYwAAAAAAAAAFdVJHQgAAAAAAAAAAAAAAAHRleHQAAAAAQ0MwAFhZWiAA"
    "AAAAAADzVAABAAAAARbJWFlaIAAAAAAAAG+gAAA48gAAA49YWVogAAAAAAAAYpYAALeJAAAY2lhZ"
    "WiAAAAAAAAAkoAAAD4UAALbEY3VydgAAAAAAAAAqAAAAfAD4AZwCdQODBMkGTggSChgMYg70Ec8U"
    "9hhqHC4gQySsKWoufjPrObM/1kZXTTZUdlwXZB1shnVWfo2ILJI2nKunjLLbvpnKx9dl5Hfx+f//"
)

SRGB_V2 = base64.b64decode(_SRGB_V2_B64)

assert SRGB_V2[36:40] == b"acsp", "embedded ICC profile is corrupt"
