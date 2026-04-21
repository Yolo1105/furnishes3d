"""
Pydantic schemas for the Room Director API.

These are the wire format between the Next.js frontend and this Python
service. They MUST match the TypeScript types in room-director-web's
lib/director/schema.ts exactly — keep them in sync or auto-generate one
from the other.

Design notes:
  * Coordinates are in METERS. Always. Normalize on boundary crossing.
  * Rotations are in DEGREES. 0 = facing +Y axis.
  * Room origin is (0, 0), with x growing east, y growing north.
  * Object positions are the CENTER of the bounding box.
  * All colors are hex strings "#rrggbb". Lab-space math is internal.
"""

from enum import Enum
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


# ======================================================================
# Core primitives
# ======================================================================


class Dimensions(BaseModel):
    """Physical size in meters."""

    length: float = Field(..., gt=0, le=20, description="Size along x-axis")
    width: float = Field(..., gt=0, le=20, description="Size along y-axis")
    height: float = Field(..., gt=0, le=5, description="Size along z-axis")


class Position(BaseModel):
    """3D position in room coordinates, meters."""

    x: float
    y: float
    z: float = 0.0


class Rotation(BaseModel):
    """Rotation in degrees around z-axis. 0 = +Y (north)."""

    z_angle: float = Field(0.0, ge=-360, le=360)


# ======================================================================
# Style bible
# ======================================================================


class Palette(BaseModel):
    """Color palette for the room, all hex."""

    walls: str = Field(..., pattern=r"^#[0-9a-fA-F]{6}$")
    floor_tint: Optional[str] = Field(None, pattern=r"^#[0-9a-fA-F]{6}$")
    accent: str = Field(..., pattern=r"^#[0-9a-fA-F]{6}$")


class Materials(BaseModel):
    """Dominant materials used as prompt conditioning."""

    dominant_wood: Optional[str] = None
    primary_textile: Optional[str] = None
    metal: Optional[str] = None


class StyleBible(BaseModel):
    """
    The unified style definition for a room.

    This is the single source of truth that flows through every layer:
      - Drives the Flux style anchor prompt
      - Drives per-piece prompts (via Materials + palette)
      - Drives R3F lighting presets (via `lighting`)
      - Drives material tint correction (via palette, post-generation)
    """

    name: str
    palette: Palette
    materials: Materials
    lighting: Literal["warm-soft", "cool-bright", "dramatic", "neutral"] = "neutral"
    mood: str
    forbidden: List[str] = Field(default_factory=list)

    # Optional: link to a named aesthetic_profile in v2's YAML
    aesthetic_profile_ref: Optional[str] = None


# ======================================================================
# Room shell
# ======================================================================


class WallOpening(BaseModel):
    """A door or window in a wall, described wall-relatively.

    Used in RoomShell for compact input/output. See AbsoluteOpening for
    the shape the frontend uses to render and validate against.
    """

    wall: Literal["north", "south", "east", "west"]
    x_offset: float = Field(..., ge=0, description="Distance from wall start")
    width: float = Field(..., gt=0)
    kind: Literal["door", "window"]


# --- Absolute-coordinate wall + opening types (added for frontend interop) ---
#
# interior-studio and the Planner both work in absolute room coordinates.
# These types mirror their TypeScript shapes so AssembledScene responses
# can carry geometry that's ready to render and validate without further
# conversion.


class WallSegment(BaseModel):
    """A wall segment in absolute room coordinates (meters)."""

    id: str
    x1: float
    z1: float
    x2: float
    z2: float
    thickness: float = 0.15


class AbsoluteOpening(BaseModel):
    """A door, window, or arch in absolute room coordinates."""

    id: str
    kind: Literal["door", "window", "arch"]
    wallId: Optional[str] = None
    x1: float
    z1: float
    x2: float
    z2: float
    height: float = 2.1
    swing: Optional[Literal["left", "right"]] = None


