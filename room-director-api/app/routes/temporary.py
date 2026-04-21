"""
Temporary routes — reversibility scoring + temporary session management.

Endpoints:
  POST /design/reversibility/score  — how easy is transitioning old → new?
"""

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.models.schemas import AssembledScene

router = APIRouter()
log = logging.getLogger(__name__)


def _get_bridge(request: Request):
    return request.app.state.temporary_bridge


class ReversibilityRequest(BaseModel):
    old_scene: AssembledScene
    new_scene: AssembledScene


class ReversibilityResponse(BaseModel):
    available: bool
    score: Optional[float] = None
    interpretation: Optional[str] = None
    error: Optional[str] = None


@router.post("/reversibility/score", response_model=ReversibilityResponse)
async def score_reversibility(
    body: ReversibilityRequest, request: Request
) -> ReversibilityResponse:
    bridge = _get_bridge(request)
    result = bridge.score_reversibility(
        old_scene=body.old_scene.model_dump(),
        new_scene=body.new_scene.model_dump(),
    )
    return ReversibilityResponse(
        available=result.get("available", False),
        score=result.get("score"),
        interpretation=result.get("interpretation"),
        error=result.get("error"),
    )
