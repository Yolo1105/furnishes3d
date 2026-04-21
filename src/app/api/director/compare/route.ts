/**
 * POST /api/director/compare — proxy for Python /design/compare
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
  if (!body.scenes) {
    return NextResponse.json({ error: "scenes required" }, { status: 400 });
  }
  return proxyToPython({ path: "/design/compare", body, extraFieldsWhenMissing: { report: {} } });
}
