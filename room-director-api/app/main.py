"""
Room Director API - FastAPI service wrapping Furniture-Arrangement v2.

Exposes HTTP endpoints for:
  - /design/intent      — user prompt → structured intent (v2 NLP + Claude)
  - /design/layout      — intent → placed scene graph (v2 RuleEngine + WFC)
  - /design/refine      — edit/swap/move a piece (v2 WhatIfAnalyzer)
  - /design/critique    — visual critique of a scene (Claude Vision)
  - /design/archetypes  — list of layout archetypes
  - /design/profiles    — list of lifestyle/aesthetic profiles

Design notes:
  * This service is stateless. Session state lives in the frontend.
  * All endpoints accept and return JSON matching the Pydantic models in
    app.models.schemas.
  * v2 is imported lazily — it's a heavy import chain and we don't want to
    pay startup cost until the first request.
  * For now, the v2 modules live in /v2_bundle next to this service. In
    production they'll be installed as a package or mounted volume.
"""

import logging
import os
import sys
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routes import advanced, benchmarks, budget, comparison, corrections, design, health, layout_quality, multi_agent, spatial_constraints, suggestions, temporary, transitions, versioning
from app.services.benchmarks_bridge import BenchmarksBridge
from app.services.budget_bridge import BudgetBridge
from app.services.color_drift_bridge import ColorDriftBridge
from app.services.comparison_bridge import ComparisonBridge
from app.services.layout_quality_bridge import LayoutQualityBridge
from app.services.suggestions_bridge import SuggestionsBridge
from app.services.temporary_bridge import TemporaryBridge
from app.services.transitions_bridge import TransitionsBridge
from app.services.v2_bridge import V2Bridge
from app.services.versioning_bridge import VersioningBridge


# ----------------------------------------------------------------------
# Logging
# ----------------------------------------------------------------------

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
log = logging.getLogger("room-director-api")


# ----------------------------------------------------------------------
# v2 path setup
# ----------------------------------------------------------------------

# Add v2_bundle to Python path so we can import v2 modules.
# This is a deliberate indirection — in production, v2 could be a pip
# package, a git submodule, or a mounted volume. The bridge isolates
# that decision.

V2_PATH = Path(__file__).parent.parent / "v2_bundle"
IDG_PATH = Path(__file__).parent.parent / "idg_bundle"
BUDGET_PATH = Path(__file__).parent.parent / "budget_bundle"

if V2_PATH.exists():
    sys.path.insert(0, str(V2_PATH))
    log.info(f"v2_bundle found at {V2_PATH}")

    # v2's sequential_wfc_generator reads 'configs/furniture_plan.yaml' as a
    # CWD-relative path at module import time. Cheapest fix: chdir into
    # v2_bundle at process start so imports resolve. We don't actually
    # need CWD for anything else.
    try:
        os.chdir(V2_PATH)
        log.info(f"CWD set to {V2_PATH} for v2 config resolution")
    except Exception as e:
        log.warning(f"Could not chdir to v2_bundle: {e}")
else:
    log.warning(
        f"v2_bundle not found at {V2_PATH}. "
        "Service will run in degraded mode (fallback only)."
    )

if IDG_PATH.exists():
    sys.path.insert(0, str(IDG_PATH))
    log.info(f"idg_bundle found at {IDG_PATH}")

if BUDGET_PATH.exists():
    sys.path.insert(0, str(BUDGET_PATH))
    log.info(f"budget_bundle found at {BUDGET_PATH}")

# colormath requires a deprecated numpy API — shim it back in for IDG v2.
try:
    import numpy as _np
    if not hasattr(_np, "asscalar"):
        _np.asscalar = lambda a: a.item()
except ImportError:
    pass


