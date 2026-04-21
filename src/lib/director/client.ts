/**
 * Typed client for /api/director/* proxy endpoints.
 *
 * Every function here is a thin wrapper that:
 *   1. POSTs to a Next.js proxy route
 *   2. Validates the response with the Zod schemas from ./schema.ts
 *   3. Returns a typed result
 *
 * If the backend is unavailable, the proxy returns 502/503 and these
 * wrappers throw. Callers are responsible for catching and showing
 * friendly errors (lib/utils/friendlyError.ts for the pattern).
 */

import {
  AssembledSceneZ,
  BenchmarkInfoZ,
  ImproveStepZ,
  type AssembledScene,
  type BenchmarkInfo,
  type ImproveStep,
} from "./schema";
import { z } from "zod";

// ─── Error helpers ─────────────────────────────────────────────────────

export class DirectorApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "DirectorApiError";
  }
}

async function postJson<S extends z.ZodTypeAny>(
  path: string,
  body: unknown,
  schema: S
): Promise<z.infer<S>> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as { error?: string })?.error ?? `HTTP ${res.status}`;
    throw new DirectorApiError(err, res.status, data);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new DirectorApiError(
      `Invalid response from ${path}: ${parsed.error.message}`,
      200,
      data
    );
  }
  return parsed.data;
}

async function getJson<S extends z.ZodTypeAny>(
  path: string,
  schema: S
): Promise<z.infer<S>> {
  const res = await fetch(path, { method: "GET" });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data as { error?: string })?.error ?? `HTTP ${res.status}`;
    throw new DirectorApiError(err, res.status, data);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new DirectorApiError(
      `Invalid response from ${path}: ${parsed.error.message}`,
      200,
      data
    );
  }
  return parsed.data;
}

// ─── Benchmarks ────────────────────────────────────────────────────────

const BenchmarkListZ = z.object({
  available: z.boolean().default(true),
  benchmarks: z.array(BenchmarkInfoZ),
});

export async function listBenchmarks(): Promise<BenchmarkInfo[]> {
  const r = await getJson("/api/director/benchmarks", BenchmarkListZ);
  return r.benchmarks;
}

export async function loadBenchmark(
  name: string,
  asSceneGraph = false
): Promise<unknown> {
  const suffix = asSceneGraph ? "&scene_graph=1" : "";
  const res = await fetch(
    `/api/director/benchmarks?name=${encodeURIComponent(name)}${suffix}`
  );
  if (!res.ok) throw new DirectorApiError("Load failed", res.status);
  return res.json();
}

// ─── Layout quality + improvement ──────────────────────────────────────

const ScoreBreakdownResponseZ = z.object({
  components: z.record(
    z.object({
      score: z.number(),
      max: z.number(),
      issues: z.array(z.string()).default([]),
    })
  ),
  total: z.number(),
  max_total: z.number().default(0),
  normalized: z.number().default(0),
  notes: z.array(z.string()).default([]),
});
export type ScoreBreakdown = z.infer<typeof ScoreBreakdownResponseZ>;

export async function scoreLayout(
  scene: AssembledScene,
  roomConfig: { room_width: number; room_height: number; doors: unknown[] }
): Promise<ScoreBreakdown> {
  return postJson(
    "/api/director/layout-quality/score-breakdown",
    { scene, room_config: roomConfig },
    ScoreBreakdownResponseZ
  );
}

const ImproveLadderResponseZ = z.object({
  available: z.boolean().default(true),
  steps: z.array(ImproveStepZ).default([]),
});

export async function getImproveLadder(
  scene: AssembledScene,
  maxSteps = 5
): Promise<ImproveStep[]> {
  const r = await postJson(
    "/api/director/improve-ladder",
    { scene, max_steps: maxSteps },
    ImproveLadderResponseZ
  );
  return r.steps;
}

// ─── What-if ───────────────────────────────────────────────────────────

const WhatIfResponseZ = z.object({
  fits: z.boolean(),
  reason: z.string().optional(),
  score_delta: z.number().optional(),
  cascade: z
    .array(
      z.object({
        piece_id: z.string(),
        reason: z.string(),
      })
    )
    .default([]),
});
export type WhatIfResponse = z.infer<typeof WhatIfResponseZ>;

export async function whatIfAdd(
  scene: AssembledScene,
  piece: { category: string; description: string; dimensions_hint: { width: number; depth: number; height: number } }
): Promise<WhatIfResponse> {
  return postJson("/api/director/what-if/add", { scene, piece }, WhatIfResponseZ);
}

export async function whatIfRemove(
  scene: AssembledScene,
  pieceId: string
): Promise<WhatIfResponse> {
  return postJson("/api/director/what-if/remove", { scene, piece_id: pieceId }, WhatIfResponseZ);
}

export async function whatIfReplace(
  scene: AssembledScene,
  pieceId: string,
  replacement: { category: string; description: string; dimensions_hint: { width: number; depth: number; height: number } }
): Promise<WhatIfResponse> {
  return postJson(
    "/api/director/what-if/replace",
    { scene, piece_id: pieceId, replacement },
    WhatIfResponseZ
  );
}

