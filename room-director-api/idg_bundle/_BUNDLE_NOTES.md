# idg_bundle/

Mount your **Interior-Design-Generator** repo here. Same pattern as
`v2_bundle/` but for the color + budget engine.

## Three ways to populate

### 1. Symlink (recommended for local dev)
```bash
ln -s /path/to/your/Interior-Design-Generator/. ./
```

### 2. Copy (for Docker builds)
```bash
cp -r /path/to/Interior-Design-Generator/* ./
```

### 3. Git submodule
```bash
git submodule add <idg-repo-url> idg_bundle
```

## What the service expects

After mounting, this directory should contain:
```
idg_bundle/
├── color_processing.py
├── color_ranges.py
├── optimization.py         (knapsack B&B, GA, SA)
├── recommendation.py
├── scoring.py
├── data_models.py
├── fallback_mechanism.py
├── input_validation.py
└── requirements.txt        (includes colormath, faker)
```

## What endpoints this unlocks

These endpoints work only when IDG is mounted:
- `POST /design/color-harmonize` — CIEDE2000 ΔE + per-piece tint correction
- `POST /design/budget-optimize` — knapsack/GA/SA catalog optimization

Without IDG mounted, these endpoints return stub responses (non-crashing)
so the rest of the service keeps working.

## Dependencies

IDG needs:
```bash
pip install -r idg_bundle/requirements.txt
# Specifically: colormath, faker, numpy
```

If you see `ModuleNotFoundError: colormath`, the endpoints will fall back.