# ----------------------------------------------------------------------
# App lifecycle
# ----------------------------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize shared services at startup, clean up on shutdown."""
    log.info("Starting Room Director API")

    # Eagerly construct the v2 bridge so the first request doesn't pay
    # the import cost. If v2 isn't available, bridge enters fallback mode.
    bridge = V2Bridge()
    app.state.v2_bridge = bridge

    # Budget bridge loads the 10,500-row catalog at startup (~100ms).
    budget_bridge = BudgetBridge()
    app.state.budget_bridge = budget_bridge

    # Layout quality bridge - master reward components + v1 metrics
    layout_quality_bridge = LayoutQualityBridge()
    app.state.layout_quality_bridge = layout_quality_bridge

    # Color drift bridge - IDG CIEDE2000 + tint suggestions
    color_drift_bridge = ColorDriftBridge()
    app.state.color_drift_bridge = color_drift_bridge

    # Versioning bridge - in-memory per-session layout history
    versioning_bridge = VersioningBridge()
    app.state.versioning_bridge = versioning_bridge

    # Suggestions bridge - ImprovementLadder for "improve this layout"
    suggestions_bridge = SuggestionsBridge()
    app.state.suggestions_bridge = suggestions_bridge

    # Comparison bridge — compare + mix layouts (P2 #9)
    comparison_bridge = ComparisonBridge()
    app.state.comparison_bridge = comparison_bridge

    # Transitions bridge — multi-purpose rooms + purpose conversions (P2 #10)
    transitions_bridge = TransitionsBridge()
    app.state.transitions_bridge = transitions_bridge

    # Benchmarks bridge — canonical reference layouts (P2 #11)
    benchmarks_bridge = BenchmarksBridge()
    app.state.benchmarks_bridge = benchmarks_bridge

    # Temporary bridge — reversibility scoring + temp session mgmt (Turn 39)
    temporary_bridge = TemporaryBridge()
    app.state.temporary_bridge = temporary_bridge

    log.info(
        f"v2 bridge ready (v2_available={bridge.v2_available}), "
        f"budget bridge ready (available={budget_bridge.available}), "
        f"layout quality bridge ready (available={layout_quality_bridge.available}), "
        f"color drift bridge ready (available={color_drift_bridge.available}), "
        f"versioning bridge ready (available={versioning_bridge.available}), "
        f"suggestions bridge ready (available={suggestions_bridge.available})"
    )
    yield
    log.info("Shutting down Room Director API")


# ----------------------------------------------------------------------
# App construction
# ----------------------------------------------------------------------

app = FastAPI(
    title="Room Director API",
    description=(
        "HTTP facade over the Furniture-Arrangement v2 Python backend. "
        "Accepts user prompts, returns placed scene graphs suitable for "
        "3D rendering in the Room Director Next.js frontend."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

# CORS — in production, restrict origins to the Next.js deploy URL.
# For local dev, allow localhost on common ports.
allowed_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:3000,http://localhost:3001",
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in allowed_origins],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


# ----------------------------------------------------------------------
# Routes
# ----------------------------------------------------------------------

app.include_router(health.router, tags=["meta"])
app.include_router(design.router, prefix="/design", tags=["design"])
app.include_router(advanced.router, prefix="/design", tags=["design-advanced"])
app.include_router(budget.router, prefix="/design/budget", tags=["design-budget"])
app.include_router(layout_quality.router, prefix="/design", tags=["design-quality"])
app.include_router(corrections.router, prefix="/design", tags=["design-corrections"])
app.include_router(versioning.router, prefix="/design", tags=["design-versioning"])
app.include_router(suggestions.router, prefix="/design", tags=["design-suggestions"])
app.include_router(multi_agent.router, prefix="/design", tags=["design-multi-agent"])
app.include_router(comparison.router, prefix="/design", tags=["design-comparison"])
app.include_router(transitions.router, prefix="/design", tags=["design-transitions"])
app.include_router(benchmarks.router, prefix="/design", tags=["design-benchmarks"])
app.include_router(spatial_constraints.router, prefix="/design", tags=["design-constraints"])
app.include_router(temporary.router, prefix="/design", tags=["design-temporary"])


# ----------------------------------------------------------------------
# Dev entry point
# ----------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=int(os.getenv("PORT", 8000)),
        reload=os.getenv("RELOAD", "false").lower() == "true",
    )
