# Room Director API (backend)

Python 3.11+ FastAPI service. Bundles the Furniture-Arrangement-Generator v2/master research code + Interior-Design-Generator + budget optimizer + IDesign spatial constraints, exposes them through HTTP endpoints consumed by the Next.js frontend.

**For architecture, setup, and usage → see the root `README.md`** (one directory up).

## Quick commands

```bash
# From this directory:
python3.12 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
python3 -m pytest tests/          # 70 tests
uvicorn app.main:app --reload --port 8000
```

## Key files

- `app/main.py` — FastAPI app factory, bridge registration
- `app/routes/*.py` — 13 route modules (design, benchmarks, budget, compare, etc.)
- `app/services/*.py` — 12 bridge modules + shims + helpers
- `v2_bundle/`, `idg_bundle/`, `budget_bundle/` — vendored research code
- `tests/test_api.py` — 70 pytest tests

## Environment variables the backend reads

- `ANTHROPIC_API_KEY` — Claude API (optional, service still runs without it in degraded mode)
- `BUDGET_CATALOG_SIZE` — `small` (10,501 rows, default) or `large` (91,801 rows)
- `BUDGET_CATALOG_PATH` — absolute path to a custom CSV

The backend does NOT read `FAL_API_KEY`. All fal.ai calls happen in the Next.js frontend.

## Health check

```bash
curl http://localhost:8000/health
# {"status":"healthy","v2_available":true,"claude_enabled":true}
```
