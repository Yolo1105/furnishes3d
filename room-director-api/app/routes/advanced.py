"""
Advanced design endpoints — wires the v2 capabilities V2Bridge didn't cover,
and the Interior-Design-Generator color + budget engines.

Endpoints added in Turn 6:
  POST /design/clarify          — ClarificationEngine
  POST /design/explain          — ExplanationGenerator + ReasoningTracker
  POST /design/infeasibility    — FeasibilityExplainer
  POST /design/what-if/add      — WhatIfAnalyzer.analyze_addition
  POST /design/what-if/remove   — WhatIfAnalyzer.analyze_removal
  POST /design/what-if/replace  — WhatIfAnalyzer.analyze_replacement
  POST /design/improve          — IssueDetector + ImprovementSuggester
  POST /design/refine/v2        — real RefinementHandler (replaces stub)
  POST /design/color-harmonize  — Interior-Design-Generator CIEDE2000
  POST /design/budget-optimize  — Interior-Design-Generator knapsack/GA/SA

The existing /design/refine (simple stub) is left untouched so the Turn 1
frontend still works. Turn 6-aware clients should use /design/refine/v2.
"""

import logging
from typing import Any, Dict

from fastapi import APIRouter, HTTPException, Request

from app.models.schemas import (
    BudgetOptimizeRequest,
    BudgetOptimizeResponse,
    ClarifyRequest,
    ClarifyResponse,
    ColorHarmonizeRequest,
    ColorHarmonizeResponse,
    ExplainRequest,
    ExplainResponse,
    ImproveRequest,
    ImproveResponse,
    InfeasibilityRequest,
    InfeasibilityResponse,
    RefineRequestV2,
    RefineResponse,
    WhatIfAdditionRequest,
    WhatIfRemovalRequest,
    WhatIfReplacementRequest,
    WhatIfResponse,
    AssembledScene,
)
from app.services.v2_advanced import (
    ClarificationService,
    ExplanationService,
    ImprovementService,
    RefinementService,
    WhatIfService,
)
from app.services.idg_bridge import BudgetService, ColorService

log = logging.getLogger(__name__)
router = APIRouter()


def _room_config_from_scene(scene: AssembledScene) -> Dict[str, Any]:
    """
    Produce v2's room_config dict from our AssembledScene.

    v2's SingleItemPlacer calls `room_config.get("doors", [[0, 0]])[0]` —
    that default only fires when the key is MISSING, not when the value
    is an empty list. Passing `[]` explicitly causes IndexError: list
    index out of range. To avoid this, we:
      1. Convert our wall-based openings into v2's (x, y, w, h) format
      2. If there are no doors after conversion, seed a sentinel door at
         the room's south wall center (x=width/2, y=0) so v2's pathfinding
         has something to anchor against.
    """
    width = float(scene.room.width_m)
    depth = float(scene.room.depth_m)

    def _opening_xy(kind: str) -> list:
        out = []
        for o in scene.room.openings:
            if o.kind != kind:
                continue
            # Map wall position to (x, y, w, h). v2 uses a 2D footprint
            # where x runs along width and y runs along depth.
            w = float(o.width)
            off = float(o.x_offset)
            # Depth (thickness of the opening in the wall) is tiny; we use 0.1
            if o.wall == "south":
                out.append([off, 0.0, w, 0.1])
            elif o.wall == "north":
                out.append([off, max(0.0, depth - 0.1), w, 0.1])
            elif o.wall == "west":
                out.append([0.0, off, 0.1, w])
            elif o.wall == "east":
                out.append([max(0.0, width - 0.1), off, 0.1, w])
        return out

    doors = _opening_xy("door")
    windows = _opening_xy("window")

    # v2 crashes on empty doors[]. Seed at south wall center.
    if not doors:
        doors = [[width / 2, 0.0, 0.9, 0.1]]

    return {
        "room_width": width,
        "room_height": depth,
        "wall_height": float(scene.room.height_m),
        "doors": doors,
        "windows": windows,
        "shape": scene.room.shape,
    }


# ======================================================================
# /design/clarify
# ======================================================================