def derive_walls_and_openings(
    room: "RoomShell",
) -> tuple[list[WallSegment], list[AbsoluteOpening]]:
    """Derive absolute-coordinate walls and openings from a RoomShell.

    For a rectangular room centered on origin:
        - North wall: z = +depth/2, from x=-width/2 to x=+width/2
        - South wall: z = -depth/2
        - East wall:  x = +width/2, from z=-depth/2 to z=+depth/2
        - West wall:  x = -width/2

    Each WallOpening is converted to an AbsoluteOpening using the
    parent wall's coordinates + x_offset + width.

    L-shape and U-shape rooms: TODO — currently falls back to rectangle
    bounding box. The v2 backend uses a more complex room polygon for
    these; this function is only called for rect rooms.
    """
    if room.shape != "rectangle":
        # For non-rect rooms, skip — caller can pass empty lists through.
        # Future work: trace the polygon for L and U shapes.
        return ([], [])

    half_w = room.width_m / 2
    half_d = room.depth_m / 2

    walls = [
        WallSegment(id="wall-north", x1=-half_w, z1=half_d, x2=half_w, z2=half_d),
        WallSegment(id="wall-south", x1=-half_w, z1=-half_d, x2=half_w, z2=-half_d),
        WallSegment(id="wall-east", x1=half_w, z1=-half_d, x2=half_w, z2=half_d),
        WallSegment(id="wall-west", x1=-half_w, z1=-half_d, x2=-half_w, z2=half_d),
    ]

    openings: list[AbsoluteOpening] = []
    for i, o in enumerate(room.openings):
        # x_offset is distance from wall start; wall start is defined as
        # (x1,z1) in the WallSegment above.
        if o.wall == "north":
            wall = walls[0]
        elif o.wall == "south":
            wall = walls[1]
        elif o.wall == "east":
            wall = walls[2]
        else:  # west
            wall = walls[3]

        # Unit vector along wall
        dx = wall.x2 - wall.x1
        dz = wall.z2 - wall.z1
        wall_len = max((dx**2 + dz**2) ** 0.5, 1e-6)
        ux = dx / wall_len
        uz = dz / wall_len

        start_x = wall.x1 + ux * o.x_offset
        start_z = wall.z1 + uz * o.x_offset
        end_x = start_x + ux * o.width
        end_z = start_z + uz * o.width

        kind: Literal["door", "window", "arch"] = o.kind
        openings.append(
            AbsoluteOpening(
                id=f"opening-{i}",
                kind=kind,
                wallId=wall.id,
                x1=start_x,
                z1=start_z,
                x2=end_x,
                z2=end_z,
                height=2.1 if o.kind == "door" else 1.5,
                swing="left" if o.kind == "door" else None,
            )
        )

    return (walls, openings)


class RoomShell(BaseModel):
    """Physical room boundaries."""

    width_m: float = Field(..., gt=1, le=20)
    depth_m: float = Field(..., gt=1, le=20)
    height_m: float = Field(2.7, ge=2, le=5)
    shape: Literal["rectangle", "L-shape", "U-shape"] = "rectangle"
    openings: List[WallOpening] = Field(default_factory=list)


# ======================================================================
# Pieces and the scene graph
# ======================================================================


class Piece(BaseModel):
    """
    A single furniture item before placement.

    The LLM emits these with descriptions and size hints. Size hints are
    advisory — the constraint solver and 3D generation may adjust.
    """

    id: str = Field(
        ...,
        pattern=r"^[a-zA-Z][a-zA-Z0-9_\-]*$",
        description="Stable piece identifier (alphanumeric + underscore/hyphen, e.g. 'sofa_1', 'desk-new', 'bed')",
    )
    category: str = Field(..., description="Canonical type: bed, sofa, chair, ...")
    description: str = Field(..., description="Free-text detail for prompt conditioning")
    user_requested: bool = Field(
        True, description="True if user mentioned; False if implied"
    )
    dimensions_hint: Dimensions


class RelationType(str, Enum):
    """
    Spatial relations between pieces, ported from Holodeck's 10-relation
    taxonomy. Keep this enum in sync with the TS side.
    """

    IN_FRONT_OF = "in_front_of"
    BEHIND = "behind"
    LEFT_OF = "left_of"
    RIGHT_OF = "right_of"
    ON_TOP_OF = "on_top_of"
    ABOVE = "above"
    BELOW = "below"
    CENTER_ALIGNED_WITH = "center_aligned_with"
    FACING = "facing"
    AGAINST_WALL = "against_wall"
    NEAR = "near"
    FAR = "far"


class SpatialRelation(BaseModel):
    """A constraint between two pieces, or a piece and a wall."""

    subject: str = Field(..., description="piece_id, e.g. 'sofa_1'")
    relation: RelationType
    object: str = Field(
        ..., description="piece_id or 'wall:north|south|east|west'"
    )
    distance_m: Optional[float] = Field(
        None, ge=0, description="Optional explicit distance"
    )

    @field_validator("object")
    @classmethod
    def object_format(cls, v: str) -> str:
        if v.startswith("wall:"):
            suffix = v.split(":", 1)[1]
            if suffix not in {"north", "south", "east", "west"}:
                raise ValueError(f"invalid wall suffix: {suffix}")
        return v


