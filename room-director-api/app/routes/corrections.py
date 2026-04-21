"""
Scale + color drift correction routes.

POST /design/scale/check        — per-piece scale sanity
POST /design/color/analyze      — per-piece ΔE drift from palette
POST /design/color/suggest-tints — per-piece Three.js tint suggestions
"""

import logging
from typing import Any, Dict, List

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app.services.color_drift_bridge import ColorDriftBridge
from app.services.scale_correction import check_scale

router = APIRouter()
log = logging.getLogger(__name__)


class ScaleCheckItem(BaseModel):
    piece_id: str
    category: str
    actual_length: float = Field(..., gt=0)
    actual_width: float = Field(..., gt=0)
    actual_height: float = Field(..., gt=0)


class ScaleCheckRequest(BaseModel):
    items: List[ScaleCheckItem]


class ScaleCheckResult(BaseModel):
    piece_id: str
    category: str
    expected_length: float | None = None
    expected_width: float | None = None
    expected_height: float | None = None
    ratio_length: float
    ratio_width: float
    ratio_height: float
    suggested_scale: float
    is_in_tolerance: bool
    dominant_axis_ratio: float
    notes: str | None = None


class ScaleCheckResponse(BaseModel):
    results: List[ScaleCheckResult]
    n_corrections_needed: int


@router.post("/scale/check", response_model=ScaleCheckResponse)
async def scale_check(body: ScaleCheckRequest) -> ScaleCheckResponse:
    """Per-piece scale sanity check with suggested correction factors."""
    results: List[ScaleCheckResult] = []
    n_corrections = 0
    for item in body.items:
        r = check_scale(
            item.category, item.actual_length, item.actual_width, item.actual_height
        )
        if not r.get("is_in_tolerance", True):
            n_corrections += 1
        results.append(
            ScaleCheckResult(
                piece_id=item.piece_id,
                category=item.category,
                **r,
            )
        )
    return ScaleCheckResponse(results=results, n_corrections_needed=n_corrections)


class SampledColor(BaseModel):
    piece_id: str
    dominant_hex: str


class ColorAnalyzeRequest(BaseModel):
    sampled_colors: List[SampledColor]
    palette: Dict[str, str]


class ColorAnalyzePiece(BaseModel):
    piece_id: str
    dominant_hex: str
    closest_palette_key: str | None = None
    closest_palette_hex: str = ""
    delta_e: float
    drift_level: str


class ColorAnalyzeResponse(BaseModel):
    pieces: List[ColorAnalyzePiece]
    average_delta_e: float
    max_delta_e: float
    palette_coherence_score: float


def _get_bridge(request: Request) -> ColorDriftBridge:
    return request.app.state.color_drift_bridge


@router.post("/color/analyze", response_model=ColorAnalyzeResponse)
async def color_analyze(body: ColorAnalyzeRequest, request: Request) -> ColorAnalyzeResponse:
    """Compute ΔE drift from palette per piece."""
    bridge = _get_bridge(request)
    sampled_dicts = [s.model_dump() for s in body.sampled_colors]
    result = bridge.analyze_drift(sampled_dicts, body.palette)
    return ColorAnalyzeResponse(**result)


class ColorTintRequest(BaseModel):
    sampled_colors: List[SampledColor]
    palette: Dict[str, str]
    strength: float = Field(0.4, ge=0, le=1, description="0=no nudge, 1=full replace")


class ColorTint(BaseModel):
    piece_id: str
    current_hex: str
    target_hex: str
    tint_rgb: List[float]
    tint_hex: str
    nudged_hex: str
    delta_e_before: float


class ColorTintResponse(BaseModel):
    tints: List[ColorTint]
    strength: float


@router.post("/color/suggest-tints", response_model=ColorTintResponse)
async def color_suggest_tints(body: ColorTintRequest, request: Request) -> ColorTintResponse:
    """Per-piece Three.js tint suggestions."""
    bridge = _get_bridge(request)
    sampled_dicts = [s.model_dump() for s in body.sampled_colors]
    result = bridge.suggest_tints(sampled_dicts, body.palette, body.strength)
    return ColorTintResponse(**result)
