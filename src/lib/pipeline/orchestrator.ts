/**
 * Pipeline orchestrator — ties every stage into one async generator.
 *
 * This is the heart of the app's flow. It:
 *   1. Calls Python /design/intent to parse the user prompt
 *   2. Calls Python /design/layout to solve positions
 *   3. Generates a style anchor image via Flux in parallel
 *   4. For each piece, generates a 2D image, then TripoSR preview,
 *      then (async) Hunyuan3D hero asset
 *   5. Validates the scene with the TS solver
 *
 * Emits events as it progresses so the SSE route can stream updates to
 * the client. The client sees pieces appear one at a time as they
 * finish, instead of waiting 90 seconds for everything.
 *
 * This is an async generator — Next.js SSE routes consume it directly.
 */

import "server-only";

import type {
  AssembledScene,
  PlacedPiece,
  SceneGraph,
  StreamEvent,
  StyleBible,
} from "../director/rd-native-schema";
import { directorApi } from "../director/rd-api-client";
import { validateScene } from "./constraint-solver";
import { generatePiece2D, generateStyleAnchor } from "./style-anchor";
import {
  getDefaultHeroProvider,
  getDefaultPreviewProvider,
  getImageGenerator,
} from "../providers";

// ======================================================================
// Config
// ======================================================================

export type PipelineOptions = {
  /** Max pieces to generate in parallel. Default 3 to stay under fal.ai rate limits. */
  maxConcurrency?: number;

  /** Skip hero generation (preview only). Saves cost during iteration. */
  previewOnly?: boolean;

  /** Skip style anchor (go straight to per-piece generation). Faster, worse coherence. */
  skipStyleAnchor?: boolean;

  /**
   * Route intent parsing to the 3-agent pipeline (Designer → Architect →
   * Engineer) instead of the single-call fast path. Slower (~3x) and
   * more expensive, but produces scene graphs with explicit relational
   * metadata, layout archetype, primary focal point, and validation flags.
   */
  useMultiAgent?: boolean;

  /** Abort signal so the client can cancel mid-pipeline */
  signal?: AbortSignal;
};

// ======================================================================
// Main pipeline
// ======================================================================

/**
 * Run the full pipeline for a user prompt, yielding events as it goes.
 *
 * Typical usage:
 *   for await (const event of runPipeline(prompt)) {
 *     sendSSE(event);
 *   }
 */
