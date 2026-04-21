/**
 * Targeted regeneration matrix.
 *
 * From the original 7-stage plan's Stage 7 (Edit Loop):
 *
 *   | User action           | What regenerates              | Budget  |
 *   |-----------------------|-------------------------------|---------|
 *   | drag piece            | solver only                   | ~50ms   |
 *   | swap piece            | stages 5-6 for one piece      | ~45s    |
 *   | refine style ("warmer") | stages 2, 3, 5 for all       | ~60s    |
 *   | change room size      | stage 4 only                  | ~200ms  |
 *   | add piece             | stages 4-5 for new piece      | ~45s    |
 *   | "different take"      | full pipeline                 | ~90s    |
 *
 * Before this module, every edit triggered the full pipeline — wasting
 * tokens, time, and creating an inconsistent UX ("I nudged one thing,
 * why did everything else change?").
 *
 * Each edit type maps to a `RegenPlan` enumerating the exact stages to
 * rerun. The orchestrator consumes the plan and skips any stage not
 * included. Stages are:
 *
 *   1. INTENT          — parse prompt → structured intent
 *   2. STYLE_BIBLE     — Claude generates palette + materials + mood
 *   3. STYLE_ANCHOR    — Flux generates top-down reference image
 *   4. SOLVE_LAYOUT    — constraint solver positions all pieces
 *   5. GENERATE_ASSETS — per-piece Flux → Hunyuan3D GLB
 *   6. ASSEMBLE        — R3F scene composition (always runs; cheap)
 *   7. CRITIQUE        — (optional) GPT-4V review, off by default
 */

export type Stage =
  | "intent"
  | "style_bible"
  | "style_anchor"
  | "solve_layout"
  | "generate_assets"
  | "assemble"
  | "critique";

export type EditType =
  | "drag"
  | "swap"
  | "refine_style"
  | "resize_room"
  | "add"
  | "remove"
  | "fresh";

export type RegenPlan = {
  stages: Stage[];
  scope: "all" | "single" | "none";
  scoped_piece_id?: string;
  reason: string;
  estimated_budget_ms: number;
};

/**
 * Decide which stages to rerun for a given edit.
 *
 * @param edit      the kind of edit the user performed
 * @param pieceId   optional piece id, required for `swap`, `remove`, drag, add
 */
export function planRegeneration(
  edit: EditType,
  pieceId?: string
): RegenPlan {
  switch (edit) {
    case "drag":
      return {
        stages: ["solve_layout", "assemble"],
        scope: "single",
        scoped_piece_id: pieceId,
        reason: "Dragging updates position — collision check + assemble only",
        estimated_budget_ms: 80,
      };

    case "swap":
      if (!pieceId) {
        throw new Error("swap requires a pieceId");
      }
      return {
        // Swap generates a new 3D asset for one slot. No need to rerun
        // intent parsing or re-solve layout — the solver's output still
        // holds for all other pieces, and the swapped piece inherits
        // the old piece's slot and rotation.
        stages: ["generate_assets", "assemble"],
        scope: "single",
        scoped_piece_id: pieceId,
        reason: "Swapping replaces one GLB; position + solver output unchanged",
        estimated_budget_ms: 45_000,
      };

    case "refine_style":
      return {
        // "Make it warmer" is a palette-shift. We regenerate the style
        // bible (new palette + materials), the anchor image (new room-
        // level reference), and all asset GLBs (new per-piece prompts).
        // Layout positions are preserved — the solver's output doesn't
        // depend on style.
        stages: ["style_bible", "style_anchor", "generate_assets", "assemble"],
        scope: "all",
        reason:
          "Style refinement: new palette + anchor + per-piece regen, but layout is retained",
        estimated_budget_ms: 60_000,
      };

    case "resize_room":
      return {
        // New room dimensions invalidate layout. Every piece might need
        // to move — but no new assets; GLBs are independent of room.
        stages: ["solve_layout", "assemble"],
        scope: "all",
        reason: "Room resize: re-solve positions; GLBs and style untouched",
        estimated_budget_ms: 300,
      };

    case "add":
      return {
        // A new piece needs: solver re-run to find a spot for it, then
        // assets for just the new slot. Existing pieces keep their
        // positions and assets.
        stages: ["solve_layout", "generate_assets", "assemble"],
        scope: "single",
        scoped_piece_id: pieceId,
        reason: "Add: new slot + new GLB; existing pieces unchanged",
        estimated_budget_ms: 46_000,
      };

    case "remove":
      return {
        // Remove is cheaper than add: the solver might rebalance nearby
        // pieces (empty space changes), but there's no new asset.
        stages: ["solve_layout", "assemble"],
        scope: "all",
        reason: "Remove: re-solve with one less piece, no new assets",
        estimated_budget_ms: 250,
      };

    case "fresh":
      return {
        // "Show me a completely different take" — full pipeline.
        stages: [
          "intent",
          "style_bible",
          "style_anchor",
          "solve_layout",
          "generate_assets",
          "assemble",
        ],
        scope: "all",
        reason: "Full regeneration from the original prompt",
        estimated_budget_ms: 90_000,
      };
  }
}

/**
 * Describe a plan in human-readable terms for the UX — used in the
 * "Refine" confirmation toast so users know how long it'll take.
 */
export function describePlan(plan: RegenPlan): string {
  const seconds = plan.estimated_budget_ms / 1000;
  const pretty =
    seconds < 1
      ? `${plan.estimated_budget_ms}ms`
      : seconds < 60
        ? `~${Math.round(seconds)}s`
        : `~${Math.round(seconds / 60)}min`;
  const n = plan.stages.length;
  const scope =
    plan.scope === "single"
      ? "just one piece"
      : plan.scope === "all"
        ? "the whole scene"
        : "nothing";
  return `${n} stage${n === 1 ? "" : "s"} for ${scope}, ${pretty}`;
}

/**
 * Test if a stage is part of a plan. Used by the orchestrator to
 * short-circuit.
 */
export function shouldRun(plan: RegenPlan, stage: Stage): boolean {
  return plan.stages.includes(stage);
}

/**
 * Stage-level cost estimates for budgeting. Used by the UI to show
 * progress bars with realistic durations.
 */
export const STAGE_COST_MS: Record<Stage, number> = {
  intent: 1_500,
  style_bible: 3_000,
  style_anchor: 4_000,
  solve_layout: 200,
  generate_assets: 45_000, // per piece; multiply by scope count
  assemble: 50,
  critique: 8_000,
};

/**
 * Compute a realistic total budget for a plan given a scope size.
 * Example: plan.scope === "all" + 5 pieces → 5 × generate_assets.
 */
export function budgetForPlan(plan: RegenPlan, pieceCount = 1): number {
  let total = 0;
  for (const stage of plan.stages) {
    const base = STAGE_COST_MS[stage];
    if (stage === "generate_assets") {
      const n = plan.scope === "single" ? 1 : pieceCount;
      total += base * n;
    } else {
      total += base;
    }
  }
  return total;
}
