/**
 * POST /api/director/variants
 *
 * Generate N alternate layouts of the same scene graph. Each variant is
 * a fresh /design/layout call with a different random seed.
 *
 * Doesn't use proxyToPython because it fans out to N parallel calls and
 * merges results, even if some individual variants fail.
 */

import { NextRequest, NextResponse } from "next/server";
import { getPythonUrl } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type VariantResult = {
  seed: number;
  scene: unknown;
  score: number | null;
  error?: string;
};

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: { scene_graph?: unknown; count?: number };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.scene_graph) {
    return NextResponse.json({ error: "scene_graph required" }, { status: 400 });
  }

  const count = Math.min(Math.max(body.count ?? 3, 1), 5);
  const pythonUrl = getPythonUrl();
  if (!pythonUrl) {
    return NextResponse.json(
      { variants: [], error: "Python service not configured" },
      { status: 503 }
    );
  }

  const baseSeed = Date.now() & 0xffff;
  const seeds = Array.from({ length: count }, (_, i) => baseSeed + i * 1013);

  const promises = seeds.map(async (seed): Promise<VariantResult> => {
    try {
      const res = await fetch(`${pythonUrl}/design/layout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scene_graph: body.scene_graph, seed }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        return { seed, scene: null, score: null, error: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as { scene?: unknown; score?: number };
      return {
        seed,
        scene: data.scene ?? null,
        score: typeof data.score === "number" ? data.score : null,
      };
    } catch (err) {
      return {
        seed,
        scene: null,
        score: null,
        error: err instanceof Error ? err.message : "fetch failed",
      };
    }
  });

  const variants = await Promise.all(promises);
  return NextResponse.json({ variants });
}
