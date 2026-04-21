# v2_bundle/

This directory is where Furniture-Arrangement v2 gets mounted. It's kept empty in this repo — v2 is a separate codebase.

## Three ways to populate it

### 1. Symlink (recommended for local dev)
```bash
ln -s /path/to/your/Furniture-Arrangement-Generator-v2/. ./
```

### 2. Copy (for Docker builds)
```bash
cp -r /path/to/Furniture-Arrangement-Generator-v2/* ./
```

### 3. Git submodule (for version pinning)
```bash
git submodule add <v2-repo-url> v2_bundle
```

## What the service expects here

After mounting, this directory should contain:
```
v2_bundle/
├── nlp/
│   ├── intent_parser.py
│   ├── constraint_extractor.py
│   └── ...
├── generation/
│   └── sequential_wfc_generator.py
├── rules/
│   └── rule_engine.py
├── evaluation/
│   └── scorer.py
├── interfaces/
│   └── conversational_generator.py
├── core/
├── configs/
│   ├── aesthetic_profiles.yaml
│   ├── layout_archetypes.yaml
│   ├── lifestyle_profiles.yaml
│   └── ...
└── requirements.txt
```

## What if v2 isn't mounted?

The service runs in FALLBACK mode:
- `/design/intent` returns generic furniture lists
- `/design/layout` uses a simple grid placement
- `/design/refine` returns scene unchanged with a warning
- `/health` reports `v2_available: false`

Fallback mode is useful for:
- Frontend development (you don't need v2 to iterate on UI)
- CI tests
- Graceful degradation if v2 fails to import

## v2's Python dependencies

After mounting, install v2's deps:
```bash
pip install -r v2_bundle/requirements.txt
```

v2 uses Shapely (needs `libgeos-dev`), rtree, z3-solver, torch, yaml, numpy.