class SceneGraph(BaseModel):
    """
    Complete unplaced room definition.

    After the constraint solver runs, this becomes AssembledScene with
    concrete positions and rotations per piece.
    """

    style: StyleBible
    room: RoomShell
    pieces: List[Piece] = Field(..., min_length=1, max_length=30)
    relations: List[SpatialRelation] = Field(default_factory=list)


class PlacedPiece(BaseModel):
    """A piece after the solver has assigned concrete coordinates."""

    id: str
    category: str
    description: str
    dimensions: Dimensions  # May differ from hint after normalization
    position: Position
    rotation: Rotation
    is_on_floor: bool = True

    # Filled in by the 3D generation layer, not the solver
    glb_url: Optional[str] = None
    preview_glb_url: Optional[str] = None  # TripoSR fast preview

    # Diagnostic — which constraints this piece satisfies
    satisfied_relations: List[str] = Field(default_factory=list)


class AssembledScene(BaseModel):
    """The complete solved scene, ready for 3D rendering."""

    style: StyleBible
    room: RoomShell
    pieces: List[PlacedPiece]
    reference_image_url: Optional[str] = None  # ArtiScene style anchor
    layout_archetype: Optional[str] = None  # Which archetype was used

    # Absolute-coord geometry (for interior-studio/Planner interop).
    # Populated by __init__ from `room` if not explicitly provided.
    walls: List[WallSegment] = Field(default_factory=list)
    openings: List[AbsoluteOpening] = Field(default_factory=list)

    # Diagnostics
    layout_score: Optional[float] = Field(
        None,
        ge=0,
        description="v2 rule-integrated score (higher is better, unbounded on top end)",
    )
    score_breakdown: Optional[Dict[str, float]] = None

    def model_post_init(self, __context) -> None:  # type: ignore[override]
        """Derive walls + openings from `room` if not supplied explicitly.

        This runs after Pydantic validation. If walls/openings are already
        populated (e.g. by a test or an alternate construction path), we
        leave them alone — otherwise we compute them from the RoomShell.
        """
        if not self.walls and not self.openings:
            walls, openings = derive_walls_and_openings(self.room)
            self.walls = walls
            self.openings = openings


# ======================================================================
# Request / response shapes per endpoint
# ======================================================================


# --- /design/intent ---------------------------------------------------

class IntentRequest(BaseModel):
    """User's natural-language room description."""

    prompt: str = Field(..., min_length=5, max_length=2000)
    room_hint: Optional[RoomShell] = Field(
        None, description="If user specified room dimensions; else we infer"
    )
    # Optional user context for personalization (phase 2+)
    user_context: Optional[Dict[str, Any]] = None


class IntentResponse(BaseModel):
    """Parsed intent — first stage of the pipeline."""

    scene_graph: SceneGraph
    needs_clarification: bool = False
    clarification_questions: List[str] = Field(default_factory=list)
    reasoning: Optional[str] = Field(
        None, description="Human-readable explanation"
    )


# --- /design/layout ---------------------------------------------------


class LayoutRequest(BaseModel):
    """Scene graph to be solved into concrete placements."""

    scene_graph: SceneGraph
    # Optional: archetype hint from the LLM
    preferred_archetype: Optional[str] = None
    # Optional: RNG seed for variant generation. When provided, the solver
    # uses it to produce a deterministic-yet-different layout. Letting
    # different requests use different seeds is how we produce variants.
    seed: Optional[int] = None


class LayoutResponse(BaseModel):
    """Placed scene graph with concrete coordinates."""

    scene: AssembledScene
    solver_notes: List[str] = Field(default_factory=list)


# --- /design/refine ---------------------------------------------------


class RefinementAction(str, Enum):
    SWAP_PIECE = "swap_piece"
    MOVE_PIECE = "move_piece"
    REMOVE_PIECE = "remove_piece"
    ADD_PIECE = "add_piece"
    REFINE_STYLE = "refine_style"


class RefineRequest(BaseModel):
    current_scene: AssembledScene
    action: RefinementAction
    target_piece_id: Optional[str] = None
    instruction: str = Field(..., description="User's free-text instruction")


