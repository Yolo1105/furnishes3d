"""
Suggestions route — /design/improve/ladder

Returns N ordered improvement steps for an existing scene. Each step is
the next marginal improvement (sorted by cumulative score gain), with
enough metadata for the frontend to preview or apply directly.
"""

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field

from app.models.schemas import AssembledScene
from app.routes.advanced import _room_config_from_scene

router = APIRouter()
log = logging.getLogger(__name__)


def _get_bridge(request: Request):
    return request.app.state.suggestions_bridge


class ImproveLadderRequest(BaseModel):
    scene: AssembledScene
    max_steps: int = Field(5, ge=1, le=10)


class LadderChange(BaseModel):
    piece_id: Optional[str] = None
    action: str = "move"
    new_position: Optional[Any] = None
    new_rotation: Optional[float] = None
    reason: str = ""


class LadderStep(BaseModel):
    step_number: int
    effort: str
    score_after: float
    improvement: float
    changes: List[LadderChange]
    description: str


class ImproveLadderResponse(BaseModel):
    available: bool
    steps: List[LadderStep]
    notes: List[str] = []
    error: Optional[str] = None


@router.post("/improve/ladder", response_model=ImproveLadderResponse)
async def improve_ladder(
    body: ImproveLadderRequest, request: Request
) -> ImproveLadderResponse:
    bridge = _get_bridge(request)
    room_config = _room_config_from_scene(body.scene)
    result = bridge.generate_ladder(
        scene_dict=body.scene.model_dump(),
        room_config=room_config,
        max_steps=body.max_steps,
    )
    return ImproveLadderResponse(
        available=result.get("available", False),
        steps=[LadderStep(**s) for s in result.get("steps", [])],
        notes=result.get("notes", []),
        error=result.get("error"),
    )