@router.post("/clarify", response_model=ClarifyResponse)
async def clarify(req: ClarifyRequest) -> ClarifyResponse:
    """
    Check whether the intent is ambiguous and produce clarification questions.

    Call this after /design/intent if the response's needs_clarification
    is True. Users get actionable questions like "Do you want a single
    or double bed?" instead of generic input.
    """
    service = ClarificationService()
    result = service.check(req.intent)
    return ClarifyResponse(
        needs_clarification=result["needs_clarification"],
        questions=result["questions"],
    )


# ======================================================================
# /design/explain
# ======================================================================


@router.post("/explain", response_model=ExplainResponse)
async def explain(req: ExplainRequest) -> ExplainResponse:
    """
    Natural-language explanation of why the layout looks the way it does.

    Returns:
      - summary: overall rationale ("desk by window for natural light, ...")
      - per_piece: {piece_id: "placed here because..."}
      - rules_applied: ["nightstand_adjacent_to_bed", ...]

    Uses v2's ExplanationGenerator + ReasoningTracker.
    """
    service = ExplanationService()
    result = service.explain_layout(
        scene_dict=req.scene.model_dump(),
        intent_dict=req.intent or {},
    )
    return ExplainResponse(
        summary=result["summary"],
        per_piece=result["per_piece"],
        rules_applied=result["rules_applied"],
    )


@router.post("/infeasibility", response_model=InfeasibilityResponse)
async def infeasibility(req: InfeasibilityRequest) -> InfeasibilityResponse:
    """
    Explain why a requested item can't be placed, with actionable suggestions.

    Uses v2's FeasibilityExplainer.
    """
    service = ExplanationService()
    scene_dict = req.scene.model_dump()
    room_config = _room_config_from_scene(req.scene)
    result = service.explain_infeasibility(
        requested_item=req.requested_item,
        scene_dict=scene_dict,
        room_config=room_config,
    )
    return InfeasibilityResponse(
        reason=result["reason"],
        suggestions=result["suggestions"],
    )


# ======================================================================
# /design/what-if/*
# ======================================================================


@router.post("/what-if/add", response_model=WhatIfResponse)
async def what_if_add(req: WhatIfAdditionRequest) -> WhatIfResponse:
    """
    Analyze hypothetically adding a piece. Reports fit, conflicts, and
    score impact without mutating the current scene.
    """
    service = WhatIfService()
    room_config = _room_config_from_scene(req.scene)
    analysis = service.analyze_addition(
        scene_dict=req.scene.model_dump(),
        new_piece=req.new_piece.model_dump(),
        room_config=room_config,
    )
    return WhatIfResponse(analysis=analysis)


@router.post("/what-if/remove", response_model=WhatIfResponse)
async def what_if_remove(req: WhatIfRemovalRequest) -> WhatIfResponse:
    """Analyze hypothetically removing a piece."""
    service = WhatIfService()
    room_config = _room_config_from_scene(req.scene)
    analysis = service.analyze_removal(
        scene_dict=req.scene.model_dump(),
        piece_id=req.piece_id,
        room_config=room_config,
    )
    return WhatIfResponse(analysis=analysis)


@router.post("/what-if/replace", response_model=WhatIfResponse)
async def what_if_replace(req: WhatIfReplacementRequest) -> WhatIfResponse:
    """Analyze hypothetically swapping one piece for another."""
    service = WhatIfService()
    room_config = _room_config_from_scene(req.scene)
    analysis = service.analyze_replacement(
        scene_dict=req.scene.model_dump(),
        piece_id=req.piece_id,
        new_piece=req.new_piece.model_dump(),
        room_config=room_config,
    )
    return WhatIfResponse(analysis=analysis)


# ======================================================================
# /design/improve
# ======================================================================


@router.post("/improve", response_model=ImproveResponse)
async def improve(req: ImproveRequest) -> ImproveResponse:
    """
    Detect issues in the current layout and suggest concrete improvements.

    Uses v2's IssueDetector + ImprovementSuggester. Returns a list of
    problems (e.g. "bed not against a wall — floating center placement")
    and suggested fixes ranked by effort vs expected improvement.
    """
    service = ImprovementService()
    room_config = _room_config_from_scene(req.scene)
    result = service.suggest(
        scene_dict=req.scene.model_dump(),
        room_config=room_config,
    )
    return ImproveResponse(
        issues=result.get("issues", []),
        suggestions=result.get("suggestions", []),
    )


