/**
 * Scene graph types for the Room Director frontend.
 *
 * CRITICAL: These types are the wire format between this Next.js app
 * and the room-director-api Python service. They MUST match the Pydantic
 * models in `room-director-api/app/models/schemas.py` EXACTLY.
 *
 * If you change a type here, update the Python side too, or the JSON
 * contract breaks silently.
 *
 * Design conventions:
 *   - All distances in METERS
 *   - All rotations in DEGREES (0 = +Y / north)
 *   - All colors as hex strings "#rrggbb"
 *   - Room origin is (0, 0); x grows east, y grows north
 *   - Object positions are the CENTER of the bounding box
 *
 * Ported from I-Design's schemas.py (ETH Zürich), simplified for our stack.
 */

// ======================================================================
// Core primitives
// ======================================================================

export type Dimensions = {
  /** Size along x-axis in meters */
  length: number;
  /** Size along y-axis in meters */
  width: number;
  /** Size along z-axis in meters */
  height: number;
};

export type Position = {
  x: number;
  y: number;
  /** z=0 means on floor */
  z: number;
};

export type Rotation = {
  /** Rotation around z-axis in degrees. 0 = facing +Y (north) */
  z_angle: number;
};

// ======================================================================
// Style bible
// ======================================================================

export type Palette = {
  /** Hex #rrggbb */
  walls: string;
  /** Hex #rrggbb, optional */
  floor_tint?: string | null;
  /** Hex #rrggbb */
  accent: string;
};

export type Materials = {
  dominant_wood?: string | null;
  primary_textile?: string | null;
  metal?: string | null;
};

export type LightingPreset =
  | "warm-soft"   // 3200K, key+fill+rim
  | "cool-bright" // 5600K, higher intensity
  | "dramatic"    // strong key, minimal fill
  | "neutral";    // even three-point

/**
 * Complete style definition that flows through every stage:
 *  - Flux style anchor prompt
 *  - Per-piece 3D generation prompts
 *  - R3F lighting preset
 *  - Post-generation material tint correction (Phase 2)
 */
export type StyleBible = {
  name: string;
  palette: Palette;
  materials: Materials;
  lighting: LightingPreset;
  mood: string;
  forbidden: string[];
  aesthetic_profile_ref?: string | null;
};

// ======================================================================
// Room shell
// ======================================================================

export type WallSide = "north" | "south" | "east" | "west";

export type WallOpening = {
  wall: WallSide;
  /** Distance from wall start in meters */
  x_offset: number;
  width: number;
  kind: "door" | "window";
};

export type RoomShape = "rectangle" | "L-shape" | "U-shape";

export type RoomShell = {
  width_m: number;
  depth_m: number;
  height_m: number;
  shape: RoomShape;
  openings: WallOpening[];
};

// ======================================================================
// Pieces and relations
// ======================================================================

/**
 * Canonical furniture categories.
 *
 * This enum is the single source of truth for furniture types across the
 * whole stack. Ported from v2's FurnitureType enum plus a few additions
 * (armchair, floor_lamp, rug) commonly requested by users.
 *
 * Keep synchronized with v2's configs/furniture_rules.json.
 */
export type FurnitureCategory =
  | "bed"
  | "sofa"
  | "armchair"
  | "chair"
  | "desk"
  | "table"
  | "coffee_table"
  | "nightstand"
  | "wardrobe"
  | "bookshelf"
  | "tv_stand"
  | "floor_lamp"
  | "rug"
  | "shoe_cabinet"
  | "dresser"
  | "ottoman"
  | "bench";

/**
 * A single furniture item before placement.
 *
 * IDs follow `{category}_{n}` — e.g. "sofa_1", "nightstand_1", "nightstand_2".
 * The number disambiguates multiple of the same type.
 */
export type Piece = {
  id: string;
  category: FurnitureCategory | string; // allow string for new categories
  description: string;
  user_requested: boolean;
  dimensions_hint: Dimensions;
};

/**
 * Spatial relations between pieces.
 *
 * Ported from Holodeck's 10-relation taxonomy (Yang et al., CVPR 2024)
 * plus a few common additions (near, far) from their distance constraints.
 *
 * Keep synchronized with Python's RelationType enum.
 */
export type RelationType =
  | "in_front_of"
  | "behind"
  | "left_of"
  | "right_of"
  | "on_top_of"
  | "above"
  | "below"
  | "center_aligned_with"
  | "facing"
  | "against_wall"
  | "near"
  | "far";

/**
 * A constraint between two pieces, or between a piece and a wall.
 *
 * `object` is either a piece ID ("sofa_1") or "wall:{side}" ("wall:north").
 */
export type SpatialRelation = {
  subject: string;
  relation: RelationType;
  object: string;
  distance_m?: number | null;
};

/**
 * Complete unplaced room definition.
 * After the solver runs, this becomes AssembledScene.
 */
export type SceneGraph = {
  style: StyleBible;
  room: RoomShell;
  pieces: Piece[];
  relations: SpatialRelation[];
};

// ======================================================================
// Placed scene
// ======================================================================

