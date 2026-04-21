/**
 * Arrange-tab math — piece placement on the floor plane.
 *
 * Two functions:
 *   1. linearBackWallPlacement — deterministic spacing, our baseline (same as
 *      furnishes_prod's studioPlacementForIndex)
 *   2. resolveWithAI — calls our Python service's /design/layout endpoint to
 *      get rule-aware positions (bed against wall, nightstand near bed, etc.)
 *
 * Room coordinates: origin at room center, +X east, +Z north.
 * (R3F / three.js uses Y-up, so "floor plane" is XZ.)
 */

import type {
  ArrangedPlacement,
  CatalogPiece,
  RoomShapePreset,
} from "@/lib/studio/studio-types";

export type { ArrangedPlacement };

/**
 * Linear placement along the back wall — matches furnishes_prod's
 * studioPlacementForIndex exactly.
 */
export function linearBackWallPlacement(args: {
  widthM: number;
  placedCount: number;
  orderIndex: number;
}): { x: number; z: number; rotationY: number } {
  const { widthM, placedCount: n, orderIndex: i } = args;
  if (n <= 0 || i < 0 || i >= n) {
    return { x: 0, z: 0.15, rotationY: 0 };
  }
  const spacing = Math.min(1.5, widthM / Math.max(n + 1, 2));
  const x = (i - (n - 1) / 2) * spacing;
  return { x, z: 0.15, rotationY: 0 };
}

/**
 * Build placements for a list of piece ids along the back wall.
 */
export function buildLinearPlacements(
  pieceIds: string[],
  widthM: number
): ArrangedPlacement[] {
  return pieceIds.map((id, i) => {
    const { x, z, rotationY } = linearBackWallPlacement({
      widthM,
      placedCount: pieceIds.length,
      orderIndex: i,
    });
    return { pieceId: id, orderIndex: i, x, z, rotationY };
  });
}

/**
 * Re-solve the current arrangement using the Python service.
 *
 * Takes the current pieces + room, sends them to /api/arrange/resolve (our
 * proxy), which forwards to Python /design/layout. Returns new placements
 * with rule-aware positions.
 *
 * If the Python service is unavailable or returns an error, falls back to
 * the existing placements so the UI never ends up empty.
 */
export async function resolveWithAI(args: {
  pieces: CatalogPiece[];
  room: RoomShapePreset;
  current: ArrangedPlacement[];
}): Promise<{ ok: boolean; placements: ArrangedPlacement[]; reason?: string }> {
  try {
    const res = await fetch("/api/arrange/resolve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        room: {
          widthM: args.room.widthM,
          depthM: args.room.depthM,
          shape: args.room.id,
        },
        pieces: args.pieces.map((p) => ({
          id: p.id,
          title: p.title,
          // Pass category inferred from title/prompt; v2 uses these for rules.
          category: inferCategory(p.title, p.prompt),
        })),
      }),
    });

    if (!res.ok) {
      return {
        ok: false,
        placements: args.current,
        reason: `Solver returned ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      placements: ArrangedPlacement[];
    };
    if (!Array.isArray(data.placements) || data.placements.length === 0) {
      return { ok: false, placements: args.current, reason: "Empty solver response" };
    }
    return { ok: true, placements: data.placements };
  } catch (err) {
    return {
      ok: false,
      placements: args.current,
      reason: err instanceof Error ? err.message : "Network error",
    };
  }
}

/**
 * Heuristic: infer a furniture category from the title/prompt.
 * The Python v2 service needs categories to pick which spatial rules
 * to apply ("bed against wall", "desk near window", etc.)
 */
export function inferCategory(title: string, prompt: string): string {
  const text = `${title} ${prompt}`.toLowerCase();
  const categories: Array<{ key: string; hints: string[] }> = [
    { key: "bed", hints: ["bed", "mattress", "headboard"] },
    { key: "sofa", hints: ["sofa", "sectional", "couch", "loveseat"] },
    { key: "armchair", hints: ["armchair", "lounge chair", "accent chair"] },
    { key: "chair", hints: ["chair", "stool", "bench"] },
    { key: "desk", hints: ["desk", "workstation"] },
    { key: "table", hints: ["table", "coffee table", "side table"] },
    { key: "nightstand", hints: ["nightstand", "bedside"] },
    { key: "wardrobe", hints: ["wardrobe", "dresser", "closet"] },
    { key: "bookshelf", hints: ["bookshelf", "shelf", "shelving"] },
    { key: "tv_stand", hints: ["tv stand", "media console", "entertainment"] },
    { key: "floor_lamp", hints: ["floor lamp", "standing lamp"] },
    { key: "rug", hints: ["rug", "carpet"] },
  ];
  for (const c of categories) {
    if (c.hints.some((h) => text.includes(h))) return c.key;
  }
  return "other";
}
