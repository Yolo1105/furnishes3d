/**
 * POST /api/director/mix — proxy for Python /design/mix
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
  if (!body.scene_a) {
    return NextResponse.json({ error: "scene_a required" }, { status: 400 });
  }
  if (!body.scene_b) {
    return NextResponse.json({ error: "scene_b required" }, { status: 400 });
  }
  return proxyToPython({ path: "/design/mix", body });
}
