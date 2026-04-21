/**
 * Typed HTTP client for the room-director-api Python service.
 *
 * Every call is server-side only — this module must never be imported
 * from a client component. The Python service URL contains internal
 * network addresses in production and would expose internal topology
 * if leaked to the browser.
 *
 * Usage:
 *   import { directorApi } from '@/lib/director/rd-api-client';
 *   const intent = await directorApi.designIntent({ prompt: "..." });
 */

import "server-only";

import type {
  ArchetypesResponse,
  CritiqueRequest,
  CritiqueResponse,
  IntentRequest,
  IntentResponse,
  LayoutRequest,
  LayoutResponse,
  ProfilesResponse,
  RefineRequest,
  RefineResponse,
} from "./rd-native-schema";

// ----------------------------------------------------------------------
// Configuration
// ----------------------------------------------------------------------

const API_BASE_URL =
  process.env.ROOM_DIRECTOR_API_URL || "http://localhost:8000";

const DEFAULT_TIMEOUT_MS = 30_000; // 30s; layout can be slow on first call

// ----------------------------------------------------------------------
// Error types
// ----------------------------------------------------------------------

export class DirectorApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly endpoint: string,
    public readonly responseBody?: unknown
  ) {
    super(message);
    this.name = "DirectorApiError";
  }
}

export class DirectorApiTimeoutError extends Error {
  constructor(endpoint: string, timeoutMs: number) {
    super(`Timeout after ${timeoutMs}ms calling ${endpoint}`);
    this.name = "DirectorApiTimeoutError";
  }
}

// ----------------------------------------------------------------------
// Low-level fetch wrapper
// ----------------------------------------------------------------------

