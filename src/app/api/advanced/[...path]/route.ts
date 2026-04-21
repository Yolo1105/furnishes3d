/**
 * POST /api/advanced/[...path]
 *
 * Thin allow-list proxy to the Python backend's /design/* advanced endpoints.
 * Rate-limited. Path mapping:
 *   /api/advanced/{explain,improve,clarify,infeasibility,...} → /design/{same}
 */

import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, pieceLimiter } from "@/lib/ratelimit/limiter";
import { proxyToPython } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_ENDPOINTS = new Set([
  "explain",
  "improve",
  "clarify",
  "infeasibility",
  "what-if/add",
  "what-if/remove",
  "what-if/replace",
  "refine/v2",
  "color-harmonize",
  "budget-optimize",
]);

export async function POST(
  req: NextRequest,
  { params }: { params: { path: string[] } }
) {
  const limited = checkRateLimit(req, pieceLimiter);
  if (limited) return limited;

  const pathSegment = (params.path ?? []).join("/");
  if (!ALLOWED_ENDPOINTS.has(pathSegment)) {
    return NextResponse.json(
      { error: `Unknown endpoint: ${pathSegment}` },
      { status: 404 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  return proxyToPython({ path: `/design/${pathSegment}`, body });
}