/**
 * A piece with concrete solver-assigned coordinates.
 *
 * After 3D generation, `glb_url` is filled in. `preview_glb_url` is the
 * fast TripoSR preview used during iteration; `glb_url` is the hero
 * Hunyuan3D/TRELLIS asset that replaces it silently.
 */
export type PlacedPiece = {
  id: string;
  category: FurnitureCategory | string;
  description: string;
  dimensions: Dimensions;
  position: Position;
  rotation: Rotation;
  is_on_floor: boolean;

  // 3D generation artifacts
  glb_url?: string | null;
  preview_glb_url?: string | null;

  // Diagnostic
  satisfied_relations?: string[];

  // Generation status (client-side only, not sent from Python)
  generation_status?: "pending" | "preview_ready" | "hero_ready" | "failed";

  // Post-generation corrections applied in the viewer:
  //   scale_correction — single scalar factor. Use 1.0 for no correction.
  //     Computed by /design/scale/check using expected category dimensions.
  //   color_tint — RGB channel multipliers for Three.js material.color.
  //     [1,1,1] = identity. Computed by /design/color/suggest-tints from
  //     IDG CIEDE2000 ΔE analysis vs. the StyleBible palette.
  scale_correction?: number | null;
  color_tint?: [number, number, number] | null;
};

/**
 * The complete solved scene — ready for R3F rendering.
 */
export type AssembledScene = {
  style: StyleBible;
  room: RoomShell;
  pieces: PlacedPiece[];

  /** URL of the Flux-generated style anchor image (ArtiScene pattern) */
  reference_image_url?: string | null;

  /** Which layout archetype was applied, if any */
  layout_archetype?: string | null;

  /** v2's multi-objective layout quality score, 0-10 */
  layout_score?: number | null;
  score_breakdown?: Record<string, number> | null;
};

// ======================================================================
// API request / response shapes
// ======================================================================

// --- /design/intent ---

export type IntentRequest = {
  prompt: string;
  room_hint?: RoomShell | null;
  user_context?: Record<string, unknown> | null;
};

export type IntentResponse = {
  scene_graph: SceneGraph;
  needs_clarification: boolean;
  clarification_questions: string[];
  reasoning?: string | null;
};

// --- /design/layout ---

export type LayoutRequest = {
  scene_graph: SceneGraph;
  preferred_archetype?: string | null;
};

export type LayoutResponse = {
  scene: AssembledScene;
  solver_notes: string[];
};

// --- /design/refine ---

export type RefinementAction =
  | "swap_piece"
  | "move_piece"
  | "remove_piece"
  | "add_piece"
  | "refine_style";

export type RefineRequest = {
  current_scene: AssembledScene;
  action: RefinementAction;
  target_piece_id?: string | null;
  instruction: string;
};

export type RefineResponse = {
  scene: AssembledScene;
  changes_made: string[];
  warnings: string[];
};

// --- /design/critique ---

export type CritiqueRequest = {
  scene: AssembledScene;
  rendered_image_url?: string | null;
};

export type CritiqueScore = {
  grade: number; // 1-10
  comment: string;
};

export type CritiqueResponse = {
  realism_and_3d_geometric_consistency: CritiqueScore;
  functionality_and_activity_based_alignment: CritiqueScore;
  layout_and_furniture: CritiqueScore;
  color_scheme_and_material_choices: CritiqueScore;
  overall_aesthetic_and_atmosphere: CritiqueScore;
  overall_grade: number;
  suggestions: string[];
};

// --- /design/archetypes and /design/profiles ---

export type ArchetypesResponse = {
  by_room_type: Record<string, unknown[]>;
};

export type ProfilesResponse = {
  lifestyle: Record<string, unknown>;
  aesthetic: Record<string, unknown>;
};

// ======================================================================
// SSE streaming events
// ======================================================================

/**
 * Events emitted by /api/design-room as the full pipeline runs.
 * Frontend subscribes to show progressive updates to the user.
 */
export type StreamEventType =
  | "intent_started"
  | "intent_complete"
  | "layout_started"
  | "layout_complete"
  | "style_anchor_started"
  | "style_anchor_complete"
  | "piece_preview_started"
  | "piece_preview_ready"
  | "piece_hero_ready"
  | "piece_failed"
  | "scene_complete"
  | "error";

export type StreamEvent =
  | {
      type: "intent_started" | "layout_started" | "style_anchor_started";
      message: string;
    }
  | {
      type: "intent_complete";
      scene_graph: SceneGraph;
    }
  | {
      type: "layout_complete";
      scene: AssembledScene;
    }
  | {
      type: "style_anchor_complete";
      reference_image_url: string;
    }
  | {
      type: "piece_preview_started" | "piece_preview_ready" | "piece_hero_ready";
      piece_id: string;
      glb_url?: string;
    }
  | {
      type: "piece_failed";
      piece_id: string;
      error: string;
    }
  | {
      type: "scene_complete";
      scene: AssembledScene;
      duration_ms: number;
    }
  | {
      type: "error";
      error: string;
      stage: string;
    };
