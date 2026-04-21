"""
Design endpoints — the main API surface.

Flow:
  1. Client POSTs user prompt to /design/intent
     -> returns SceneGraph (pieces + relations, unplaced)

  2. Client POSTs SceneGraph to /design/layout
     -> returns AssembledScene (placed pieces with coordinates)

  3. Client calls /design/refine for edits (swap/move/add/style)
     -> returns updated AssembledScene

  4. (optional) Client calls /design/critique with a rendered image
     -> returns 5-dimension rubric

Stateless — no session on the backend. Client holds all state.
"""

import logging
from typing import Any, Dict

from fastapi import APIRouter, HTTPException, Request

from app.models.schemas import (
    ArchetypesResponse,
    CritiqueRequest,
    CritiqueResponse,
    CritiqueScore,
    Dimensions,
    IntentRequest,
    IntentResponse,
    LayoutRequest,
    LayoutResponse,
    Palette,
    Piece,
    PlacedPiece,
    Position,
    ProfilesResponse,
    RefineRequest,
    RefineResponse,
    Rotation,
    RoomShell,
    SceneGraph,
    SpatialRelation,
    StyleBible,
    AssembledScene,
    Materials,
)
from app.services.claude_augmenter import ClaudeAugmenter
from app.services.v2_bridge import V2Bridge

log = logging.getLogger(__name__)
router = APIRouter()


# ======================================================================
# Helpers
# ======================================================================


def get_bridge(request: Request) -> V2Bridge:
    """Grab the bridge set up at app startup."""
    return request.app.state.v2_bridge


_claude_augmenter: ClaudeAugmenter | None = None


def get_augmenter() -> ClaudeAugmenter:
    """Lazy-construct the Claude augmenter (single instance)."""
    global _claude_augmenter
    if _claude_augmenter is None:
        _claude_augmenter = ClaudeAugmenter()
    return _claude_augmenter


def _intent_to_scene_graph(
    intent: Dict[str, Any],
    style: Dict[str, Any],
    room_shell: RoomShell,
) -> SceneGraph:
    """
    Convert v2 intent dict + style dict + room shell into our SceneGraph.
    Infers basic relations from furniture-relationships rules.
    """
    pieces = []
    for i, f in enumerate(intent.get("furniture", [])):
        size_hint = f.get("size_hint_m") or _default_size(f["type"])
        piece_id = f"{f['type']}_{i + 1}"
        pieces.append(
            Piece(
                id=piece_id,
                category=f["type"],
                description=f.get("description", f"a {f['type']}"),
                user_requested=f.get("user_requested", True),
                dimensions_hint=Dimensions(**size_hint),
            )
        )

    # Infer simple relations from v2's furniture_relationships heuristics
    # (full relation inference happens in the solver; here we just seed)
    relations = _infer_basic_relations(pieces)

    return SceneGraph(
        style=StyleBible(**style),
        room=room_shell,
        pieces=pieces,
        relations=relations,
    )


def _default_size(category: str) -> Dict[str, float]:
    """Realistic dimensions per furniture type, in meters."""
    # Ported from v2's configs/furniture_rules.json — but REAL meters
    # (the v2 config appears to use a different unit system; we correct here)
    defaults = {
        "bed": {"length": 2.0, "width": 1.6, "height": 1.0},
        "sofa": {"length": 2.2, "width": 0.9, "height": 0.85},
        "chair": {"length": 0.6, "width": 0.6, "height": 0.9},
        "armchair": {"length": 0.9, "width": 0.9, "height": 0.9},
        "desk": {"length": 1.4, "width": 0.7, "height": 0.75},
        "table": {"length": 1.6, "width": 0.9, "height": 0.75},
        "coffee_table": {"length": 1.2, "width": 0.6, "height": 0.45},
        "nightstand": {"length": 0.5, "width": 0.4, "height": 0.55},
        "wardrobe": {"length": 1.5, "width": 0.6, "height": 2.0},
        "bookshelf": {"length": 0.9, "width": 0.35, "height": 1.8},
        "tv_stand": {"length": 1.6, "width": 0.4, "height": 0.5},
        "floor_lamp": {"length": 0.4, "width": 0.4, "height": 1.6},
        "rug": {"length": 2.0, "width": 1.5, "height": 0.02},
        "shoe_cabinet": {"length": 0.9, "width": 0.35, "height": 0.9},
    }
    return defaults.get(category, {"length": 1.0, "width": 1.0, "height": 1.0})


