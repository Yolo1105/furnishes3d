/**
 * Room Director ↔ interior-studio adapter.
 *
 * Single place where two type systems meet. Every other file uses
 * interior-studio's FurnitureItem natively.
 *
 * Coordinate system reconciliation:
 *
 *   Room Director backend (Python):
 *     - Position: x (east-west), y (north-south), z (up)
 *     - Dimensions: length (x-axis), width (y-axis), height (z-axis)
 *     - Rotation: { z_angle: degrees } — rotation around the up-axis
 *     - Room: width_m, depth_m, height_m (origin at center, ±half each way)
 *
 *   interior-studio (TypeScript):
 *     - Position: x (east-west), y (UP), z (north-south)
 *     - FurnitureItem: width (X), depth (Z), height (Y)
 *     - Rotation: 0|90|180|270 degrees (snap to 4 directions)
 *     - RoomMeta: minX/maxX/minZ/maxZ/minY/maxY
 *
 * The axis swap (RD's "y-axis" = interior-studio's "z-axis", and RD's "z" up
 * = interior-studio's "y" up) is handled here so no other file has to
 * think about it.
 */

import type {
  FurnitureItem,
  RoomMeta,
  WallSegment as StudioWallSegment,
  Opening as StudioOpening,
} from "@/lib/store/types";
import type {
  AssembledScene,
  PlacedPiece,
  WallSegment,
  Opening,
  Palette,
} from "./schema";

// ─── Rotation helpers ──────────────────────────────────────────────────

/** Snap a z-angle in degrees to the nearest 0/90/180/270. */
export function snapRotation(degrees: number): {
  snapped: 0 | 90 | 180 | 270;
  exact: number;
} {
  const normalized = ((degrees % 360) + 360) % 360;
  const candidates = [0, 90, 180, 270] as const;
  let best: 0 | 90 | 180 | 270 = 0;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = Math.min(Math.abs(normalized - c), Math.abs(normalized - c - 360));
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return { snapped: best, exact: degrees };
}

// ─── Color palette flattening ──────────────────────────────────────────
// Backend Palette is { walls, floor_tint?, accent }. Interior-studio's
// FurnitureItem wants a single color string, so we pick one per piece.

function paletteColorsList(palette: Palette): string[] {
  const colors = [palette.accent, palette.walls];
  if (palette.floor_tint) colors.push(palette.floor_tint);
  return colors;
}

// ─── Piece conversion ──────────────────────────────────────────────────

/** Convert one Room Director piece to an interior-studio furniture item.
 *
 *  Axis mapping (critical):
 *     RD position.x → studio x  (east-west)
 *     RD position.z → studio y  (UP — RD's z is up)
 *     RD position.y → studio z  (north-south — RD's y is depth)
 *     RD dims.length → studio width    (x-axis extent)
 *     RD dims.width  → studio depth    (z-axis / north-south extent)
 *     RD dims.height → studio height   (y-axis / vertical extent)
 *     RD rotation.z_angle (deg) → studio rotation (snapped)
 */
export function pieceToFurniture(
  p: PlacedPiece,
  scene: AssembledScene,
  pieceIndex: number
): FurnitureItem {
  const { snapped, exact } = snapRotation(p.rotation.z_angle);
  const colors = paletteColorsList(scene.style.palette);
  const color = colors[pieceIndex % colors.length] ?? "#cccccc";

  return {
    id: p.id,
    label: p.description,
    shape: p.category,
    color,
    // AXIS SWAP: RD (x, y, z-up) → studio (x, y-up, z-depth)
    x: p.position.x,
    y: p.position.z, // RD "z" = UP = studio "y"
    z: p.position.y, // RD "y" = north-south = studio "z"
    width: p.dimensions.length,   // x-axis extent
    depth: p.dimensions.width,    // z-axis extent (RD's y-width = studio's depth)
    height: p.dimensions.height,  // y-axis extent (up)
    rotation: snapped,
    visible: true,
    nodeNames: [],
    catalogAssetId: p.glb_url ? `rd:${p.id}` : undefined,
    roomId: "main",
    meta: {
      source: "room-director",
      glbUrl: p.glb_url,
      previewGlbUrl: p.preview_glb_url,
      satisfiedRelations: p.satisfied_relations,
      isOnFloor: p.is_on_floor,
      exactRotation: exact,
      sceneStyle: scene.style.name,
      layoutScore: scene.layout_score ?? 0,
      layoutArchetype: scene.layout_archetype,
    },
  };
}

/** Reverse: interior-studio FurnitureItem → Room Director PlacedPiece. */
export function furnitureToPiece(f: FurnitureItem): PlacedPiece {
  const meta = (f.meta ?? {}) as Record<string, unknown>;
  const exactRotation =
    typeof meta.exactRotation === "number" ? meta.exactRotation : f.rotation;

  return {
    id: f.id,
    category: typeof f.shape === "string" ? f.shape : "box",
    description: f.label,
    dimensions: {
      length: f.width,   // reverse of pieceToFurniture
      width: f.depth,
      height: f.height,
    },
    position: {
      x: f.x,
      y: f.z, // reverse axis swap
      z: f.y, // reverse axis swap (studio y UP → RD z UP)
    },
    rotation: { z_angle: exactRotation },
    is_on_floor: (meta.isOnFloor as boolean) ?? f.y === 0,
    glb_url: meta.glbUrl as string | undefined,
    preview_glb_url: meta.previewGlbUrl as string | undefined,
    satisfied_relations: (meta.satisfiedRelations as string[]) ?? [],
  };
}