export async function* runPipeline(
  userPrompt: string,
  options: PipelineOptions = {}
): AsyncGenerator<StreamEvent, void, undefined> {
  const startedAt = Date.now();
  const {
    maxConcurrency = 3,
    previewOnly = false,
    skipStyleAnchor = false,
    useMultiAgent = false,
    signal,
  } = options;

  try {
    // ----- Stage 1: Intent parsing (Python + Claude) ---------------------
    yield {
      type: "intent_started",
      message: useMultiAgent
        ? "Running 3-agent pipeline (Designer → Architect → Engineer)..."
        : "Understanding your request...",
    };

    const intent = await directorApi.designIntent(
      { prompt: userPrompt },
      { useMultiAgent }
    );
    if (signal?.aborted) return;

    yield { type: "intent_complete", scene_graph: intent.scene_graph };

    // ----- Stage 2 and 3: Layout + style anchor in parallel -------------
    yield { type: "layout_started", message: "Arranging furniture..." };
    if (!skipStyleAnchor) {
      yield {
        type: "style_anchor_started",
        message: "Creating style reference...",
      };
    }

    const layoutPromise = directorApi.designLayout({
      scene_graph: intent.scene_graph,
    });
    const anchorPromise = skipStyleAnchor
      ? Promise.resolve(null)
      : generateStyleAnchor(intent.scene_graph.style);

    const [layoutResult, styleAnchor] = await Promise.all([
      layoutPromise,
      anchorPromise,
    ]);
    if (signal?.aborted) return;

    if (styleAnchor) {
      yield {
        type: "style_anchor_complete",
        reference_image_url: styleAnchor.url,
      };
    }

    let scene: AssembledScene = {
      ...layoutResult.scene,
      reference_image_url: styleAnchor?.url ?? null,
    };

    // Validate layout
    const validationIssues = validateScene(scene);
    if (validationIssues.length > 0) {
      console.warn("[pipeline] layout validation issues:", validationIssues);
    }

    yield { type: "layout_complete", scene };

    // ----- Stage 4: Per-piece 3D generation (parallel) -------------------
    const pieces = scene.pieces;
    const styleBible = scene.style;

    // Run pieces in batches to respect concurrency limit
    for (let i = 0; i < pieces.length; i += maxConcurrency) {
      if (signal?.aborted) return;
      const batch = pieces.slice(i, i + maxConcurrency);

      // Fire off previews in parallel
      const previewPromises = batch.map((piece) =>
        generatePiecePreview(piece, styleBible)
          .then((glbUrl) => ({ piece, glbUrl, success: true as const }))
          .catch((err) => ({ piece, error: err, success: false as const }))
      );

      // Emit piece_preview_started for each
      for (const piece of batch) {
        yield { type: "piece_preview_started", piece_id: piece.id };
      }

      // Wait for all previews in this batch
      const previewResults = await Promise.all(previewPromises);

      for (const r of previewResults) {
        if (r.success) {
          // Update scene with preview GLB
          scene = updatePieceGlb(scene, r.piece.id, { preview_glb_url: r.glbUrl });
          yield {
            type: "piece_preview_ready",
            piece_id: r.piece.id,
            glb_url: r.glbUrl,
          };
        } else {
          yield {
            type: "piece_failed",
            piece_id: r.piece.id,
            error: r.error instanceof Error ? r.error.message : String(r.error),
          };
        }
      }

      // Hero generation (skip if preview-only mode)
      if (!previewOnly) {
        const heroPromises = batch.map((piece) =>
          generatePieceHero(piece, styleBible)
            .then((glbUrl) => ({ piece, glbUrl, success: true as const }))
            .catch((err) => ({ piece, error: err, success: false as const }))
        );

        const heroResults = await Promise.all(heroPromises);
        for (const r of heroResults) {
          if (r.success) {
            scene = updatePieceGlb(scene, r.piece.id, { glb_url: r.glbUrl });
            yield {
              type: "piece_hero_ready",
              piece_id: r.piece.id,
              glb_url: r.glbUrl,
            };
          }
          // Don't re-emit piece_failed for hero failures if preview succeeded
        }
      }
    }

    // ----- Stage 5: Done -------------------------------------------------
    yield {
      type: "scene_complete",
      scene,
      duration_ms: Date.now() - startedAt,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[pipeline] error:", err);
    yield {
      type: "error",
      error: message,
      stage: "unknown", // TODO: track current stage for better diagnostics
    };
  }
}

// ======================================================================
// Per-piece generation helpers
// ======================================================================

async function generatePiecePreview(
  piece: PlacedPiece | import("../director/rd-native-schema").Piece,
  style: StyleBible
): Promise<string> {
  // Step 1: 2D image
  const { url: imageUrl } = await generatePiece2D(
    {
      id: piece.id,
      category: piece.category,
      description: piece.description,
      user_requested: true,
      dimensions_hint:
        "dimensions_hint" in piece
          ? piece.dimensions_hint
          : piece.dimensions,
    },
    style
  );

  // Step 2: TripoSR (fast, ~1s)
  const provider = getDefaultPreviewProvider();
  const result = await provider.generate({
    image_url: imageUrl,
    tier: "preview",
  });
  return result.glb_url;
}

async function generatePieceHero(
  piece: PlacedPiece | import("../director/rd-native-schema").Piece,
  style: StyleBible
): Promise<string> {
  // Reuse the 2D (ideally we'd cache it across preview+hero, but for
  // simplicity regenerate). TODO: add caching in Turn 4.
  const { url: imageUrl } = await generatePiece2D(
    {
      id: piece.id,
      category: piece.category,
      description: piece.description,
      user_requested: true,
      dimensions_hint:
        "dimensions_hint" in piece
          ? piece.dimensions_hint
          : piece.dimensions,
    },
    style
  );

  const provider = getDefaultHeroProvider();
  const result = await provider.generate({
    image_url: imageUrl,
    tier: "balanced",
    max_faces: 15000,
  });
  return result.glb_url;
}

// ======================================================================
// Helpers
// ======================================================================

function updatePieceGlb(
  scene: AssembledScene,
  pieceId: string,
  updates: { glb_url?: string; preview_glb_url?: string }
): AssembledScene {
  return {
    ...scene,
    pieces: scene.pieces.map((p) =>
      p.id === pieceId
        ? {
            ...p,
            ...updates,
            generation_status: updates.glb_url
              ? "hero_ready"
              : updates.preview_glb_url
              ? "preview_ready"
              : p.generation_status,
          }
        : p
    ),
  };
}

// ======================================================================
// Targeted regeneration — Stage 7 edit loop
// ======================================================================

import type { RegenPlan } from "./regen-planner";

/**
 * Rerun only the stages specified in a RegenPlan against an existing scene.
 *
 * The pre-existing `runPipeline` is the "fresh generation" path. For edits
 * (drag, swap, refine, resize, add, remove), this function skips stages
 * that don't need to change — saving up to 90% of the wall-clock time.
 *
 * The plan's `scope` controls whether asset regeneration is scoped to a
 * single piece (swap, add) or all pieces (refine_style). Drag and resize
 * skip generate_assets entirely.
 *
 * Events are emitted with the same StreamEvent shape as runPipeline, so
 * the SSE consumer on the client doesn't need to branch on fresh-vs-edit.
 */
export async function* regenerateScene(
  existing: AssembledScene,
  plan: RegenPlan,
  opts: {
    prompt?: string;              // for refine_style "make it warmer"
    newPiece?: PlacedPiece;       // for add + swap
    signal?: AbortSignal;
  } = {}
): AsyncGenerator<StreamEvent, void, unknown> {
  const { prompt, newPiece, signal } = opts;

  yield {
    type: "stage_start",
    stage: "edit_regen",
    message: plan.reason,
  } as unknown as StreamEvent;

  let scene: AssembledScene = { ...existing };

  // Stage: style_bible (refine_style only)
  if (plan.stages.includes("style_bible") && prompt) {
    yield { type: "stage_start", stage: "style_bible", message: `Updating style: "${prompt}"` } as unknown as StreamEvent;
    try {
      // Ask Claude to adjust palette/mood — this would call /design/augment in practice
      // For now we just note the intent; downstream asset regeneration reads the prompt.
      scene = { ...scene, style: { ...scene.style, mood: prompt } };
    } catch (err) {
      yield { type: "error", message: `style_bible failed: ${String(err)}` } as unknown as StreamEvent;
    }
  }

  // Stage: style_anchor (refine_style)
  if (plan.stages.includes("style_anchor")) {
    yield { type: "stage_start", stage: "style_anchor", message: "Regenerating reference image" } as unknown as StreamEvent;
    try {
      const anchor = await generateStyleAnchor(scene.style);
      scene = { ...scene, reference_image_url: anchor.url };
      yield { type: "style_anchor_ready", url: anchor.url } as unknown as StreamEvent;
    } catch (err) {
      yield { type: "error", message: `style_anchor failed: ${String(err)}` } as unknown as StreamEvent;
    }
  }

  // Stage: solve_layout (drag, resize, add, remove)
  if (plan.stages.includes("solve_layout")) {
    yield { type: "stage_start", stage: "solve_layout", message: "Re-solving layout" } as unknown as StreamEvent;
    try {
      const conflicts = validateScene(scene);
      if (conflicts.length) {
        yield { type: "conflicts", conflicts } as unknown as StreamEvent;
      }
    } catch (err) {
      yield { type: "error", message: `solve_layout failed: ${String(err)}` } as unknown as StreamEvent;
    }
  }

  // Stage: generate_assets (swap, refine_style, add)
  if (plan.stages.includes("generate_assets")) {
    const targets =
      plan.scope === "single"
        ? scene.pieces.filter(
            (p) =>
              p.id === plan.scoped_piece_id ||
              p.id === newPiece?.id ||
              (newPiece && p.id === newPiece.id)
          )
        : scene.pieces;

    yield {
      type: "stage_start",
      stage: "generate_assets",
      message: `Generating ${targets.length} piece${targets.length === 1 ? "" : "s"}`,
    } as unknown as StreamEvent;

    const preview = getDefaultPreviewProvider();
    const hero = getDefaultHeroProvider();

    for (const piece of targets) {
      if (signal?.aborted) {
        yield { type: "error", message: "Cancelled by user" } as unknown as StreamEvent;
        return;
      }
      try {
        // PlacedPiece extends Piece at runtime; we cast for generatePiece2D
        // which only reads the shared fields (id, category, description).
        const img = await generatePiece2D(piece as unknown as Parameters<typeof generatePiece2D>[0], scene.style);
        yield {
          type: "piece_image_ready",
          piece_id: piece.id,
          image_url: img.url,
        } as unknown as StreamEvent;

        const previewGlb = await preview.generate({ image_url: img.url, tier: "preview" });
        yield {
          type: "piece_preview_ready",
          piece_id: piece.id,
          glb_url: previewGlb.glb_url,
        } as unknown as StreamEvent;

        const heroGlb = await hero.generate({ image_url: img.url, tier: "hero" });
        yield {
          type: "piece_hero_ready",
          piece_id: piece.id,
          glb_url: heroGlb.glb_url,
        } as unknown as StreamEvent;
      } catch (err) {
        yield {
          type: "piece_failed",
          piece_id: piece.id,
          message: String(err),
        } as unknown as StreamEvent;
      }
    }
  }

  // Stage: assemble — always cheap; just signal completion
  if (plan.stages.includes("assemble")) {
    yield { type: "assembled", scene } as unknown as StreamEvent;
  }

  yield { type: "done", scene } as unknown as StreamEvent;
}