// ─── Variants (parallel layout generation) ─────────────────────────────

const VariantsResponseZ = z.object({
  variants: z.array(
    z.object({
      seed: z.number(),
      scene: AssembledSceneZ.nullable(),
      score: z.number().nullable(),
      error: z.string().optional(),
    })
  ),
});

export async function generateVariants(
  sceneGraph: unknown,
  count = 3
): Promise<z.infer<typeof VariantsResponseZ>["variants"]> {
  const r = await postJson(
    "/api/director/variants",
    { scene_graph: sceneGraph, count },
    VariantsResponseZ
  );
  return r.variants;
}

// ─── Explain ───────────────────────────────────────────────────────────

const ExplainResponseZ = z.object({
  summary: z.string(),
  per_piece: z.record(z.string()).optional(),
  rules_fired: z.array(z.string()).default([]),
});
export type ExplainResponse = z.infer<typeof ExplainResponseZ>;

export async function explainScene(
  scene: AssembledScene,
  intent?: unknown
): Promise<ExplainResponse> {
  return postJson("/api/director/explain", { scene, intent }, ExplainResponseZ);
}

// ─── Transition ────────────────────────────────────────────────────────

const TransitionPlanResponseZ = z.object({
  available: z.boolean().default(true),
  plan: z.object({
    items_to_keep: z.array(z.string()).default([]),
    items_to_remove: z.array(z.string()).default([]),
    items_to_add: z
      .array(
        z.object({
          category: z.string(),
          description: z.string(),
        })
      )
      .default([]),
  }),
});
export type TransitionPlan = z.infer<typeof TransitionPlanResponseZ>["plan"];

export async function planTransition(
  scene: AssembledScene,
  fromPurpose: string,
  toPurpose: string
): Promise<TransitionPlan> {
  const r = await postJson(
    "/api/director/transition/plan",
    { scene, from_purpose: fromPurpose, to_purpose: toPurpose },
    TransitionPlanResponseZ
  );
  return r.plan;
}

// ─── Budget ────────────────────────────────────────────────────────────

const BudgetCatalogItemZ = z.object({
  category: z.string(),
  style: z.string(),
  price: z.number(),
});
export type BudgetCatalogItem = z.infer<typeof BudgetCatalogItemZ>;

const BudgetCategoryStatsZ = z.object({
  count: z.number(),
  min: z.number(),
  max: z.number(),
  mean: z.number(),
  p50: z.number(),
  histogram: z
    .object({
      bin_edges: z.array(z.number()),
      counts: z.array(z.number()),
    })
    .nullable()
    .optional(),
});
export type BudgetCategoryStats = z.infer<typeof BudgetCategoryStatsZ>;

const BudgetCatalogResponseZ = z.object({
  items: z.array(BudgetCatalogItemZ),
  stats_by_category: z.record(BudgetCategoryStatsZ),
  available_styles: z.array(z.string()),
  available_categories: z.array(z.string()),
});
export type BudgetCatalogResponse = z.infer<typeof BudgetCatalogResponseZ>;

export interface BudgetCatalogFilters {
  style?: string;
  categories?: string[];
  min_price?: number;
  max_price?: number;
  limit?: number;
  sort?: "price_asc" | "price_desc";
  histogram_bins?: number;
}

export async function browseBudgetCatalog(
  filters: BudgetCatalogFilters
): Promise<BudgetCatalogResponse> {
  return postJson(
    "/api/director/budget/catalog",
    filters,
    BudgetCatalogResponseZ
  );
}

const BudgetBasketItemZ = z.object({
  category: z.string(),
  style: z.string(),
  price: z.number(),
});
export type BudgetBasketItem = z.infer<typeof BudgetBasketItemZ>;

const BudgetKnapsackResponseZ = z.object({
  basket: z.array(BudgetBasketItemZ),
  total: z.number(),
  budget: z.number(),
  remaining: z.number(),
  status: z.enum(["optimal", "greedy", "partial", "infeasible"]),
  missing_categories: z.array(z.string()),
  notes: z.array(z.string()).default([]),
});
export type BudgetKnapsackResponse = z.infer<typeof BudgetKnapsackResponseZ>;

export interface BudgetKnapsackRequest {
  budget: number;
  style: string;
  required_categories: string[];
  max_items_per_category?: number;
  random_seed?: number;
}

export async function solveBudgetKnapsack(
  req: BudgetKnapsackRequest
): Promise<BudgetKnapsackResponse> {
  return postJson(
    "/api/director/budget/knapsack",
    req,
    BudgetKnapsackResponseZ
  );
}

export interface BudgetHybridRequest extends BudgetKnapsackRequest {
  iterations?: number;
}

export async function solveBudgetHybrid(
  req: BudgetHybridRequest
): Promise<BudgetKnapsackResponse> {
  // hybrid response is the same shape as knapsack (+ implementation details)
  return postJson(
    "/api/director/budget/hybrid",
    req,
    BudgetKnapsackResponseZ
  );
}
