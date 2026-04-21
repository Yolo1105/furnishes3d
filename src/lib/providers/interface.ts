/**
 * Provider interface — common shape for all fal.ai generation endpoints.
 *
 * Four categories of providers:
 *   1. Text-to-image (Flux variants)       — style anchor + per-piece 2D
 *   2. Image-to-3D, fast preview (TripoSR) — <1s rough GLBs for iteration
 *   3. Image-to-3D, hero quality (Hunyuan3D, TRELLIS, Step1X-3D) — final assets
 *
 * Each provider implements the Generator interface. The pipeline picks
 * providers via a config flag, not by hardcoding, so switching is a
 * one-line change (critical for license-hedging Hunyuan3D → TRELLIS).
 */

import "server-only";

/**
 * Result of a text-to-image generation.
 */
export type ImageGenerationResult = {
  url: string;
  width: number;
  height: number;
  seed: number;
};

/**
 * Result of an image-to-3D generation.
 */
export type MeshGenerationResult = {
  /** GLB URL (usually expires — cache it if you need persistence) */
  glb_url: string;
  /** Provider that generated this, for attribution / debugging */
  provider: string;
  /** Generation duration in ms, for perf tuning */
  duration_ms: number;
  /** Approximate face count, for R3F performance budgeting */
  face_count?: number;
  /** Seed used (for reproducibility / retry with different seed) */
  seed?: number;
};

/**
 * Common config for all image-to-3D providers.
 */
export type MeshGenerationConfig = {
  /** Input image URL (from Flux or user upload) */
  image_url: string;
  /** Random seed, 0 = random */
  seed?: number;
  /** Quality tier — providers interpret differently */
  tier: "preview" | "balanced" | "hero";
  /** Optional: max faces budget for web performance */
  max_faces?: number;
};

/**
 * Common config for text-to-image (style anchor generation).
 */
export type ImageGenerationConfig = {
  prompt: string;
  negative_prompt?: string;
  seed?: number;
  /** 1024 is Flux default; 2048 for hero; 512 for drafts */
  image_size?: 512 | 1024 | 2048;
  /** Aspect: "square" | "landscape_4_3" | "portrait_4_3" */
  aspect?: "square" | "landscape_4_3" | "portrait_4_3" | "landscape_16_9";
};

/**
 * Every image-to-3D provider implements this interface.
 */
export interface MeshGenerator {
  readonly name: string;
  readonly license: "mit" | "apache" | "tencent" | "proprietary" | "other";
  readonly supports_pbr: boolean;

  generate(config: MeshGenerationConfig): Promise<MeshGenerationResult>;
}

/**
 * Every text-to-image provider implements this interface.
 */
export interface ImageGenerator {
  readonly name: string;
  generate(config: ImageGenerationConfig): Promise<ImageGenerationResult>;
}
