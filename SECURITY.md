# Security

QV Convertly processes user documents, so security and privacy are treated as
first-class concerns. This page covers how to report issues and what
protections are built in.

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

- Email the maintainers directly (or use GitHub's
  [private vulnerability reporting](https://docs.github.com/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository)
  if enabled for this repo).
- Include: affected endpoint/area, a minimal repro, impact, and your
  suggested fix if you have one.
- We aim to acknowledge reports within 48 hours and ship a fix promptly.
- If you find a valid issue, we will credit you (unless you prefer to stay
  anonymous).

## Security posture

### Architecture

- **Client-side tools never touch a server.** Merge, split, rotate, watermark,
  images↔PDF, sign, edit and the other in-browser tools run with pdf.js /
  pdf-lib / WASM — files never leave the browser.
- **Server-side tools** process files in isolated temp directories
  (`backend/data/uploads`, `backend/data/outputs`) under unique random names,
  and old files are auto-purged after 2 hours.

### Hardening in place

| Area | Control |
|---|---|
| Upload validation | Size cap (`MAX_UPLOAD_MB`), per-request file-count cap, and **magic-byte sniffing** — a file's content must match its extension, so renamed executables/HTML can't be fed to converters as PDFs |
| Filename handling | Upload names are sanitized (no path components, no control chars) before they touch the filesystem or response headers |
| SSRF | `URL → PDF` refuses private/loopback/link-local/reserved IPs (and DNS resolutions of them). `ALLOW_PRIVATE_URL_FETCH=1` opts out for local dev/tests only |
| Rate limiting | In-process sliding-window per client IP: `RATE_LIMIT_PER_MINUTE` (all API), `RATE_LIMIT_AI_PER_MINUTE` (/api/ai, stricter because of external LLM calls). Disable with `RATE_LIMIT_ENABLED=false` |
| Response headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` — added to every response |
| CORS | Restricted to the configured origins (`CORS_ORIGINS`); the default allows only localhost dev origins |
| Secrets | AI keys and config come from env / `.env` (git-ignored). `.env.example` documents every variable |
| LLM calls | Providers are called with fixed prompts, JSON outputs are parsed defensively; a failure falls back to deterministic heuristics instead of crashing |
| Subprocesses | LibreOffice/Tesseract/Playwright are invoked with argv arrays (no shell interpolation) and timeouts |

### Data handling

- Uploaded files are **not kept**. Temp files are deleted after 2 hours by
  the lifespan cleanup; nothing is written to a database.
- AI providers only receive document text/images when an API key is
  configured and the user runs an AI tool. See the [privacy notes](https://github.com) /
  `/privacy` page.
- Outputs are served with a download filename stripped of any internal
  path prefixes.

### Reporting a data incident

Contact the maintainers with `[Data Incident]` in the subject. We will treat
it with the same priority as a vulnerability report.

## Threat model

See [`docs/threat-model.md`](docs/threat-model.md) for the full threat model —
assets, threats, and the controls that mitigate each one.