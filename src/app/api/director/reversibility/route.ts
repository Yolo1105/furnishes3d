/**
 * POST /api/director/reversibility — proxy for Python /design/reversibility/score
 */

import { NextRequest, NextResponse } from "next/server";
import { proxyToPython } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.old_scene) {
    return NextResponse.json({ error: "old_scene required" }, { status: 400 });
  }
  if (!body.new_scene) {
    return NextResponse.json({ error: "new_scene required" }, { status: 400 });
  }
  return proxyToPython({ path: "/design/reversibility/score", body });
}
