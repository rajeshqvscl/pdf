# SDLC & Quality Gates

How changes to QV Convertly move from idea to production.

## Lifecycle

1. **Plan** — requirements live in [requirements.md](requirements.md). New
   features should update it (scope, acceptance criteria).
2. **Develop** — small, focused commits. Backend in `backend/`, frontend in
   `frontend/`.
3. **Verify** — every change must pass the quality gates below before merge.
4. **Release** — push to `main`; Render deploys automatically
   (see [deployment.md](deployment.md)).

## Quality gates (CI)

GitHub Actions runs on every push / PR
([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)):

| Job | Commands | Failures catch |
|---|---|---|
| Backend lint | `ruff check .` | unused imports, dead code, syntax issues |
| Backend tests | `pytest` (76 tests) | broken endpoints, regressions |
| Backend regression | `python check_tools.py` | every live endpoint incl. advanced tools |
| Frontend typecheck | `tsc --noEmit` | type errors |
| Frontend lint | `eslint .` | React/Next.js anti-patterns, unused code |
| Frontend build | `next build` | compile/prerender failures |

Run locally:

```bash
# backend
cd backend
python -m pip install -r requirements-dev.txt
ruff check .
python -m pytest
python check_tools.py

# frontend
cd frontend
npm ci
npm run typecheck
npm run lint
npm run build
```

## Conventions

- **Python:** Ruff with `pyproject.toml` (line length 120, E4/E7/E9 + F rules).
  `ruff format` config is included for those who want auto-formatting.
- **TypeScript/React:** `eslint.config.mjs` extends `next/core-web-vitals` and
  `next/typescript`. Run `npm run lint` before pushing.
- **Tests:** endpoint tests live in `backend/tests/` and must stay offline /
  key-independent (AI providers are mocked or fall back to heuristics).

## Change process

1. Branch from `main`: `git checkout -b feat/your-change`
2. Make the change, run the gates.
3. Open a PR → CI runs the gates → merge when green.
4. Keep `docs/` in sync when behaviour or configuration changes.