class RefineResponse(BaseModel):
    scene: AssembledScene
    changes_made: List[str]
    warnings: List[str] = Field(default_factory=list)


# --- /design/critique -------------------------------------------------


class CritiqueRequest(BaseModel):
    scene: AssembledScene
    rendered_image_url: Optional[str] = Field(
        None, description="Optional render for Claude Vision critique"
    )


class CritiqueScore(BaseModel):
    grade: int = Field(..., ge=1, le=10)
    comment: str


class CritiqueResponse(BaseModel):
    """
    Five-dimension rubric from I-Design's gpt_v_as_evaluator,
    adapted for Claude Vision.
    """

    realism_and_3d_geometric_consistency: CritiqueScore
    functionality_and_activity_based_alignment: CritiqueScore
    layout_and_furniture: CritiqueScore
    color_scheme_and_material_choices: CritiqueScore
    overall_aesthetic_and_atmosphere: CritiqueScore
    overall_grade: float
    suggestions: List[str] = Field(default_factory=list)


# --- /design/archetypes and /design/profiles --------------------------


class ArchetypesResponse(BaseModel):
    """List of layout archetypes from v2's layout_archetypes.yaml."""

    by_room_type: Dict[str, List[Dict[str, Any]]]


class ProfilesResponse(BaseModel):
    """List of lifestyle + aesthetic profiles from v2 YAML configs."""

    lifestyle: Dict[str, Any]
    aesthetic: Dict[str, Any]


# ======================================================================
# Advanced v2 endpoints (Turn 6) — refine, clarify, explain, feasibility,
# what-if, improve
# ======================================================================

# --- /design/clarify --------------------------------------------------


class ClarificationQuestion(BaseModel):
    text: str
    options: List[str] = Field(default_factory=list)
    reason: str = ""


class ClarifyRequest(BaseModel):
    intent: Dict[str, Any]


class ClarifyResponse(BaseModel):
    needs_clarification: bool
    questions: List[ClarificationQuestion] = Field(default_factory=list)


# --- /design/explain --------------------------------------------------


class ExplainRequest(BaseModel):
    scene: AssembledScene
    intent: Optional[Dict[str, Any]] = None


class ExplainResponse(BaseModel):
    summary: str
    per_piece: Dict[str, str] = Field(default_factory=dict)
    rules_applied: List[str] = Field(default_factory=list)


class InfeasibilityRequest(BaseModel):
    scene: AssembledScene
    requested_item: str = Field(..., description="e.g. 'a king bed'")


class InfeasibilityResponse(BaseModel):
    reason: str
    suggestions: List[str] = Field(default_factory=list)


# --- /design/what-if --------------------------------------------------


class WhatIfAdditionRequest(BaseModel):
    scene: AssembledScene
    new_piece: Piece


class WhatIfRemovalRequest(BaseModel):
    scene: AssembledScene
    piece_id: str


class WhatIfReplacementRequest(BaseModel):
    scene: AssembledScene
    piece_id: str
    new_piece: Piece


class WhatIfResponse(BaseModel):
    """Generic container — fields depend on analysis type."""
    analysis: Dict[str, Any]


# --- /design/improve --------------------------------------------------


class ImproveRequest(BaseModel):
    scene: AssembledScene


class DetectedIssue(BaseModel):
    severity: str  # "high" | "medium" | "low"
    description: str
    piece_id: Optional[str] = None


class ImprovementSuggestion(BaseModel):
    description: str
    effort: str  # "low" | "medium" | "high"
    est_improvement: float


class ImproveResponse(BaseModel):
    issues: List[DetectedIssue] = Field(default_factory=list)
    suggestions: List[ImprovementSuggestion] = Field(default_factory=list)


# --- /design/refine (expanded from stub) -----------------------------


class RefineRequestV2(BaseModel):
    session_id: str = Field(..., description="Conversation session — enables references")
    current_scene: AssembledScene
    instruction: str = Field(..., description="Natural language, e.g. 'move the bed left'")


# --- /design/color-harmonize (Phase 2 integration) -------------------


class ColorHarmonizeRequest(BaseModel):
    pieces: List[PlacedPiece]
    target_palette: List[str] = Field(
        ..., description="Hex colors from the style bible palette"
    )


class ColorCorrection(BaseModel):
    piece_id: str
    current_lab: List[float]
    target_lab: List[float]
    delta_e_2000: float
    suggested_tint_hex: str
    tint_strength: float


