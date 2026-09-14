# Threat Model

This document is the security threat model for the PDF toolkit. It follows the
common STRIDE framing and is written to be useful for review, not ceremonial.

Scope: the FastAPI backend (`backend/`), the Next.js frontend (`frontend/`),
and the trust boundaries between them. Third-party AI providers are out of
scope except where the app's handling of their responses creates risk.

## Assets

| Asset                        | Sensitivity                |
| ---------------------------- | -------------------------- |
| Uploaded documents           | User data; may be sensitive|
| AI provider API keys         | Secret; credentials        |
| Generated PDFs / outputs     | User data                  |
| Server filesystem            | Infrastructure             |
| Internal network addresses   | Infrastructure             |

## Trust boundaries

1. **Client ↔ Frontend.** The frontend is static and runs entirely in the
   browser; it holds no secrets. It is the entry point for all user traffic.
2. **Frontend ↔ Backend API.** Authenticated only by origin/network in the
   default deployment. The API must not assume the frontend is the only caller.
3. **Backend ↔ External URLs.** The `html→pdf` tool fetches arbitrary user-
   supplied URLs. This is the most sensitive outbound boundary.
4. **Backend ↔ AI providers.** Outbound API calls with document content;
   responses are treated as untrusted.

## Threats by STRIDE category

### Spoofing

- **T1: Caller impersonation.** Nothing in the API authenticates callers.
  *Mitigation:* rate limiting; deployment behind a network policy or API
  gateway; `TRUSTED_PROXY` handling for IP-derived limits.
  *Residual risk:* a public deployment with no gateway can be hammered — rate
  limits bound the damage but do not identify callers.

### Tampering

- **T2: Malicious uploads.** A user uploads an executable disguised as a PDF
  (e.g. HTML with a `.pdf` extension) so the backend embeds it into a
  generated document, or uploads a polyglot that confuses downstream parsers.
  *Mitigation:* magic-byte validation (`security.py:validate_upload`) rejects
  files whose content does not match their extension; the PDF path additionally
  requires a `%PDF` marker in the first chunk.
- **T3: Zip-slip / path traversal via output names.** Crafted filenames
  (`../../x.pdf`) could write outside the temp directory.
  *Mitigation:* all output paths are constructed inside per-request temp dirs
  from sanitized names (`sanitize_filename`); the temp dir itself is
  `tempfile.mkdtemp`-created and cleaned up.

### Repudiation

- **T4: Undeniable misuse.** Requests are not logged with identifying
  information beyond IP-derived data.
  *Mitigation:* access logs record method/path/status. For audit-grade
  repudiation guarantees you would need an auth layer — out of scope for the
  default deployment.

### Information disclosure

- **T5: SSRF via html→pdf.** The URL→PDF tool fetches user-supplied URLs; a
  malicious user can probe internal services (`169.254.169.254`, `localhost`,
  internal CIDRs).
  *Mitigation:* `_public_url_hook` blocks loopback/link-local/private ranges
  for all outbound fetches unless `PDF_TOOLS_BASE_URL` (the server's own
  internal address) is the target.
  *Residual risk:* DNS rebinding and IPv6 edge cases are handled at the hook
  level but not exhaustively tested against every resolver; keep the backend on
  a private network segment with egress firewalling.
- **T6: Error leakage.** Stack traces or internal paths leak to clients.
  *Mitigation:* routers return sanitized `{"detail": ...}` JSON; the app does
  not expose debug mode.
- **T7: Missing security headers.** Clickjacking, MIME sniffing, referrer
  leaks.
  *Mitigation:* `SecurityHeadersMiddleware` sets `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy`, and
  `X-XSS-Protection`.

### Denial of service

- **T8: Request flooding.** Unauthenticated endpoint abuse.
  *Mitigation:* sliding-window rate limiter keyed on client IP
  (`RATE_LIMIT_MAX` per `RATE_LIMIT_WINDOW`).
- **T9: Resource exhaustion via file size.** Huge uploads consume memory and
  disk.
  *Mitigation:* `MAX_UPLOAD_MB` enforced at the router layer; per-request temp
  dirs are bounded by the request lifecycle.
- **T10: Expensive tool amplification.** OCR/AI calls are slow and
  quota-consuming.
  *Mitigation:* rate limiting applies; AI tools fall back to rule-based
  answers when providers are unavailable so a provider outage degrades rather
  than errors.

### Elevation of privilege

- **T11: File write via crafted outputs.** If a tool ever writes user-
  controlled strings to paths derived from user input, path traversal could
  escalate to arbitrary file writes.
  *Mitigation:* all writes go through `sanitize_filename` + temp dirs; covered
  by tests in `tests/test_security.py`. This is the category to re-audit first
  when adding new tools.

## Dependency risks

- `pymupdf` parses untrusted PDFs — a parser CVE is a realistic RCE vector.
  *Mitigation:* pin versions in `requirements.txt`; the CI pipeline should
  upgrade dependencies deliberately and re-run the test suite (see
  `docs/testing.md`). Consider running the parser in a sandboxed worker if
  threat level warrants it.

## Validation and testing

- Automated checks live in `tests/test_security.py`: magic-byte rejection,
  sanitized filenames, rate limiting, security headers, SSRF block.
- The suite must stay green in CI (`python -m pytest tests/`) and on every
  dependency upgrade.

## Review checklist (use before release)

- [ ] `SECURITY_ENABLED` is on (default) and `TRUSTED_PROXY` set behind a proxy
- [ ] AI keys are stored in the environment, not in the repo
- [ ] Outbound egress is firewalled so html→pdf cannot reach internal ranges
- [ ] `MAX_UPLOAD_MB` is set to an acceptable value for the deployment
- [ ] `tests/test_security.py` passes
- [ ] Dependency versions are pinned and recently reviewed