"""
Comparison routes — /design/compare, /design/mix

Pairs with the frontend's Variants grid to let users compare multiple
layouts and merge the best features from two of them.
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.models.schemas import AssembledScene

router = APIRouter()
log = logging.getLogger(__name__)


def _get_bridge(request: Request):
    return request.app.state.comparison_bridge


class CompareRequest(BaseModel):
    scenes: List[AssembledScene]
    names: Optional[List[str]] = None


class CompareResponse(BaseModel):
    available: bool
    report: Dict[str, Any]
    error: Optional[str] = None


@router.post("/compare", response_model=CompareResponse)
async def design_compare(
    body: CompareRequest, request: Request
) -> CompareResponse:
    """Compare N scenes side-by-side. Returns scores + differences."""
    bridge = _get_bridge(request)
    result = bridge.compare(
        scenes=[s.model_dump() for s in body.scenes],
        names=body.names,
    )
    return CompareResponse(
        available=result.get("available", False),
        report=result.get("report", {}),
        error=result.get("error"),
    )


class MixRequest(BaseModel):
    scene_a: AssembledScene
    scene_b: AssembledScene
    keep_from_a: List[str]


class MixResponse(BaseModel):
    available: bool
    mixed_scene: Optional[Dict[str, Any]] = None
    error: Optional[str] = None


@router.post("/mix", response_model=MixResponse)
async def design_mix(body: MixRequest, request: Request) -> MixResponse:
    """Combine features from two scenes by piece-id."""
    bridge = _get_bridge(request)
    result = bridge.mix(
        scene_a=body.scene_a.model_dump(),
        scene_b=body.scene_b.model_dump(),
        keep_from_a=body.keep_from_a,
    )
    return MixResponse(
        available=result.get("available", False),
        mixed_scene=result.get("mixed_scene"),
        error=result.get("error"),
    )