class ColorHarmonizeResponse(BaseModel):
    corrections: List[ColorCorrection]
    overall_harmony_score: float


# --- /design/budget-optimize (Phase 3 integration) -------------------


class CatalogItem(BaseModel):
    id: str
    category: str
    title: str
    price_usd: float
    image_url: str
    product_url: Optional[str] = None
    dominant_lab: Optional[List[float]] = None
    dimensions_m: Dimensions
    tags: List[str] = Field(default_factory=list)


class BudgetOptimizeRequest(BaseModel):
    pieces: List[PlacedPiece]
    catalog: List[CatalogItem]
    palette: Palette
    budget_usd: float = Field(..., gt=0)
    weights: Optional[Dict[str, float]] = None
    solver: Literal["knapsack", "ga", "sa"] = "ga"


class BudgetSwap(BaseModel):
    piece_id: str
    catalog_item: CatalogItem
    fit_score: float
    color_delta: float


class BudgetOptimizeResponse(BaseModel):
    swaps: List[BudgetSwap]
    unmatched: List[str]
    total_cost_usd: float
    budget_remaining_usd: float
    overall_score: float
    solver_used: str


# ======================================================================
# Budget tab schemas — the real shopping-list engine
# ======================================================================

class BudgetCatalogRequest(BaseModel):
    """Query the budget catalog with filters."""
    style: Optional[str] = None
    categories: Optional[List[str]] = None  # e.g. ["beds", "chairs"]
    min_price: Optional[int] = Field(None, ge=0)
    max_price: Optional[int] = Field(None, ge=0)
    limit: int = Field(200, ge=1, le=2000)
    sort: Optional[str] = Field(
        None,
        description="None | 'price_asc' | 'price_desc'. Applied before limit.",
    )
    histogram_bins: int = Field(
        0,
        ge=0,
        le=50,
        description="If >0, per-category stats include a histogram with this many bins.",
    )


class BudgetCatalogItem(BaseModel):
    category: str
    style: str
    price: int


class BudgetHistogram(BaseModel):
    bin_edges: List[int]
    counts: List[int]


class BudgetCategoryStats(BaseModel):
    count: int
    min: int
    max: int
    mean: int
    p50: int
    histogram: Optional[BudgetHistogram] = None


class BudgetCatalogResponse(BaseModel):
    items: List[BudgetCatalogItem]
    stats_by_category: Dict[str, BudgetCategoryStats]
    available_styles: List[str]
    available_categories: List[str]


class BudgetKnapsackRequest(BaseModel):
    budget: int = Field(..., ge=50, le=100_000)
    style: str
    required_categories: List[str]  # e.g. ["bed", "chair", "table"]
    max_items_per_category: int = Field(2, ge=1, le=10)
    random_seed: Optional[int] = None


class BudgetBasketItem(BaseModel):
    category: str
    style: str
    price: int


class BudgetKnapsackResponse(BaseModel):
    basket: List[BudgetBasketItem]
    total: int
    budget: int
    remaining: int
    status: Literal["optimal", "greedy", "partial", "infeasible"]
    missing_categories: List[str]
    notes: List[str]


class BudgetHybridRequest(BaseModel):
    budget: int = Field(..., ge=50, le=100_000)
    style: str
    required_categories: List[str]
    iterations: int = Field(200, ge=10, le=2000)
    random_seed: Optional[int] = None


class BudgetHybridResponse(BudgetKnapsackResponse):
    """Same shape — SA refinement over knapsack."""
    pass


# ======================================================================
# Layout quality — reward components + metrics
# ======================================================================

class ScoreComponent(BaseModel):
    score: float = Field(..., ge=0, description="Points earned on this component")
    max: float = Field(..., gt=0, description="Maximum possible score")
    issues: List[str] = Field(default_factory=list)


class LayoutScoreBreakdownRequest(BaseModel):
    scene: AssembledScene


class LayoutScoreBreakdownResponse(BaseModel):
    components: Dict[str, ScoreComponent]
    total: float
    max_total: float
    normalized: float = Field(..., ge=0, le=1)


class LayoutMetricsRequest(BaseModel):
    scene: AssembledScene


class LayoutMetricsResponse(BaseModel):
    density: float = Field(..., description="Furniture area / room area (0-1)")
    balance: float = Field(..., description="1 - distance from centroid to center (0-1)")
    type_diversity: int = Field(..., ge=0, description="Distinct furniture categories")
    average_spacing: float = Field(..., ge=0, description="Mean pairwise distance in meters")
