/**
 * POST /api/director/corrections/{scale-check,color-analyze,color-suggest-tints}
 */

import { NextRequest, NextResponse } from "next/server";
import { proxyToPython } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PATHS: Record<string, string> = {
  "scale-check": "/design/scale/check",
  "color-analyze": "/design/color/analyze",
  "color-suggest-tints": "/design/color/suggest-tints",
};

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> }
): Promise<NextResponse> {
  const { action } = await params;
  if (!(action in PATHS)) {
    return NextResponse.json({ error: `Unknown corrections action: ${action}` }, { status: 400 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  return proxyToPython({ path: PATHS[action], body, timeoutMs: 30_000 });
}
