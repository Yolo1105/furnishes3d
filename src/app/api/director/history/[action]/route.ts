/**
 * /api/director/history/* — layout version history proxy.
 *
 * POST /api/director/history/{save,undo,redo}
 * GET  /api/director/history/list?session_id=...
 * GET  /api/director/history/{versionId}?session_id=...
 */

import { NextRequest, NextResponse } from "next/server";
import { proxyToPython } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> }
): Promise<NextResponse> {
  const { action } = await params;
  if (!["save", "undo", "redo"].includes(action)) {
    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  return proxyToPython({ path: `/design/history/${action}`, body, timeoutMs: 10_000 });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ action: string }> }
): Promise<NextResponse> {
  const { action } = await params;
  const sessionId = req.nextUrl.searchParams.get("session_id");
  if (!sessionId) {
    return NextResponse.json({ error: "session_id required" }, { status: 400 });
  }

  const path =
    action === "list"
      ? `/design/history/list?session_id=${encodeURIComponent(sessionId)}`
      : `/design/history/version/${encodeURIComponent(action)}?session_id=${encodeURIComponent(sessionId)}`;

  return proxyToPython({ path, method: "GET", timeoutMs: 10_000 });
}
