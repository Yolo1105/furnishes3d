/**
 * POST /api/arrange/resolve
 *
 * Takes the current Arrange tab's pieces + room and asks the Python
 * service to re-solve the layout with rule-aware placement.
 *
 * Request:
 *   {
 *     room: { widthM, depthM, shape },
 *     pieces: Array<{ id, title, category }>
 *   }
 *
 * Response:
 *   {
 *     placements: Array<{ pieceId, orderIndex, x, z, rotationY }>,
 *     reason?: string   // populated on fallback
 *   }
 *
 * If the Python service is unavailable, returns a linear-back-wall
 * placement so the UI still works.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  buildLinearPlacements,
  type ArrangedPlacement,
} from "@/lib/studio/arrange-math";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ReqBody = {
  room?: { widthM?: number; depthM?: number; shape?: string };
  pieces?: Array<{ id?: string; title?: string; category?: string }>;
};

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: ReqBody;
  try {
    body = (await req.json()) as ReqBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const widthM =
    typeof body.room?.widthM === "number" && body.room.widthM > 0
      ? body.room.widthM
      : 4;
  const depthM =
    typeof body.room?.depthM === "number" && body.room.depthM > 0
      ? body.room.depthM
      : 4;
  const pieces = Array.isArray(body.pieces) ? body.pieces : [];
  const pieceIds = pieces
    .map((p) => (typeof p?.id === "string" ? p.id : null))
    .filter((id): id is string => id !== null);

  const pythonUrl = process.env.ROOM_DIRECTOR_API_URL;
  if (!pythonUrl || pieceIds.length === 0) {
    // Fallback to linear placement
    return NextResponse.json({
      placements: buildLinearPlacements(pieceIds, widthM),
      reason: !pythonUrl
        ? "Python service not configured; using linear placement"
        : "No pieces to solve",
    });
  }

  // Build a minimal SceneGraph payload that v2's layout solver accepts.
  // We pass dimension hints synthesized from the category so the solver
  // has enough info to place things.
  try {
    const layoutRes = await fetch(`${pythonUrl}/design/layout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scene_graph: {
          style_bible: minimalStyleBible(),
          room: {
            width_m: widthM,
            depth_m: depthM,
            height_m: 2.7,
            shape: body.room?.shape ?? "rectangle",
            openings: [],
          },
          pieces: pieces.map((p, i) => ({
            id: p.id ?? `arrange_${i}`,
            category: p.category ?? "other",
            description: p.title ?? "",
            user_requested: true,
            dimensions_hint: defaultDimsFor(p.category ?? "other"),
          })),
          relations: [],
        },
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!layoutRes.ok) {
      return NextResponse.json({
        placements: buildLinearPlacements(pieceIds, widthM),
        reason: `Python service returned ${layoutRes.status}`,
      });
    }

    const data = (await layoutRes.json()) as {
      scene?: { pieces?: Array<{
        id: string;
        position?: { x: number; y: number; z: number };
        rotation?: { z_angle: number };
      }> };
    };

    const placedFromPython = data.scene?.pieces ?? [];
    const placements: ArrangedPlacement[] = placedFromPython.map((p, i) => ({
      pieceId: p.id,
      orderIndex: i,
      // Python uses (x, y) with y being depth; we use (x, z) with z being depth.
      // Origin: Python places at room center already, convert to our origin at center.
      x: (p.position?.x ?? widthM / 2) - widthM / 2,
      z: (p.position?.y ?? depthM / 2) - depthM / 2,
      rotationY: p.rotation?.z_angle ?? 0,
    }));

    if (placements.length === 0) {
      return NextResponse.json({
        placements: buildLinearPlacements(pieceIds, widthM),
        reason: "Solver returned empty layout; using linear placement",
      });
    }

    return NextResponse.json({ placements });
  } catch (err) {
    return NextResponse.json({
      placements: buildLinearPlacements(pieceIds, widthM),
      reason: `Python unreachable: ${err instanceof Error ? err.message : "error"}`,
    });
  }
}

// ======================================================================
// Helpers
// ======================================================================

function minimalStyleBible() {
  return {
    name: "neutral",
    palette: { walls: "#f0ede5", accent: "#d46438", floor_tint: "#a08060" },
    materials: {},
    lighting: "neutral",
    mood: "neutral",
    forbidden: [],
  };
}

function defaultDimsFor(category: string): { length: number; width: number; height: number } {
  const map: Record<string, { length: number; width: number; height: number }> = {
    bed: { length: 2.0, width: 1.6, height: 0.5 },
    sofa: { length: 2.2, width: 0.9, height: 0.85 },
    armchair: { length: 0.9, width: 0.9, height: 0.9 },
    chair: { length: 0.55, width: 0.55, height: 0.9 },
    desk: { length: 1.4, width: 0.7, height: 0.75 },
    table: { length: 1.2, width: 0.7, height: 0.45 },
    nightstand: { length: 0.5, width: 0.4, height: 0.55 },
    wardrobe: { length: 1.2, width: 0.6, height: 2.0 },
    bookshelf: { length: 0.9, width: 0.3, height: 1.8 },
    tv_stand: { length: 1.6, width: 0.4, height: 0.5 },
    floor_lamp: { length: 0.4, width: 0.4, height: 1.6 },
    rug: { length: 2.4, width: 1.6, height: 0.02 },
  };
  return map[category] ?? { length: 0.8, width: 0.6, height: 0.8 };
}
