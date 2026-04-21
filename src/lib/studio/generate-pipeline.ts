/**
 * Single-piece generate pipeline.
 *
 * Mirrors furnishes_prod/lib/furniture-gen/pipeline.ts so the UI event
 * handlers are portable. Stages emit in order:
 *
 *   expanding → image_ready → meshing → done → artifact_ready
 *
 * At integration time, this file is deleted — your pipeline.ts covers
 * the same behavior using your providers, your R2 bucket, and your
 * Prisma layer for `artifact_ready`.
 */

import "server-only";

import {
  FluxSchnellGenerator,
  getMeshGenerator,
} from "@/lib/providers/fal";
import {
  type GenerateOptions,
  type GenerateProgress,
  meshModelToProviderName,
  MESH_MODEL_META,
} from "@/lib/studio/studio-types";
import { createPiece } from "@/lib/studio/pieces-catalog";

const EXPANSION_SYSTEM = `Rewrite the user's furniture description into a precise, compact studio-photo prompt for an image generator.

CRITICAL rules (every output MUST satisfy all of these, appended at the end):
- full object clearly visible, entire piece centered in frame
- isolated on a solid pure white background
- three-quarter view showing front, one side, and part of the top
- uniform soft even lighting with minimal shadows, no cast shadows
- flat simple textures with no gradients, no intricate patterns
- all parts distinct and non-overlapping
- no transparency, no reflections, no glass
- high contrast between object and background
- no text, no watermark, no people, no logo

Output ONLY the final prompt — no preamble, no quotes, no explanations.`;

/**
 * Generate one furniture piece. Yields Progress events.
 *
 * Consumer (API route) writes each yielded event as `data: <json>\n\n`.
 */
export async function* generatePiece(
  userInput: string,
  opts: GenerateOptions & { sourcePieceId?: string | null } = {}
): AsyncGenerator<GenerateProgress> {
  try {
    yield { stage: "expanding", message: "Understanding your description…" };

    const expanded = await expandPrompt(userInput);

    yield { stage: "expanding", message: "Generating 2D image…" };

    const imageGen = new FluxSchnellGenerator();
    const imageResult = await imageGen.generate({
      prompt: expanded,
      image_size: 1024,
      aspect: "square",
    });
    const imageUrl = imageResult.url;

    yield { stage: "image_ready", imageUrl };

    const meshModel = opts.meshModel ?? "hunyuan3d";
    const meshMeta = MESH_MODEL_META[meshModel];
    yield {
      stage: "meshing",
      message: `Building 3D with ${meshMeta.name} (~${meshMeta.approxSeconds}s)…`,
    };

    const providerName = meshModelToProviderName(meshModel);
    const meshGen = getMeshGenerator(providerName);
    const meshTier: "preview" | "balanced" | "hero" =
      (opts.meshQuality ?? "balanced") === "fast"
        ? "preview"
        : (opts.meshQuality ?? "balanced") === "high"
          ? "hero"
          : "balanced";
    const meshResult = await meshGen.generate({
      image_url: imageUrl,
      tier: meshTier,
    });
    const glbUrl = meshResult.glb_url;

    yield { stage: "done", imageUrl, glbUrl };

    // Persist to catalog and emit artifact_ready so the UI can pin the
    // durable piece id (source of truth) rather than the transient URLs.
    const title = deriveTitle(userInput);
    const piece = await createPiece({
      title,
      prompt: userInput,
      quality: {
        tier: opts.meshQuality ?? "balanced",
        imageQuality: opts.imageQuality ?? "balanced",
        meshQuality: opts.meshQuality ?? "balanced",
        meshModel,
      },
      providerImageUrl: imageUrl,
      providerGlbUrl: glbUrl,
      sourcePieceId: opts.sourcePieceId ?? null,
      source: "generate",
    });

    yield {
      stage: "artifact_ready",
      pieceId: piece.id,
      title: piece.title,
      imageUrl,
      glbUrl,
      providerImageUrl: imageUrl,
      providerGlbUrl: glbUrl,
      sourcePieceId: piece.sourcePieceId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    yield { stage: "error", message };
  }
}

// ======================================================================
// Helpers
// ======================================================================

/**
 * Use Claude to rewrite free-form description into a studio-photo prompt.
 * Calls the Anthropic API directly via fetch so we don't need the SDK
 * as a dependency. Falls back to a template if Claude is unavailable.
 */
async function expandPrompt(userInput: string): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fallbackTemplate(userInput);

  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: process.env.CLAUDE_MODEL ?? "claude-opus-4-7",
        max_tokens: 400,
        system: EXPANSION_SYSTEM,
        messages: [{ role: "user", content: userInput }],
      }),
      // Don't hang forever if Claude is slow — caller expects <10s to first image.
      signal: AbortSignal.timeout(15_000),
    });

    if (!resp.ok) return fallbackTemplate(userInput);

    const data = (await resp.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const textBlock = data.content?.find(
      (b) => b.type === "text" && typeof b.text === "string"
    );
    return textBlock?.text?.trim() ?? fallbackTemplate(userInput);
  } catch {
    return fallbackTemplate(userInput);
  }
}

function fallbackTemplate(userInput: string): string {
  return `${userInput.trim()}, isolated on a solid pure white background, three-quarter view showing front and side, uniform soft even lighting with no shadows, centered in frame, full object visible, no text or watermark, studio product photography`;
}

function deriveTitle(userInput: string): string {
  // Take first 60 chars, trim to word boundary, capitalize first letter.
  const trimmed = userInput.trim().slice(0, 60);
  const atBoundary = trimmed.replace(/\s+\S*$/, "");
  const base = atBoundary.length > 8 ? atBoundary : trimmed;
  return base.charAt(0).toUpperCase() + base.slice(1);
}
