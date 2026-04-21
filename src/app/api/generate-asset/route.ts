/**
 * POST /api/generate-asset
 *
 * Regenerate a single piece's GLB. Used when the user taps "retry this
 * piece" in the editor, or when a piece fails and we want to try again
 * with a different seed.
 *
 * Request:
 *   { piece: Piece, style: StyleBible, tier: "preview" | "hero", seed?: number }
 *
 * Response (synchronous, ~45s for hero):
 *   { glb_url: string, provider: string, duration_ms: number }
 */

import { NextRequest, NextResponse } from "next/server";

import type { Piece, StyleBible } from "@/lib/director/rd-native-schema";
import { generatePiece2D } from "@/lib/pipeline/style-anchor";
import {
  getDefaultHeroProvider,
  getDefaultPreviewProvider,
} from "@/lib/providers";
import {
  checkRateLimit,
  pieceLimiter,
} from "@/lib/ratelimit/limiter";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  piece: Piece;
  style: StyleBible;
  tier: "preview" | "hero";
  seed?: number;
};

export async function POST(req: NextRequest) {
  const limited = checkRateLimit(req, pieceLimiter);
  if (limited) return limited;

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.piece || !body.style) {
    return NextResponse.json(
      { error: "piece and style are required" },
      { status: 400 }
    );
  }

  try {
    // Step 1: generate 2D reference
    const { url: imageUrl } = await generatePiece2D(body.piece, body.style);

    // Step 2: generate GLB
    const provider =
      body.tier === "preview"
        ? getDefaultPreviewProvider()
        : getDefaultHeroProvider();

    const result = await provider.generate({
      image_url: imageUrl,
      tier: body.tier === "preview" ? "preview" : "balanced",
      max_faces: 15000,
      seed: body.seed,
    });

    return NextResponse.json({
      glb_url: result.glb_url,
      provider: result.provider,
      duration_ms: result.duration_ms,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