async function request<T>(
  endpoint: string,
  options: {
    method: "GET" | "POST";
    body?: unknown;
    timeoutMs?: number;
  }
): Promise<T> {
  const { method, body, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const url = `${API_BASE_URL}${endpoint}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    let parsed: unknown;
    const text = await response.text();
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }

    if (!response.ok) {
      const detail =
        typeof parsed === "object" && parsed && "detail" in parsed
          ? String((parsed as { detail: unknown }).detail)
          : response.statusText;
      throw new DirectorApiError(
        `${method} ${endpoint} failed: ${detail}`,
        response.status,
        endpoint,
        parsed
      );
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof DirectorApiError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new DirectorApiTimeoutError(endpoint, timeoutMs);
    }
    throw new DirectorApiError(
      `Network error calling ${endpoint}: ${err instanceof Error ? err.message : String(err)}`,
      0,
      endpoint
    );
  } finally {
    clearTimeout(timeout);
  }
}

// ----------------------------------------------------------------------
// Typed endpoint wrappers
// ----------------------------------------------------------------------

export const directorApi = {
  /**
   * Health check. Returns undefined on failure rather than throwing so
   * callers can do feature-flag style checks.
   */
  async health(): Promise<{
    status: string;
    v2_available: boolean;
    claude_enabled: boolean;
  } | null> {
    try {
      return await request("/health", { method: "GET", timeoutMs: 5000 });
    } catch {
      return null;
    }
  },

  /**
   * Parse user prompt into a structured scene graph.
   * Combines v2's NLP pattern parser with Claude enrichment.
   *
   * If `useMultiAgent` is true, routes to the 3-agent pipeline
   * (Designer → Architect → Engineer) instead of the fast single-call
   * path. Slower (3 Claude round-trips vs 1) but produces better-grounded
   * scene graphs with explicit relational metadata and pre-flight
   * validation flags.
   */
  designIntent(
    req: IntentRequest,
    opts: { useMultiAgent?: boolean } = {}
  ): Promise<IntentResponse> {
    const endpoint = opts.useMultiAgent
      ? "/design/intent/multi-agent"
      : "/design/intent";
    return request(endpoint, {
      method: "POST",
      body: req,
      timeoutMs: opts.useMultiAgent ? 90_000 : 45_000,
    });
  },

  /**
   * Solve a scene graph into concrete placed pieces.
   * Uses v2's SequentialWFCGenerator + RuleEngine.
   */
  designLayout(req: LayoutRequest): Promise<LayoutResponse> {
    return request("/design/layout", {
      method: "POST",
      body: req,
      timeoutMs: 30_000,
    });
  },

  /**
   * Apply a refinement action (swap/move/add/remove/style).
   */
  designRefine(req: RefineRequest): Promise<RefineResponse> {
    return request("/design/refine", {
      method: "POST",
      body: req,
      timeoutMs: 30_000,
    });
  },

  /**
   * 5-dimension critique via Claude Vision.
   */
  designCritique(req: CritiqueRequest): Promise<CritiqueResponse> {
    return request("/design/critique", {
      method: "POST",
      body: req,
      timeoutMs: 30_000,
    });
  },

  /**
   * Load v2's layout_archetypes.yaml.
   * Cache this — it doesn't change per request.
   */
  getArchetypes(): Promise<ArchetypesResponse> {
    return request("/design/archetypes", { method: "GET", timeoutMs: 5000 });
  },

  /**
   * Load v2's lifestyle and aesthetic profiles.
   */
  getProfiles(): Promise<ProfilesResponse> {
    return request("/design/profiles", { method: "GET", timeoutMs: 5000 });
  },

  // ===== Turn 6 advanced endpoints =====

  /**
   * Ask for clarification questions when intent is ambiguous.
   * Call after designIntent if needs_clarification is true.
   */
  clarify(intent: Record<string, unknown>): Promise<{
    needs_clarification: boolean;
    questions: { text: string; options: string[]; reason: string }[];
  }> {
    return request("/design/clarify", {
      method: "POST",
      body: { intent },
      timeoutMs: 10_000,
    });
  },

  /**
   * Get a natural-language explanation of the current layout.
   */
  explain(payload: {
    scene: unknown;
    intent?: Record<string, unknown>;
  }): Promise<{
    summary: string;
    per_piece: Record<string, string>;
    rules_applied: string[];
  }> {
    return request("/design/explain", {
      method: "POST",
      body: payload,
      timeoutMs: 20_000,
    });
  },

  /**
   * Explain why a specific item can't be placed, with suggestions.
   */
  infeasibility(payload: {
    scene: unknown;
    requested_item: string;
  }): Promise<{ reason: string; suggestions: string[] }> {
    return request("/design/infeasibility", {
      method: "POST",
      body: payload,
      timeoutMs: 15_000,
    });
  },

  /**
   * What-if analysis: add a piece.
   */
  whatIfAdd(payload: {
    scene: unknown;
    new_piece: unknown;
  }): Promise<{ analysis: Record<string, unknown> }> {
    return request("/design/what-if/add", {
      method: "POST",
      body: payload,
      timeoutMs: 15_000,
    });
  },

  /**
   * What-if analysis: remove a piece.
   */
  whatIfRemove(payload: {
    scene: unknown;
    piece_id: string;
  }): Promise<{ analysis: Record<string, unknown> }> {
    return request("/design/what-if/remove", {
      method: "POST",
      body: payload,
      timeoutMs: 15_000,
    });
  },

  /**
   * What-if analysis: replace a piece.
   */
  whatIfReplace(payload: {
    scene: unknown;
    piece_id: string;
    new_piece: unknown;
  }): Promise<{ analysis: Record<string, unknown> }> {
    return request("/design/what-if/replace", {
      method: "POST",
      body: payload,
      timeoutMs: 15_000,
    });
  },

  /**
   * Detect issues in the current layout and suggest improvements.
   */
  improve(payload: { scene: unknown }): Promise<{
    issues: { severity: string; description: string; piece_id?: string }[];
    suggestions: {
      description: string;
      effort: string;
      est_improvement: number;
    }[];
  }> {
    return request("/design/improve", {
      method: "POST",
      body: payload,
      timeoutMs: 15_000,
    });
  },

  /**
   * Apply a natural-language refinement with session-aware context.
   * Unlike refine(), this uses v2's full RefinementHandler.
   */
  refineV2(payload: {
    session_id: string;
    current_scene: unknown;
    instruction: string;
  }): Promise<RefineResponse> {
    return request("/design/refine/v2", {
      method: "POST",
      body: payload,
      timeoutMs: 30_000,
    });
  },

  /**
   * Run color harmony analysis using CIEDE2000 ΔE.
   * Powered by your Interior-Design-Generator repo.
   */
  colorHarmonize(payload: {
    pieces: unknown[];
    target_palette: string[];
  }): Promise<{
    corrections: {
      piece_id: string;
      current_lab: number[];
      target_lab: number[];
      delta_e_2000: number;
      suggested_tint_hex: string;
      tint_strength: number;
    }[];
    overall_harmony_score: number;
  }> {
    return request("/design/color-harmonize", {
      method: "POST",
      body: payload,
      timeoutMs: 15_000,
    });
  },

  /**
   * Match generated pieces to catalog items under budget.
   * Powered by your Interior-Design-Generator's knapsack/GA/SA.
   */
  budgetOptimize(payload: {
    pieces: unknown[];
    catalog: unknown[];
    palette: { walls: string; accent: string; floor_tint?: string | null };
    budget_usd: number;
    weights?: Record<string, number>;
    solver?: "knapsack" | "ga" | "sa";
  }): Promise<{
    swaps: unknown[];
    unmatched: string[];
    total_cost_usd: number;
    budget_remaining_usd: number;
    overall_score: number;
    solver_used: string;
  }> {
    return request("/design/budget-optimize", {
      method: "POST",
      body: payload,
      timeoutMs: 60_000,
    });
  },
};
