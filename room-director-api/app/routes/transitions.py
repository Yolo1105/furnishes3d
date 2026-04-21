"""
Transitions routes — multi-purpose rooms + purpose conversion.

Endpoints:
  POST /design/multi-purpose/allocate     — split a room into zones
  POST /design/transition/plan            — plan purpose→purpose conversion
  GET  /design/purpose/{purpose}/requirements — what pieces does a purpose need?
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app.models.schemas import AssembledScene

router = APIRouter()
log = logging.getLogger(__name__)


def _get_bridge(request: Request):
    return request.app.state.transitions_bridge


class AllocateZonesRequest(BaseModel):
    purposes: List[str] = Field(..., min_length=1, max_length=5)
    room_width_m: float = Field(..., gt=0)
    room_depth_m: float = Field(..., gt=0)


class AllocateZonesResponse(BaseModel):
    available: bool
    zones: Dict[str, Any]
    error: Optional[str] = None


@router.post("/multi-purpose/allocate", response_model=AllocateZonesResponse)
async def allocate_zones(
    body: AllocateZonesRequest, request: Request
) -> AllocateZonesResponse:
    bridge = _get_bridge(request)
    result = bridge.allocate_zones(
        purposes=body.purposes,
        room_width=body.room_width_m,
        room_depth=body.room_depth_m,
    )
    return AllocateZonesResponse(
        available=result.get("available", False),
        zones=result.get("zones", {}),
        error=result.get("error"),
    )


class PlanTransitionRequest(BaseModel):
    scene: AssembledScene
    from_purpose: str
    to_purpose: str


class PlanTransitionResponse(BaseModel):
    available: bool
    plan: Dict[str, Any]
    error: Optional[str] = None


@router.post("/transition/plan", response_model=PlanTransitionResponse)
async def plan_transition(
    body: PlanTransitionRequest, request: Request
) -> PlanTransitionResponse:
    bridge = _get_bridge(request)
    result = bridge.plan_transition(
        scene_dict=body.scene.model_dump(),
        from_purpose=body.from_purpose,
        to_purpose=body.to_purpose,
    )
    return PlanTransitionResponse(
        available=result.get("available", False),
        plan=result.get("plan", {}),
        error=result.get("error"),
    )


class PurposeReqResponse(BaseModel):
    available: bool
    requirements: Dict[str, Any]
    error: Optional[str] = None


@router.get("/purpose/{purpose}/requirements", response_model=PurposeReqResponse)
async def get_purpose_requirements(
    purpose: str, request: Request
) -> PurposeReqResponse:
    bridge = _get_bridge(request)
    result = bridge.get_purpose_requirements(purpose)
    return PurposeReqResponse(
        available=result.get("available", False),
        requirements=result.get("requirements", {}),
        error=result.get("error"),
    )