def _infer_basic_relations(pieces: list[Piece]) -> list[SpatialRelation]:
    """
    Seed a few obvious relations based on canonical furniture pairs.
    The LLM+solver stage will add/refine these.
    """
    relations: list[SpatialRelation] = []
    by_cat: Dict[str, list[Piece]] = {}
    for p in pieces:
        by_cat.setdefault(p.category, []).append(p)

    # Sofa + coffee table + TV
    if "sofa" in by_cat and "coffee_table" in by_cat:
        relations.append(
            SpatialRelation(
                subject=by_cat["coffee_table"][0].id,
                relation="in_front_of",
                object=by_cat["sofa"][0].id,
                distance_m=0.5,
            )
        )
    if "sofa" in by_cat and "tv_stand" in by_cat:
        relations.append(
            SpatialRelation(
                subject=by_cat["sofa"][0].id,
                relation="facing",
                object=by_cat["tv_stand"][0].id,
            )
        )

    # Bed + nightstands
    if "bed" in by_cat and "nightstand" in by_cat:
        bed = by_cat["bed"][0]
        nightstands = by_cat["nightstand"]
        if len(nightstands) >= 1:
            relations.append(
                SpatialRelation(
                    subject=nightstands[0].id,
                    relation="left_of",
                    object=bed.id,
                    distance_m=0.1,
                )
            )
        if len(nightstands) >= 2:
            relations.append(
                SpatialRelation(
                    subject=nightstands[1].id,
                    relation="right_of",
                    object=bed.id,
                    distance_m=0.1,
                )
            )

    # Desk + chair
    if "desk" in by_cat and "chair" in by_cat:
        relations.append(
            SpatialRelation(
                subject=by_cat["chair"][0].id,
                relation="in_front_of",
                object=by_cat["desk"][0].id,
                distance_m=0.3,
            )
        )

    # Bed + wardrobe -> against opposite wall
    if "bed" in by_cat:
        relations.append(
            SpatialRelation(
                subject=by_cat["bed"][0].id,
                relation="against_wall",
                object="wall:south",
            )
        )
    if "wardrobe" in by_cat:
        relations.append(
            SpatialRelation(
                subject=by_cat["wardrobe"][0].id,
                relation="against_wall",
                object="wall:north",
            )
        )

    return relations


def _placed_dict_to_pydantic(d: Dict[str, Any]) -> PlacedPiece:
    """Convert bridge's placed-piece dict to our PlacedPiece model."""
    return PlacedPiece(
        id=d["id"],
        category=d["category"],
        description=d.get("description", ""),
        dimensions=Dimensions(**d["dimensions"]),
        position=Position(**d["position"]),
        rotation=Rotation(**d["rotation"]),
        is_on_floor=d.get("is_on_floor", True),
    )


# ======================================================================
# POST /design/intent
# ======================================================================


@router.post("/intent", response_model=IntentResponse)
async def design_intent(req: IntentRequest, request: Request) -> IntentResponse:
    """
    Parse user prompt into a structured scene graph.

    Pipeline:
      1. v2.IntentParser extracts what pattern-matching can find
      2. Claude augmenter fills gaps (vague language, missing essentials)
      3. Claude produces StyleBible
      4. Combined into SceneGraph with inferred relations
    """
    bridge = get_bridge(request)
    augmenter = get_augmenter()

    try:
        # Step 1: v2 pattern parser
        room_hint_dict = req.room_hint.model_dump() if req.room_hint else None
        v2_intent = bridge.parse_intent(req.prompt, room_hint_dict)

        # Step 2: Claude enrichment
        enriched = augmenter.enrich_intent(req.prompt, v2_intent)

        # Step 3: Claude style bible
        style_bible = augmenter.generate_style_bible(req.prompt, enriched)

        # Step 4: assemble room shell (prefer explicit hint)
        if req.room_hint:
            room_shell = req.room_hint
        else:
            size = enriched.get("room_size", {"width": 4.0, "depth": 5.0, "height": 2.7})
            room_shell = RoomShell(
                width_m=size["width"],
                depth_m=size.get("depth", size.get("height", 5.0)),
                height_m=size.get("height", 2.7) if "depth" in size else 2.7,
                shape="rectangle",
                openings=[],
            )

        # Step 5: build scene graph
        scene_graph = _intent_to_scene_graph(enriched, style_bible, room_shell)

        return IntentResponse(
            scene_graph=scene_graph,
            needs_clarification=enriched.get("ambiguous", False),
            clarification_questions=enriched.get("clarification_needed", []),
            reasoning=(
                f"Identified {len(scene_graph.pieces)} pieces. "
                f"Style: {scene_graph.style.name}. "
                f"Aesthetic: {enriched.get('aesthetic_preferences', [])}."
            ),
        )
    except Exception as e:
        log.exception("design_intent failed")
        raise HTTPException(status_code=500, detail=f"Intent parsing failed: {e}")


