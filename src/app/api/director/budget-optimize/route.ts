/**
 * POST /api/director/budget-optimize — knapsack/GA/SA budget optimizer.
 * Falls back to an empty-result stub if backend is down.
 */

import { NextRequest, NextResponse } from "next/server";
import { getPythonUrl } from "@/lib/api/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface BudgetRequest {
  pieces?: Array<{ id: string }>;
  budget_usd?: number;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: BudgetRequest;
  try {
    body = (await req.json()) as BudgetRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.pieces || typeof body.budget_usd !== "number") {
    return NextResponse.json(
      { error: "pieces and budget_usd are required" },
      { status: 400 }
    );
  }

  const pythonUrl = getPythonUrl();
  if (pythonUrl) {
    try {
      const response = await fetch(`${pythonUrl}/design/budget`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) {
        return NextResponse.json(await response.json());
      }
    } catch {
      // Fall through to stub
    }
  }

  return NextResponse.json({
    swaps: [],
    unmatched: body.pieces.map((p) => p.id),
    total_cost_usd: 0,
    budget_remaining_usd: body.budget_usd,
    overall_score: 0,
    _note: "Stub response — backend unavailable or endpoint not implemented.",
  });
}
