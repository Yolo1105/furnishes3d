/**
 * GET /api/director/benchmarks
 * GET /api/director/benchmarks?name=<n>
 * GET /api/director/benchmarks?name=<n>&scene_graph=1
 */

import { NextRequest, NextResponse } from "next/server";
import { proxyToPython } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const name = req.nextUrl.searchParams.get("name");
  const asSceneGraph = req.nextUrl.searchParams.get("scene_graph") === "1";

  const path = name
    ? `/design/benchmarks/${encodeURIComponent(name)}${asSceneGraph ? "/scene-graph" : ""}`
    : `/design/benchmarks`;

  return proxyToPython({
    path,
    method: "GET",
    timeoutMs: 10_000,
    extraFieldsWhenMissing: { benchmarks: [] },
  });
}
