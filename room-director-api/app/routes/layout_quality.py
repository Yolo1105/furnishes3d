"""
Layout-quality routes — /design/layout/*

Exposes per-component reward breakdowns + aggregate metrics.
Surfaces data from master's reward_components + v1's advanced_metrics.
"""

import logging
from fastapi import APIRouter, Request

from app.models.schemas import (
    LayoutMetricsRequest,
    LayoutMetricsResponse,
    LayoutScoreBreakdownRequest,
    LayoutScoreBreakdownResponse,
    ScoreComponent,
)
from app.services.layout_quality_bridge import LayoutQualityBridge

router = APIRouter()
log = logging.getLogger(__name__)


def _get_bridge(request: Request) -> LayoutQualityBridge:
    return request.app.state.layout_quality_bridge


@router.post("/layout/score-breakdown", response_model=LayoutScoreBreakdownResponse)
async def layout_score_breakdown(
    request: Request, body: LayoutScoreBreakdownRequest
) -> LayoutScoreBreakdownResponse:
    """Per-component reward breakdown (alignment, clearance, window, rotation)."""
    bridge = _get_bridge(request)
    scene_dict = body.scene.model_dump()
    room_config = {
        "room_width": body.scene.room.width_m,
        "room_height": body.scene.room.depth_m,
        "wall_height": body.scene.room.height_m,
        "doors": [],
        "windows": [],
    }
    # Shim openings into v2 format
    for o in body.scene.room.openings:
        entry = [o.x_offset, 0.0, o.width, 0.1]
        if o.kind == "door":
            room_config["doors"].append(entry)
        else:
            room_config["windows"].append(entry)

    result = bridge.score_breakdown(scene_dict, room_config)

    return LayoutScoreBreakdownResponse(
        components={
            k: ScoreComponent(**v) for k, v in result.get("components", {}).items()
        },
        total=result.get("total", 0),
        max_total=result.get("max_total", 0),
        normalized=result.get("normalized", 0),
    )


@router.post("/layout/metrics", response_model=LayoutMetricsResponse)
async def layout_metrics(
    request: Request, body: LayoutMetricsRequest
) -> LayoutMetricsResponse:
    """Aggregate metrics (density, balance, type_diversity, spacing)."""
    bridge = _get_bridge(request)
    scene_dict = body.scene.model_dump()
    room_config = {
        "room_width": body.scene.room.width_m,
        "room_height": body.scene.room.depth_m,
    }
    result = bridge.layout_metrics(scene_dict, room_config)
    return LayoutMetricsResponse(**result)


@router.get("/strategies")
async def list_strategies() -> dict:
    """
    Return the list of furniture types that have specialized placement
    strategies available (from master's generation/strategies/*).

    Even if the strategy registry is empty, we still enumerate the
    bundled modules so the UI can surface "12 strategies bundled".
    """
    try:
        # Import all strategy modules to trigger decorator registration
        from master_strategies import (  # noqa: F401
            bed_strategy, sofa_strategy, desk_strategy, chair_strategy,
            nightstand_strategy, table_strategy, wardrobe_strategy,
            bookshelf_strategy, coffee_table_strategy, dining_set_strategy,
            shoe_cabinet_strategy, tv_stand_strategy,
        )
        from generation.strategy_registry import list_strategies

        registered = list_strategies()
        return {
            "bundled": [
                "bed", "sofa", "desk", "chair", "nightstand", "table",
                "wardrobe", "bookshelf", "coffee_table", "dining_set",
                "shoe_cabinet", "tv_stand",
            ],
            "registered": [str(k).replace("FurnitureType.", "").lower() for k in registered.keys()],
            "count_bundled": 12,
            "count_registered": len(registered),
        }
    except Exception as e:
        return {"bundled": [], "registered": [], "count_bundled": 0, "count_registered": 0, "error": str(e)}
