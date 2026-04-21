/**
 * Budget layer — Phase 3 integration with your Interior-Design-Generator's
 * knapsack/GA/SA catalog optimizer.
 *
 * Role:
 *   User sets a budget ($3000 say). System takes the generated scene,
 *   looks up catalog items matching each piece, and runs a multi-
 *   objective optimizer to choose the best combination under budget.
 *
 *   Objective function (weighted):
 *     - Visual similarity to generated piece (primary)
 *     - Color palette match (ΔE against style bible)
 *     - Price (stay under budget)
 *     - User preference (if we have approval history)
 *
 * This file provides:
 *   - Types for CatalogItem, BudgetRequest, BudgetOptimization
 *   - Client function that calls /api/budget-optimize
 *   - Stub server implementation (delegates to Python in production)
 *
 * In production, the heavy lifting (GA, SA, branch-and-bound) happens
 * in your Python service. This TS layer is the API boundary.
 */

import type { PlacedPiece } from "@/lib/director/rd-native-schema";

// ======================================================================
// Types
// ======================================================================

export type CatalogItem = {
  /** SKU from furnishes_prod or external catalog */
  id: string;
  category: string;
  title: string;
  price_usd: number;
  image_url: string;
  product_url?: string;
  /** CIELAB Lab color tuple for ΔE matching */
  dominant_lab?: [number, number, number];
  /** Approximate dimensions, for compatibility checking */
  dimensions_m: { length: number; width: number; height: number };
  /** Style tags for retrieval */
  tags: string[];
};

export type BudgetRequest = {
  /** The placed scene from the user's design */
  pieces: PlacedPiece[];
  /** Style context for color matching */
  palette: { walls: string; accent: string; floor_tint?: string | null };
  /** Total budget in USD */
  budget_usd: number;
  /** Optional: prefer premium options where budget allows (0-1) */
  premium_bias?: number;
  /** Objective weights — tune per user preference */
  weights?: {
    similarity?: number; // default 0.5
    color_match?: number; // default 0.3
    price?: number; // default 0.2
  };
};

export type BudgetSwap = {
  /** Generated piece being replaced */
  piece_id: string;
  /** Catalog item chosen */
  catalog_item: CatalogItem;
  /** Fit score — higher is better, [0, 1] */
  fit_score: number;
  /** ΔE to nearest palette color */
  color_delta: number;
};

export type BudgetOptimization = {
  swaps: BudgetSwap[];
  /** Pieces with no good catalog match — user keeps generated version */
  unmatched: string[];
  total_cost_usd: number;
  budget_remaining_usd: number;
  /** Higher is better; total weighted objective score */
  overall_score: number;
};

// ======================================================================
// Client-side API call
// ======================================================================

/**
 * Request a budget-optimized swap set for the current scene.
 * Blocks until the server returns (can take 5-15 seconds for full GA).
 */
export async function optimizeBudget(
  request: BudgetRequest
): Promise<BudgetOptimization> {
  const response = await fetch("/api/budget-optimize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Budget optimization failed: ${detail.slice(0, 300)}`);
  }

  return response.json();
}