@router.post("/intent/multi-agent", response_model=IntentResponse)
async def design_intent_multi_agent(
    req: IntentRequest, request: Request
) -> IntentResponse:
    """
    Full 3-agent pipeline: Designer → Architect → Engineer.

    This restores the original 7-stage build plan's Stage 2 commitment:
    three sequential specialized Claude calls rather than one merged
    prompt.

      1. Designer: prompt → furniture wish list + style direction
      2. Architect: wish list → relational scene graph
      3. Engineer: scene graph → validation + fix suggestions

    Slower (3 round-trips vs 1) and more expensive, but produces
    better-grounded scene graphs with explicit relation metadata and
    pre-flight validation issues. Use when the user wants higher quality;
    fall back to /design/intent for the fast path.

    Response: same IntentResponse shape as /design/intent, plus
    validation.issues + validation.fixes populated from Engineer.
    """
    bridge = get_bridge(request)
    augmenter = get_augmenter()

    try:
        room_hint_dict = req.room_hint.model_dump() if req.room_hint else None
        v2_intent = bridge.parse_intent(req.prompt, room_hint_dict)

        # Build the room shell early so Architect has dimensions to plan with
        if req.room_hint:
            room_shell = req.room_hint
        else:
            size = v2_intent.get("room_size", {"width": 4.0, "depth": 5.0, "height": 2.7})
            room_shell = RoomShell(
                width_m=size["width"],
                depth_m=size.get("depth", size.get("height", 5.0)),
                height_m=size.get("height", 2.7) if "depth" in size else 2.7,
                shape="rectangle",
                openings=[],
            )

        # 3-agent pipeline
        multi = augmenter.run_multi_agent_pipeline(
            user_prompt=req.prompt,
            v2_intent=v2_intent,
            room=room_shell.model_dump(),
        )

        scene_graph = _intent_to_scene_graph(
            multi["intent"], multi["style"], room_shell
        )

        # If the Architect returned relations, merge them into the scene graph
        if multi.get("relations"):
            from app.models.schemas import SpatialRelation as PydSpatialRelation
            try:
                scene_graph.relations = [
                    PydSpatialRelation(**r)
                    for r in multi["relations"]
                    if isinstance(r, dict)
                ]
            except Exception as e:
                log.warning(f"relations merge failed: {e}")

        validation = multi.get("validation", {})
        issues = validation.get("issues", [])
        fixes = validation.get("fixes", [])

        reasoning_parts = [
            f"3-agent pipeline ran: {', '.join(multi.get('agents_used', []))}.",
            f"Identified {len(scene_graph.pieces)} pieces. Style: {scene_graph.style.name}.",
            f"Archetype: {multi.get('layout_archetype', 'focal_center')}.",
        ]
        if multi.get("primary_focal_point"):
            reasoning_parts.append(f"Focal point: {multi['primary_focal_point']}.")
        if issues:
            reasoning_parts.append(f"{len(issues)} validation issue(s) flagged.")

        return IntentResponse(
            scene_graph=scene_graph,
            needs_clarification=bool(multi["intent"].get("ambiguous", False)),
            clarification_questions=(
                multi["intent"].get("clarification_needed", []) + fixes
            )[:5],
            reasoning=" ".join(reasoning_parts),
        )
    except Exception as e:
        log.exception("design_intent_multi_agent failed")
        raise HTTPException(
            status_code=500, detail=f"Multi-agent pipeline failed: {e}"
        )


# ======================================================================
# POST /design/layout
# ======================================================================


