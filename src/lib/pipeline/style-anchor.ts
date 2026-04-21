/**
 * Style anchor pipeline — the ArtiScene 2D-first pattern.
 *
 * The problem: Hunyuan3D generates each piece independently. Without
 * coordination, pieces end up visually inconsistent (mid-century sofa,
 * Victorian lamp, Japanese table).
 *
 * The solution (ported from ArtiScene, CVPR 2025):
 *   1. Generate ONE reference image of an empty or minimally-furnished
 *      room in the target style using Flux.
 *   2. For each piece, build a prompt that references the style bible
 *      AND cites the reference image's material/color language.
 *   3. Downstream Hunyuan3D calls condition on prompts that share
 *      language, so the assets inherit style coherence naturally.
 *
 * ArtiScene goes further (detects objects in the reference image,
 * extracts 2D bboxes, derives 3D bboxes from monocular depth). We
 * simplify: use the reference image as SHARED CONTEXT for prompts,
 * skip the detection pipeline. 80% of the benefit, 10% of the work.
 *
 * ArtiScene reported: 74.89% user preference, 95.07% GPT-4o preference
 * vs retrieval baselines. 6-10x fewer object collisions.
 */

import "server-only";

import type { Piece, StyleBible } from "../director/rd-native-schema";
import type { MeshGenerationConfig } from "../providers/interface";
import { getImageGenerator } from "../providers";

// ======================================================================
// Reference image generation
// ======================================================================

/**
 * Build a Flux prompt for the room-level reference image.
 *
 * Style tips baked in:
 *   - "top-down orthographic view" + wide angle gives a stable
 *     reference that shows materials and lighting clearly.
 *   - Prompting for an empty or minimally furnished room avoids
 *     Flux hallucinating furniture we don't want.
 *   - "studio photography" + "high detail" bias toward clean textures.
 */
export function buildReferenceImagePrompt(style: StyleBible): string {
  const { name, palette, materials, lighting, mood } = style;

  const materialParts: string[] = [];
  if (materials.dominant_wood)
    materialParts.push(`${materials.dominant_wood} wood`);
  if (materials.primary_textile)
    materialParts.push(`${materials.primary_textile} textiles`);
  if (materials.metal) materialParts.push(`${materials.metal} accents`);

  const lightingDesc = lightingToPromptPhrase(lighting);

  return [
    // What kind of scene
    `Wide-angle interior view of an empty ${name} style room`,
    // Materials palette
    materialParts.length
      ? `featuring ${materialParts.join(", ")}`
      : "with natural materials",
    // Color palette
    `walls in ${palette.walls}, floor with ${palette.floor_tint ?? "neutral"} tones, ${palette.accent} accent color`,
    // Lighting
    lightingDesc,
    // Mood
    mood,
    // Forbidden items (negative prompt baked positively)
    style.forbidden.length > 0
      ? `avoid ${style.forbidden.slice(0, 3).join(", ")}`
      : "",
    // Quality hints
    "studio photography, architectural magazine quality, high detail, realistic",
  ]
    .filter(Boolean)
    .join(", ");
}

function lightingToPromptPhrase(
  lighting: StyleBible["lighting"]
): string {
  switch (lighting) {
    case "warm-soft":
      return "warm soft lighting, golden hour feel, 3200K tungsten";
    case "cool-bright":
      return "bright cool daylight, even 5600K illumination";
    case "dramatic":
      return "dramatic directional lighting, strong shadows, cinematic";
    case "neutral":
      return "balanced natural lighting, even exposure";
  }
}

export async function generateStyleAnchor(
  style: StyleBible
): Promise<{ url: string; prompt: string }> {
  const prompt = buildReferenceImagePrompt(style);

  // Cache-first: same style bible should reuse the same anchor
  const { getCache, CacheKeys, CacheTTLs } = await import("../cache/cache");
  const cache = getCache();
  const cacheKey = CacheKeys.styleAnchor(JSON.stringify(style));
  const cached = await cache.get<{ url: string; prompt: string }>(cacheKey);
  if (cached) {
    console.log(`[style-anchor] cache hit for ${cacheKey}`);
    return cached;
  }

  const flux = getImageGenerator("flux-schnell");
  const result = await flux.generate({
    prompt,
    image_size: 1024,
    aspect: "landscape_4_3",
  });

  const out = { url: result.url, prompt };
  await cache.set(cacheKey, out, CacheTTLs.styleAnchor);

  console.log(`[style-anchor] generated ${result.url}`);
  return out;
}

// ======================================================================
// Per-piece prompt construction (2D generation)
// ======================================================================

/**
 * Build a Flux prompt for a single furniture piece.
 *
 * Pattern:
 *   - Piece description first (what it is)
 *   - Style bible context (palette, materials)
 *   - Studio shot conventions (neutral background, centered, no shadows)
 *     These conventions are copied from ORLA's production prompt template,
 *     which specifically designed them to make downstream Hunyuan3D work
 *     well (neutral bg = better background removal, centered = correct
 *     scale inference, minimal shadow = easier to relight in Three.js).
 */
export function buildPiecePrompt(
  piece: Piece,
  style: StyleBible
): string {
  const materialParts: string[] = [];
  if (style.materials.dominant_wood)
    materialParts.push(style.materials.dominant_wood);
  if (style.materials.primary_textile)
    materialParts.push(style.materials.primary_textile);

  return [
    // Core description
    piece.description,
    // Style conditioning
    `in ${style.name} style`,
    materialParts.length
      ? `using ${materialParts.join(" and ")}`
      : "",
    // Palette conditioning
    `color palette: ${style.palette.walls} background, ${style.palette.accent} accents`,
    // Studio shot conventions — CRITICAL for Hunyuan3D downstream
    "studio product photography",
    "centered composition",
    "neutral white background",
    "soft even lighting",
    "no shadows",
    "sharp focus",
    "3/4 view angle",
    "isolated object",
    // Forbidden
    style.forbidden.length > 0
      ? `avoid: ${style.forbidden.join(", ")}`
      : "",
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Generate a 2D product image for a single piece.
 * This is the input to the image-to-3D providers.
 */
export async function generatePiece2D(
  piece: Piece,
  style: StyleBible
): Promise<{ url: string; prompt: string }> {
  const prompt = buildPiecePrompt(piece, style);

  const { getCache, CacheKeys, CacheTTLs } = await import("../cache/cache");
  const cache = getCache();
  const cacheKey = CacheKeys.piece2d(piece.description, JSON.stringify(style));
  const cached = await cache.get<{ url: string; prompt: string }>(cacheKey);
  if (cached) {
    console.log(`[piece-2d] cache hit for ${piece.id}`);
    return cached;
  }

  const flux = getImageGenerator("flux-schnell");
  const result = await flux.generate({
    prompt,
    image_size: 1024,
    aspect: "square",
  });

  const out = { url: result.url, prompt };
  await cache.set(cacheKey, out, CacheTTLs.piece2d);
  return out;
}
