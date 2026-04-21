/**
 * Room Director schema types — mirrors the Python backend's response shapes.
 *
 * These are used by:
 *   - lib/director/adapter.ts    (convert to/from interior-studio's FurnitureItem)
 *   - lib/director/client.ts     (typed fetch wrappers around /api/director/*)
 *   - lib/director/streaming.ts  (SSE event parsing for /design-room)
 *
 * Keep in sync with room-director-api/app/models/schemas.py.
 */

import { z } from "zod";

// ─── Primitives ────────────────────────────────────────────────────────

// Room Director backend uses z-UP convention:
//   length = x-axis, width = y-axis, height = z-axis (UP)
// Interior-studio uses Three.js y-UP convention:
//   width = x-axis, depth = z-axis, height = y-axis (UP)
// The adapter.ts file handles the mapping between the two.

export const DimensionsZ = z.object({
  length: z.number(), // x-axis
  width: z.number(),  // y-axis
  height: z.number(), // z-axis (UP in backend)
});
export type Dimensions = z.infer<typeof DimensionsZ>;

export const PositionZ = z.object({
  x: z.number(),
  y: z.number(),
  z: z.number().default(0), // UP in backend
});
export type Position = z.infer<typeof PositionZ>;

/** Backend rotation is a z-angle in degrees, wrapped in an object. */
export const RotationZ = z.object({
  z_angle: z.number().default(0),
});
export type Rotation = z.infer<typeof RotationZ>;

// ─── Pieces ────────────────────────────────────────────────────────────

/** A piece the LLM has proposed, before placement. */
export const PieceZ = z.object({
  id: z.string(),
  category: z.string(),
  description: z.string(),
  user_requested: z.boolean().optional().default(true),
  dimensions_hint: DimensionsZ,
});
export type Piece = z.infer<typeof PieceZ>;

/** A piece after the solver has assigned concrete coordinates. */
export const PlacedPieceZ = z.object({
  id: z.string(),
  category: z.string(),
  description: z.string(),
  dimensions: DimensionsZ,
  position: PositionZ,
  rotation: RotationZ, // {z_angle: degrees}
  is_on_floor: z.boolean().default(true),
  glb_url: z.string().optional(),
  preview_glb_url: z.string().optional(),
  satisfied_relations: z.array(z.string()).default([]),
});
export type PlacedPiece = z.infer<typeof PlacedPieceZ>;

// ─── Style + room ──────────────────────────────────────────────────────
// Matches backend app/models/schemas.py exactly:
//   Palette   — walls/accent required, floor_tint optional
//   Materials — all fields optional
//   StyleBible — name, palette, materials, mood required

export const PaletteZ = z.object({
  walls: z.string(),
  floor_tint: z.string().optional(),
  accent: z.string(),
});
export type Palette = z.infer<typeof PaletteZ>;

export const MaterialsZ = z.object({
  dominant_wood: z.string().optional(),
  primary_textile: z.string().optional(),
  metal: z.string().optional(),
});
export type Materials = z.infer<typeof MaterialsZ>;

export const StyleBibleZ = z.object({
  name: z.string(),
  palette: PaletteZ,
  materials: MaterialsZ,
  lighting: z
    .enum(["warm-soft", "cool-bright", "dramatic", "neutral"])
    .default("neutral"),
  mood: z.string(),
  forbidden: z.array(z.string()).default([]),
  aesthetic_profile_ref: z.string().optional(),
});
export type StyleBible = z.infer<typeof StyleBibleZ>;

/** Room dims as backend sends them — width_m, depth_m, height_m. */
export const RoomShellZ = z.object({
  width_m: z.number(),
  depth_m: z.number(),
  height_m: z.number().default(2.7),
  shape: z.enum(["rectangle", "L-shape", "U-shape"]).default("rectangle"),
  openings: z
    .array(
      z.object({
        wall: z.enum(["north", "south", "east", "west"]),
        x_offset: z.number(),
        width: z.number(),
        kind: z.enum(["door", "window"]),
      })
    )
    .default([]),
});
export type RoomShell = z.infer<typeof RoomShellZ>;

// ─── Walls + openings (added per Q2 decision) ──────────────────────────
// Backend will be extended to include these in AssembledScene responses
// so the Planner's validator has real door positions to check.

export const WallSegmentZ = z.object({
  id: z.string(),
  x1: z.number(),
  z1: z.number(),
  x2: z.number(),
  z2: z.number(),
  thickness: z.number().default(0.15),
});
export type WallSegment = z.infer<typeof WallSegmentZ>;

export const OpeningZ = z.object({
  id: z.string(),
  kind: z.enum(["door", "window", "arch"]),
  wallId: z.string().optional(),
  x1: z.number(),
  z1: z.number(),
  x2: z.number(),
  z2: z.number(),
  height: z.number(),
  swing: z.enum(["left", "right"]).optional(),
});
export type Opening = z.infer<typeof OpeningZ>;

// ─── AssembledScene ─────────────────────────────────────────────────────

/** Backend score_breakdown is Dict[str, float] — not per-component objects.
 *  (The layout_quality_bridge.score_breakdown endpoint returns a richer
 *  shape, but AssembledScene itself has the flat form.) */
export const AssembledSceneZ = z.object({
  style: StyleBibleZ,
  room: RoomShellZ,
  pieces: z.array(PlacedPieceZ),
  reference_image_url: z.string().optional(),
  layout_archetype: z.string().optional(),
  // Absolute-coord geometry (turn 2a addition):
  walls: z.array(WallSegmentZ).default([]),
  openings: z.array(OpeningZ).default([]),
  // Diagnostics
  layout_score: z.number().nullable().optional(),
  score_breakdown: z.record(z.number()).nullable().optional(),
});
export type AssembledScene = z.infer<typeof AssembledSceneZ>;

// ─── Streaming events ──────────────────────────────────────────────────

export const StreamEventZ = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("intent"), intent: z.unknown() }),
  z.object({ kind: z.literal("style"), style: StyleBibleZ }),
  z.object({
    kind: z.literal("layout"),
    room: RoomShellZ,
    pieces: z.array(PlacedPieceZ),
  }),
  z.object({
    kind: z.literal("piece_ready"),
    piece_id: z.string(),
    glb_url: z.string(),
    preview_glb_url: z.string().optional(),
  }),
  z.object({ kind: z.literal("scene"), scene: AssembledSceneZ }),
  z.object({ kind: z.literal("error"), message: z.string() }),
  z.object({ kind: z.literal("progress"), stage: z.string(), detail: z.string().optional() }),
]);
export type StreamEvent = z.infer<typeof StreamEventZ>;

// ─── Misc response shapes ──────────────────────────────────────────────

export const BenchmarkInfoZ = z.object({
  name: z.string(),
  description: z.string().optional(),
  purpose: z.string().optional(),
});
export type BenchmarkInfo = z.infer<typeof BenchmarkInfoZ>;

export const ImproveStepZ = z.object({
  id: z.string(),
  title: z.string(),
  rationale: z.string(),
  estimated_impact: z.number(),
  effort: z.enum(["low", "medium", "high"]),
  moves: z.array(z.object({
    piece_id: z.string(),
    new_position: PositionZ.optional(),
    new_rotation: z.number().optional(),
  })).optional(),
});
export type ImproveStep = z.infer<typeof ImproveStepZ>;