@router.post("/layout", response_model=LayoutResponse)
async def design_layout(req: LayoutRequest, request: Request) -> LayoutResponse:
    """
    Solve the scene graph into concrete placed pieces.

    Uses v2's SequentialWFCGenerator + RuleEngine. Falls back to a
    grid layout if v2 is unavailable.
    """
    bridge = get_bridge(request)

    try:
        result = bridge.generate_layout(
            req.scene_graph.model_dump(),
            preferred_archetype=req.preferred_archetype,
            seed=req.seed,
        )

        placed = [_placed_dict_to_pydantic(p) for p in result["pieces"]]

        scene = AssembledScene(
            style=req.scene_graph.style,
            room=req.scene_graph.room,
            pieces=placed,
            reference_image_url=None,  # Filled in by frontend after Flux call
            layout_archetype=req.preferred_archetype,
            layout_score=result.get("layout_score"),
            score_breakdown=result.get("score_breakdown"),
        )

        return LayoutResponse(scene=scene, solver_notes=result.get("notes", []))
    except Exception as e:
        log.exception("design_layout failed")
        raise HTTPException(status_code=500, detail=f"Layout generation failed: {e}")


# ======================================================================
# POST /design/refine
# ======================================================================


@router.post("/refine", response_model=RefineResponse)
async def design_refine(req: RefineRequest, request: Request) -> RefineResponse:
    """Apply a single refinement action to the current scene."""
    bridge = get_bridge(request)

    try:
        result = bridge.refine_layout(
            current_scene=req.current_scene.model_dump(),
            action=req.action.value,
            target_piece_id=req.target_piece_id,
            instruction=req.instruction,
        )

        # Build updated AssembledScene
        updated_pieces = [_placed_dict_to_pydantic(p) for p in result["pieces"]]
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
    except Exception as e:
        log.exception("design_refine failed")
        raise HTTPException(status_code=500, detail=f"Refinement failed: {e}")


# ======================================================================
# POST /design/critique
# ======================================================================


@router.post("/critique", response_model=CritiqueResponse)
async def design_critique(req: CritiqueRequest) -> CritiqueResponse:
    """
    5-dimension critique of the scene via Claude Vision.

    If ANTHROPIC_API_KEY is set and req.rendered_image_url is provided,
    this runs a real Claude Vision critique. Otherwise, falls back to a
    stubbed neutral response.
    """
    from app.services.claude_critic import ClaudeCritic

    critic = ClaudeCritic()

    # Build a scene summary for text context
    scene_summary_parts = [
        f"Style: {req.scene.style.name} ({req.scene.style.mood})",
        f"Room: {req.scene.room.width_m}m x {req.scene.room.depth_m}m, "
        f"{req.scene.room.height_m}m ceiling",
        f"Pieces ({len(req.scene.pieces)}):",
    ]
    for p in req.scene.pieces:
        scene_summary_parts.append(
            f"  - {p.category} at ({p.position.x:.1f}, {p.position.y:.1f})"
        )
    scene_summary = "\n".join(scene_summary_parts)

    raw = critic.critique(
        scene_summary=scene_summary,
        image_url=req.rendered_image_url,
    )

    # Map raw dict to CritiqueResponse
    def _score(key: str) -> CritiqueScore:
        data = raw.get(key, {"grade": 7, "comment": "stub"})
        return CritiqueScore(grade=data["grade"], comment=data["comment"])

    return CritiqueResponse(
        realism_and_3d_geometric_consistency=_score(
            "realism_and_3d_geometric_consistency"
        ),
        functionality_and_activity_based_alignment=_score(
            "functionality_and_activity_based_alignment"
        ),
        layout_and_furniture=_score("layout_and_furniture"),
        color_scheme_and_material_choices=_score(
            "color_scheme_and_material_choices"
        ),
        overall_aesthetic_and_atmosphere=_score(
            "overall_aesthetic_and_atmosphere"
        ),
        overall_grade=raw.get("overall_grade", 7.0),
        suggestions=raw.get("suggestions", []),
    )


# ======================================================================
# GET /design/archetypes
# ======================================================================


@router.get("/archetypes", response_model=ArchetypesResponse)
async def get_archetypes(request: Request) -> ArchetypesResponse:
    """Return layout archetypes from v2's YAML config."""
    bridge = get_bridge(request)
    data = bridge.get_archetypes()
    return ArchetypesResponse(by_room_type=data)


# ======================================================================
# GET /design/profiles
# ======================================================================


@router.get("/profiles", response_model=ProfilesResponse)
async def get_profiles(request: Request) -> ProfilesResponse:
    """Return lifestyle + aesthetic profiles."""
    bridge = get_bridge(request)
    return ProfilesResponse(
        lifestyle=bridge.get_lifestyle_profiles(),
        aesthetic=bridge.get_aesthetic_profiles(),
    )
