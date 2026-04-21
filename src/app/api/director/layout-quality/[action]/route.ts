/**
 * POST /api/director/layout-quality/{score-breakdown,metrics}
 */

import { NextRequest, NextResponse } from "next/server";
import { proxyToPython } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIONS = new Set(["score-breakdown", "metrics"]);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> }
): Promise<NextResponse> {
  const { action } = await params;
  if (!ACTIONS.has(action)) {
    return NextResponse.json({ error: `Unknown layout-quality action: ${action}` }, { status: 400 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  return proxyToPython({ path: `/design/layout/${action}`, body, timeoutMs: 30_000 });
}
