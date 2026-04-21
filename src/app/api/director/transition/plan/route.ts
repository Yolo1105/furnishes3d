/**
 * POST /api/director/transition/plan
 * Returns keep/remove/add lists for converting a room's purpose.
 */

import { NextRequest, NextResponse } from "next/server";
import { proxyToPython } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: { scene?: unknown; from_purpose?: string; to_purpose?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.scene || !body.from_purpose || !body.to_purpose) {
    return NextResponse.json(
      { error: "scene, from_purpose, and to_purpose required" },
      { status: 400 }
    );
  }
  return proxyToPython({
    path: "/design/transition/plan",
    body,
    extraFieldsWhenMissing: { plan: {} },
  });
}
