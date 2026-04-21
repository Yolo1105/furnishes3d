"""
POST /design/constraint/evaluate — evaluate one spatial constraint between
two objects. Used as a fallback when v2's rule engine can't ground a
particular relation, or when the frontend wants to preview valid placement
windows for a proposed piece.
"""

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.services.spatial_constraints import (
    CONSTRAINT_REGISTRY,
    evaluate_constraint,
)

router = APIRouter()
log = logging.getLogger(__name__)


class ConstraintObject(BaseModel):
    new_object_id: str
    size_in_meters: Dict[str, float] = Field(
        ..., description="{length, width, height}"
    )
    position: Dict[str, float] = Field(
        default_factory=lambda: {"x": 0.0, "y": 0.0, "z": 0.0}
    )
    rotation: Dict[str, float] = Field(
        default_factory=lambda: {"z_angle": 0.0}
    )


class EvaluateConstraintRequest(BaseModel):
    relation: str = Field(
        ...,
        description="One of: on, under, left_of, right_of, in_front_of, behind, above, in_corner",
    )
    obj_a: ConstraintObject
    obj_b: ConstraintObject
    is_adjacent: bool = False
    is_on_floor: bool = True
    room_dimensions: Optional[Dict[str, float]] = None


class EvaluateConstraintResponse(BaseModel):
    available: bool
    ranges: Optional[Dict[str, float]] = None
    error: Optional[str] = None


@router.post("/constraint/evaluate", response_model=EvaluateConstraintResponse)
async def evaluate(req: EvaluateConstraintRequest) -> EvaluateConstraintResponse:
    """Compute valid position ranges for obj_a under the given relation to obj_b."""
    if req.relation not in CONSTRAINT_REGISTRY:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown relation '{req.relation}'. Known: {list(CONSTRAINT_REGISTRY.keys())}",
        )

    try:
        ranges = evaluate_constraint(
            relation=req.relation,
            obj_A=req.obj_a.model_dump(),
            obj_B=req.obj_b.model_dump(),
            is_adjacent=req.is_adjacent,
            is_on_floor=req.is_on_floor,
            room_dimensions=req.room_dimensions,
        )
        return EvaluateConstraintResponse(available=True, ranges=ranges)
    except Exception as e:
        log.exception("evaluate_constraint failed")
        return EvaluateConstraintResponse(available=False, error=str(e))


class ListConstraintsResponse(BaseModel):
    relations: list[str]


@router.get("/constraint/list", response_model=ListConstraintsResponse)
async def list_relations() -> ListConstraintsResponse:
    """Return the list of supported spatial relations."""
    return ListConstraintsResponse(relations=list(CONSTRAINT_REGISTRY.keys()))