// ─── Wall + opening conversion ─────────────────────────────────────────
// Both systems use {x1, z1, x2, z2} in 2D floor-plan coordinates, so this
// is a straight pass-through. The only thing to handle is optional thickness
// defaults.

export function rdWallToStudio(w: WallSegment): StudioWallSegment {
  return {
    id: w.id,
    x1: w.x1,
    z1: w.z1,
    x2: w.x2,
    z2: w.z2,
    thickness: w.thickness,
  };
}

export function rdOpeningToStudio(o: Opening): StudioOpening {
  return {
    id: o.id,
    kind: o.kind,
    wallId: o.wallId,
    x1: o.x1,
    z1: o.z1,
    x2: o.x2,
    z2: o.z2,
    height: o.height,
    swing: o.swing,
  };
}

export function studioWallToRd(w: StudioWallSegment): WallSegment {
  return {
    id: w.id,
    x1: w.x1,
    z1: w.z1,
    x2: w.x2,
    z2: w.z2,
    thickness: w.thickness,
  };
}

export function studioOpeningToRd(o: StudioOpening): Opening {
  if (o.kind === "arch") {
    return {
      id: o.id,
      kind: "arch",
      wallId: o.wallId,
      x1: o.x1,
      z1: o.z1,
      x2: o.x2,
      z2: o.z2,
      height: o.height,
    };
  }
  return {
    id: o.id,
    kind: o.kind,
    wallId: o.wallId,
    x1: o.x1,
    z1: o.z1,
    x2: o.x2,
    z2: o.z2,
    height: o.height,
    swing: o.swing,
  };
}

// ─── Room meta ─────────────────────────────────────────────────────────

/** Derive RoomMeta (interior-studio shape) from RD RoomShell. */
export function roomShellToMeta(room: AssembledScene["room"]): RoomMeta {
  return {
    width: room.width_m,
    depth: room.depth_m,
    height: room.height_m,
    minX: -room.width_m / 2,
    maxX: room.width_m / 2,
    minZ: -room.depth_m / 2,
    maxZ: room.depth_m / 2,
    minY: 0,
    maxY: room.height_m,
  };
}

// ─── Whole-scene conversion ────────────────────────────────────────────

export interface StudioScene {
  furniture: FurnitureItem[];
  roomMeta: RoomMeta;
  walls: StudioWallSegment[];
  openings: StudioOpening[];
  source: "room-director";
  style: AssembledScene["style"];
  layoutScore: number;
  scoreBreakdown: Record<string, number> | null;
  layoutArchetype?: string;
  referenceImageUrl?: string;
}

/** Convert a full AssembledScene into all the pieces interior-studio needs. */
export function assembledSceneToStudio(scene: AssembledScene): StudioScene {
  return {
    furniture: scene.pieces.map((p, i) => pieceToFurniture(p, scene, i)),
    roomMeta: roomShellToMeta(scene.room),
    walls: scene.walls.map(rdWallToStudio),
    openings: scene.openings.map(rdOpeningToStudio),
    source: "room-director",
    style: scene.style,
    layoutScore: scene.layout_score ?? 0,
    scoreBreakdown: scene.score_breakdown ?? null,
    layoutArchetype: scene.layout_archetype,
    referenceImageUrl: scene.reference_image_url,
  };
}

/** Reverse: build an AssembledScene from interior-studio state.
 *
 *  Used when sending current scene to /api/director/* endpoints
 *  (improve-ladder, what-if, compare, etc).
 */
export function studioToAssembledScene(input: {
  furniture: FurnitureItem[];
  roomMeta: RoomMeta;
  walls?: StudioWallSegment[];
  openings?: StudioOpening[];
  inheritedStyle?: AssembledScene["style"];
}): AssembledScene {
  const { furniture, roomMeta, walls, openings, inheritedStyle } = input;
  return {
    style:
      inheritedStyle ?? {
        name: "unknown",
        palette: { walls: "#cccccc", accent: "#5C4A3A" },
        materials: {},
        mood: "neutral",
        lighting: "neutral",
        forbidden: [],
      },
    room: {
      width_m: roomMeta.width,
      depth_m: roomMeta.depth,
      height_m: roomMeta.height,
      shape: "rectangle",
      openings: [],
    },
    pieces: furniture.filter((f) => !f.isHidden).map(furnitureToPiece),
    walls: (walls ?? []).map(studioWallToRd),
    openings: (openings ?? []).map(studioOpeningToRd),
    layout_score: null,
    score_breakdown: null,
  };
}
