/**
 * POST /api/director/infeasibility — proxy for Python /design/infeasibility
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
  if (!body.scene) {
    return NextResponse.json({ error: "scene required" }, { status: 400 });
  }
  if (!body.requested_item) {
    return NextResponse.json({ error: "requested_item required" }, { status: 400 });
  }
  return proxyToPython({ path: "/design/infeasibility", body });
}
