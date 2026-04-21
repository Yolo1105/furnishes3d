/**
 * GET    /api/pieces/[id] — fetch single piece
 * DELETE /api/pieces/[id] — remove from catalog
 */

import { NextRequest, NextResponse } from "next/server";
import { deletePiece, getPiece } from "@/lib/studio/pieces-catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validId(id: string): boolean {
  return /^piece_[a-zA-Z0-9_]+$/.test(id);
}

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
): Promise<NextResponse> {
  if (!validId(params.id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }
  try {
    const piece = await getPiece(params.id);
    if (!piece) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json(piece);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
): Promise<NextResponse> {
  if (!validId(params.id)) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }
  try {
    await deletePiece(params.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed" },
      { status: 500 }
    );
  }
}
