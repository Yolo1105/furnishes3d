/**
 * GET /api/pieces — list recent catalog pieces.
 *
 * Query params:
 *   ?limit=12   (default 24, max 100)
 *   ?source=generate|room_director (filter)
 *
 * Mirrors furnishes_prod /api/furniture/pieces contract.
 */

import { NextRequest, NextResponse } from "next/server";
import { createPiece, listPieces } from "@/lib/studio/pieces-catalog";
import type { CatalogPiece } from "@/lib/studio/studio-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const url = new URL(req.url);
  const limitParam = url.searchParams.get("limit");
  const sourceParam = url.searchParams.get("source");

  const limit = Math.min(
    Math.max(parseInt(limitParam ?? "24", 10) || 24, 1),
    100
  );

  const source =
    sourceParam === "generate" || sourceParam === "room_director"
      ? sourceParam
      : undefined;

  try {
    const pieces = await listPieces({ limit, source });
    return NextResponse.json({ pieces });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/pieces — create a catalog entry.
 *
 * Used by the Budget tab's "Send basket to Arrange" flow to create
 * placeholder pieces (no GLB yet) so Arrange can show them as boxes.
 * Also usable for direct imports from other workflows.
 */
type CreateBody = {
  title?: string;
  prompt?: string;
  quality?: CatalogPiece["quality"];
  providerImageUrl?: string | null;
  providerGlbUrl?: string | null;
  sourcePieceId?: string | null;
  source?: CatalogPiece["source"];
  roomContext?: string | null;
};

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: CreateBody;
  try {
    body = (await req.json()) as CreateBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.title || !body.prompt) {
    return NextResponse.json(
      { error: "title and prompt are required" },
      { status: 400 }
    );
  }

  try {
    const piece = await createPiece({
      title: body.title,
      prompt: body.prompt,
      quality: body.quality ?? {
        tier: "balanced",
        imageQuality: "balanced",
        meshQuality: "balanced",
        meshModel: "hunyuan3d",
      },
      providerImageUrl: body.providerImageUrl ?? null,
      providerGlbUrl: body.providerGlbUrl ?? null,
      sourcePieceId: body.sourcePieceId ?? null,
      source: body.source ?? "generate",
      roomContext: body.roomContext ?? null,
    });
    return NextResponse.json(piece);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create" },
      { status: 500 }
    );
  }
}