# ======================================================================
# /design/refine/v2 — real refinement (replaces the old stub)
# ======================================================================


@router.post("/refine/v2", response_model=RefineResponse)
async def refine_v2(req: RefineRequestV2) -> RefineResponse:
    """
    Apply a natural-language refinement to the current scene.

    Unlike the Turn 1 stub, this actually handles:
      - "move the bed left"
      - "remove that chair" (uses session context for "that")
      - "try again"
      - "make the desk bigger"

    Requires a session_id — first call creates a session, subsequent calls
    reuse context so "it", "that", "the bed" resolve correctly.
    """
    service = RefinementService()
    room_config = _room_config_from_scene(req.current_scene)
    result = service.refine(
        session_id=req.session_id,
        user_input=req.instruction,
        current_scene_dict=req.current_scene.model_dump(),
        room_config=room_config,
    )

    # Rebuild AssembledScene for the response
    from app.models.schemas import PlacedPiece, Dimensions, Position, Rotation

    try:
        updated_pieces = [
            PlacedPiece(
                id=p["id"],
                category=p["category"],
                description=p.get("description", ""),
                dimensions=Dimensions(**p["dimensions"]),
                position=Position(**p["position"]),
                rotation=Rotation(**p["rotation"]),
                is_on_floor=p.get("is_on_floor", True),
            )
            for p in result["pieces"]
        ]
    except Exception as e:
        log.exception("Refine response translation failed")
        raise HTTPException(
            status_code=500, detail=f"Refinement response malformed: {e}"
        )

    updated_scene = AssembledScene(
        style=req.current_scene.style,
        room=req.current_scene.room,
        pieces=updated_pieces,
        reference_image_url=req.current_scene.reference_image_url,
        layout_archetype=req.current_scene.layout_archetype,
    )

    return RefineResponse(
        scene=updated_scene,
        changes_made=result.get("changes_made", []),
        warnings=result.get("warnings", []),
    )


# ======================================================================
# /design/color-harmonize — Interior-Design-Generator integration
# ======================================================================


@router.post("/color-harmonize", response_model=ColorHarmonizeResponse)
async def color_harmonize(
    req: ColorHarmonizeRequest,
) -> ColorHarmonizeResponse:
    """
    Compute per-piece color corrections using CIEDE2000 ΔE against the
    target palette. This is the Phase 2 entry point.

    Uses YOUR Interior-Design-Generator's actual color math, not a
    TypeScript reimplementation. If the IDG repo isn't mounted, returns
    a stub response with harmony_score=50 and zero corrections.
    """
    service = ColorService()
    result = service.harmonize_scene(
        pieces=[p.model_dump() for p in req.pieces],
        target_palette_hex=req.target_palette,
    )
    return ColorHarmonizeResponse(
        corrections=result["corrections"],
        overall_harmony_score=result["overall_harmony_score"],
    )


# ======================================================================
# /design/budget-optimize — Interior-Design-Generator integration
# ======================================================================


@router.post("/budget-optimize", response_model=BudgetOptimizeResponse)
async def budget_optimize(
    req: BudgetOptimizeRequest,
) -> BudgetOptimizeResponse:
    """
    Match generated pieces to catalog items under budget. Phase 3 entry.

    Uses YOUR Interior-Design-Generator's knapsack B&B / GA / SA solver.
    Pass solver="knapsack" for deterministic, "ga" for better quality,
    "sa" for a middle ground.

    If the IDG repo isn't mounted, returns a stub that matches nothing
    (but doesn't crash) so the frontend can still show the Budget panel.
    """
    service = BudgetService()
    result = service.optimize(
        pieces=[p.model_dump() for p in req.pieces],
        catalog=[c.model_dump() for c in req.catalog],
        palette_hex={
            "walls": req.palette.walls,
            "accent": req.palette.accent,
            "floor_tint": req.palette.floor_tint or req.palette.walls,
        },
        budget_usd=req.budget_usd,
        weights=req.weights,
        solver=req.solver,
    )
    return BudgetOptimizeResponse(
        swaps=result["swaps"],
        unmatched=result["unmatched"],
        total_cost_usd=result["total_cost_usd"],
        budget_remaining_usd=result["budget_remaining_usd"],
        overall_score=result["overall_score"],
        solver_used=result["solver_used"],
    )
