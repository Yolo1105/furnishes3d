/**
 * fal.ai provider implementations.
 *
 * One file, all adapters. Each adapter wraps a specific fal.ai endpoint
 * and conforms to the ImageGenerator or MeshGenerator interface.
 *
 * Keep ALL fal.ai endpoint IDs, parameter shapes, and license metadata
 * here. If fal.ai changes an endpoint or we switch providers, this is
 * the only file that needs editing.
 *
 * License landscape (read the big comment below before changing providers):
 *   - Hunyuan3D 2.1: Tencent Community License. EXCLUDES EU/UK/SK.
 *     1M MAU requires separate license from Tencent.
 *   - TRELLIS: MIT (drop-in replacement for Hunyuan3D, no territory limits)
 *   - TripoSR: MIT (preview-tier, <1s, no PBR)
 *   - Step1X-3D: Apache-2.0 (specialty — stylized textures)
 *   - Flux Schnell: fal.ai's terms, standard commercial use
 */

import "server-only";

import type {
  ImageGenerationConfig,
  ImageGenerationResult,
  ImageGenerator,
  MeshGenerationConfig,
  MeshGenerationResult,
  MeshGenerator,
} from "./interface";

// ----------------------------------------------------------------------
// fal.ai client setup
// ----------------------------------------------------------------------

// Accept either FAL_API_KEY or FAL_KEY (fal.ai's docs use the short form).
// Without this alias, users following fal.ai's own setup docs would silently fail.
const FAL_API_KEY = process.env.FAL_API_KEY || process.env.FAL_KEY;
const FAL_BASE_URL = "https://fal.run";

if (!FAL_API_KEY && process.env.NODE_ENV !== "test") {
  console.warn(
    "[providers/fal] FAL_API_KEY not set — all generation calls will fail"
  );
}

type FalQueueResponse = {
  request_id: string;
  status: "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED";
  response_url?: string;
  status_url?: string;
};

type FalGenerationResponse = {
  images?: Array<{ url: string; width: number; height: number }>;
  model_mesh?: { url: string; file_size?: number };
  mesh?: { url: string };
  /** Meshy returns a separate pbr_model for the textured variant. */
  pbr_model?: { url: string };
  seed?: number;
};

/**
 * Call a fal.ai endpoint synchronously (blocks until result).
 * Good for Flux (fast). Use callFalAsync for long-running 3D generation.
 */
async function callFalSync<T = FalGenerationResponse>(
  endpoint: string,
  payload: unknown
): Promise<T> {
  if (!FAL_API_KEY) {
    throw new Error("FAL_API_KEY not configured");
  }

  const response = await fetch(`${FAL_BASE_URL}/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Key ${FAL_API_KEY}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(
      `fal.ai ${endpoint} returned ${response.status}: ${text.slice(0, 500)}`
    );
  }

  return response.json();
}

// ======================================================================
// Text-to-image: Flux Schnell (style anchor, per-piece 2D)
// ======================================================================

export class FluxSchnellGenerator implements ImageGenerator {
  readonly name = "fal-ai/flux/schnell";

  async generate(config: ImageGenerationConfig): Promise<ImageGenerationResult> {
    const payload = {
      prompt: config.prompt,
      image_size: imageSizeToFalFormat(
        config.image_size ?? 1024,
        config.aspect ?? "square"
      ),
      num_inference_steps: 4, // schnell — 4 steps is the default and best
      num_images: 1,
      seed: config.seed ?? Math.floor(Math.random() * 1_000_000),
      enable_safety_checker: true,
    };

    const start = Date.now();
    const response = await callFalSync("fal-ai/flux/schnell", payload);
    const duration = Date.now() - start;

    const img = response.images?.[0];
    if (!img) {
      throw new Error("Flux returned no images");
    }

    console.log(`[flux/schnell] generated in ${duration}ms`);
    return {
      url: img.url,
      width: img.width,
      height: img.height,
      seed: response.seed ?? 0,
    };
  }
}

function imageSizeToFalFormat(
  size: 512 | 1024 | 2048,
  aspect: ImageGenerationConfig["aspect"]
): string {
  // fal.ai expects named sizes or {width, height}. Named sizes work for
  // common aspects and let fal pick the right resolution.
  if (aspect === "landscape_4_3") return "landscape_4_3";
  if (aspect === "landscape_16_9") return "landscape_16_9";
  if (aspect === "portrait_4_3") return "portrait_4_3";
  return "square_hd"; // 1024x1024 default
}

// ======================================================================
// Image-to-3D: Hunyuan3D 2.1 (hero quality, Tencent license)
// ======================================================================

/**
 * Hunyuan3D 2.1 via fal.ai.
 *
 * License warning: Tencent Community License excludes EU/UK/South Korea.
 * Prefer TRELLIS if you serve those regions.
 *
 * Tuning parameters (from reading Hunyuan3D's api_models.py):
 *   - octree_resolution: 256 default, up to 512. Higher = slower/better.
 *   - num_inference_steps: 5 default (fast), up to 20 (quality).
 *   - face_count: 40000 default. Cap at 15000 for web performance.
 *   - texture: true for PBR (costs ~2x more).
 */
export class Hunyuan3DGenerator implements MeshGenerator {
  readonly name = "fal-ai/hunyuan3d/v2";
  readonly license = "tencent" as const;
  readonly supports_pbr = true;

  async generate(config: MeshGenerationConfig): Promise<MeshGenerationResult> {
    const tier = config.tier;
    const tuning = this.getTuningForTier(tier);

    const payload = {
      input_image_url: config.image_url,
      num_inference_steps: tuning.num_inference_steps,
      guidance_scale: 5.0,
      octree_resolution: tuning.octree_resolution,
      textured_mesh: true, // PBR
      seed: config.seed ?? Math.floor(Math.random() * 1_000_000),
    };

    const start = Date.now();
    const response = await callFalSync("fal-ai/hunyuan3d/v2", payload);
    const duration = Date.now() - start;

    const glbUrl =
      response.model_mesh?.url ?? response.mesh?.url ?? null;
    if (!glbUrl) {
      throw new Error("Hunyuan3D returned no mesh URL");
    }

    console.log(
      `[hunyuan3d/${tier}] generated in ${duration}ms (steps=${tuning.num_inference_steps}, res=${tuning.octree_resolution})`
    );
    return {
      glb_url: glbUrl,
      provider: this.name,
      duration_ms: duration,
      seed: response.seed,
    };
  }

  private getTuningForTier(
    tier: MeshGenerationConfig["tier"]
  ): { num_inference_steps: number; octree_resolution: number } {
    switch (tier) {
      case "preview":
        // TripoSR should be used for preview, not Hunyuan3D — but if this
        // generator is called with tier="preview", minimize cost.
        return { num_inference_steps: 5, octree_resolution: 256 };
      case "balanced":
        return { num_inference_steps: 10, octree_resolution: 384 };
      case "hero":
        return { num_inference_steps: 15, octree_resolution: 512 };
    }
  }
}

// ======================================================================
// Image-to-3D: TRELLIS (MIT license, drop-in for Hunyuan3D)
// ======================================================================

/**
 * TRELLIS via fal.ai.
 *
 * MIT licensed — your license-clean alternative to Hunyuan3D with no
 * territory restrictions. Switch via config flag when EU compliance
 * becomes a real issue.
 *
 * The TRELLIS README explicitly recommends the Flux → TRELLIS pipeline,
 * which is exactly what we do. Validation from the authors.
 */
export class TrellisGenerator implements MeshGenerator {
  readonly name = "fal-ai/trellis";
  readonly license = "mit" as const;
  readonly supports_pbr = true; // partial — meshes have textures, not full PBR

  async generate(config: MeshGenerationConfig): Promise<MeshGenerationResult> {
    const tier = config.tier;
    const tuning = this.getTuningForTier(tier, config.max_faces);

    const payload = {
      image_url: config.image_url,
      ss_guidance_strength: 7.5,
      ss_sampling_steps: tuning.sampling_steps,
      slat_guidance_strength: 3.0,
      slat_sampling_steps: tuning.sampling_steps,
      mesh_simplify: tuning.simplify,
      texture_size: tuning.texture_size,
      seed: config.seed ?? Math.floor(Math.random() * 1_000_000),
    };

    const start = Date.now();
    const response = await callFalSync("fal-ai/trellis", payload);
    const duration = Date.now() - start;

    const glbUrl =
      response.model_mesh?.url ?? response.mesh?.url ?? null;
    if (!glbUrl) {
      throw new Error("TRELLIS returned no mesh URL");
    }

    console.log(`[trellis/${tier}] generated in ${duration}ms`);
    return {
      glb_url: glbUrl,
      provider: this.name,
      duration_ms: duration,
      seed: response.seed,
    };
  }

  private getTuningForTier(
    tier: MeshGenerationConfig["tier"],
    maxFaces?: number
  ) {
    switch (tier) {
      case "preview":
        return { sampling_steps: 8, simplify: 0.97, texture_size: 512 };
      case "balanced":
        return { sampling_steps: 12, simplify: 0.95, texture_size: 1024 };
      case "hero":
        return { sampling_steps: 20, simplify: 0.9, texture_size: 1024 };
    }
  }
}

// ======================================================================
// Image-to-3D: TripoSR (MIT, <1s preview)
// ======================================================================

/**
 * TripoSR via fal.ai.
 *
 * Your instant-preview engine. <1s on fal.ai's A100s. MIT licensed.
 * Lower quality than Hunyuan3D/TRELLIS, no PBR, vertex colors only.
 *
 * Use case: during user iteration, show a rough piece instantly.
 * Swap in the hero asset silently when Hunyuan3D completes.
 */
export class TripoSRGenerator implements MeshGenerator {
  readonly name = "fal-ai/triposr";
  readonly license = "mit" as const;
  readonly supports_pbr = false;

  async generate(config: MeshGenerationConfig): Promise<MeshGenerationResult> {
    const payload = {
      image_url: config.image_url,
      output_format: "glb",
      do_remove_background: true,
      foreground_ratio: 0.85,
      mc_resolution: 256, // marching cubes resolution — quality/speed tradeoff
    };

    const start = Date.now();
    const response = await callFalSync("fal-ai/triposr", payload);
    const duration = Date.now() - start;

    const glbUrl =
      response.model_mesh?.url ?? response.mesh?.url ?? null;
    if (!glbUrl) {
      throw new Error("TripoSR returned no mesh URL");
    }

    console.log(`[triposr] generated in ${duration}ms`);
    return {
      glb_url: glbUrl,
      provider: this.name,
      duration_ms: duration,
    };
  }
}

// ======================================================================
// Image-to-3D: Meshy (proprietary, high-quality topology)
// ======================================================================

/**
 * Meshy via fal.ai's `fal-ai/meshy` family.
 *
 * Endpoint: fal-ai/meshy-v4/image-to-3d (textured mesh)
 *
 * Proprietary license — per fal.ai's terms, not a public OSS model.
 * Strengths: cleanest topology, good texture quality, handles organic
 * shapes (plants, upholstery folds) better than Hunyuan3D.
 * Trade-off: slowest of the four backends (~60s typical). Most expensive.
 *
 * When to prefer:
 *   - Hero pieces that need very clean topology (for retopology pipelines)
 *   - Organic soft-goods where Hunyuan sometimes produces stepped surfaces
 *
 * Parameters kept minimal — fal.ai's defaults are well-tuned for this model.
 */
export class MeshyGenerator implements MeshGenerator {
  readonly name = "fal-ai/meshy-v4";
  readonly license = "proprietary" as const;
  readonly supports_pbr = true;

  async generate(config: MeshGenerationConfig): Promise<MeshGenerationResult> {
    const payload: Record<string, unknown> = {
      image_url: config.image_url,
      ai_model: "meshy-4",
      // Meshy expects topology as "triangle" or "quad"; triangle is
      // faster and works best for PBR shaders used in R3F.
      topology: "triangle",
      // 3000–30000 poly cap — tune by tier later.
      target_polycount:
        config.max_faces && config.max_faces > 0 ? config.max_faces : 15000,
      should_texture: true,
      enable_pbr: true,
    };
    if (typeof config.seed === "number") payload.seed = config.seed;

    const start = Date.now();
    const response = await callFalSync("fal-ai/meshy/image-to-3d", payload);
    const duration = Date.now() - start;

    // Meshy's response shape: { model_mesh: { url }, pbr_model?: { url } }
    const glbUrl =
      response.pbr_model?.url ??
      response.model_mesh?.url ??
      response.mesh?.url ??
      null;
    if (!glbUrl) {
      throw new Error("Meshy returned no mesh URL");
    }

    console.log(`[meshy] generated in ${duration}ms`);
    return {
      glb_url: glbUrl,
      provider: this.name,
      duration_ms: duration,
    };
  }
}

// ======================================================================
// Image-to-3D: Step1X-3D (Apache-2.0, stylized)
// ======================================================================

/**
 * Step1X-3D via fal.ai.
 *
 * Apache-2.0 licensed. Specialty for stylized output (cartoon, sketch,
 * non-photorealistic). Use for themed rooms (kids, hospitality).
 *
 * For the main pipeline, prefer Hunyuan3D or TRELLIS — Step1X-3D is
 * the "style knob" for special cases.
 */
export class Step1X3DGenerator implements MeshGenerator {
  readonly name = "fal-ai/step1x-3d";
  readonly license = "apache" as const;
  readonly supports_pbr = false; // textures, not strict PBR

  async generate(config: MeshGenerationConfig): Promise<MeshGenerationResult> {
    const payload = {
      image_url: config.image_url,
      guidance_scale: 7.5,
      num_inference_steps: config.tier === "hero" ? 50 : 25,
      seed: config.seed ?? Math.floor(Math.random() * 1_000_000),
    };

    const start = Date.now();
    const response = await callFalSync("fal-ai/step1x-3d", payload);
    const duration = Date.now() - start;

    const glbUrl =
      response.model_mesh?.url ?? response.mesh?.url ?? null;
    if (!glbUrl) {
      throw new Error("Step1X-3D returned no mesh URL");
    }

    return {
      glb_url: glbUrl,
      provider: this.name,
      duration_ms: duration,
      seed: response.seed,
    };
  }
}

// ======================================================================
// Provider registry
// ======================================================================

/**
 * Resolve a provider name to a concrete instance.
 *
 * Picks the right class based on a config string. Use this instead of
 * instantiating generators directly — it makes swap via env var trivial.
 */
export function getMeshGenerator(
  name: "hunyuan3d" | "trellis" | "triposr" | "step1x3d" | "meshy"
): MeshGenerator {
  switch (name) {
    case "hunyuan3d":
      return new Hunyuan3DGenerator();
    case "trellis":
      return new TrellisGenerator();
    case "triposr":
      return new TripoSRGenerator();
    case "step1x3d":
      return new Step1X3DGenerator();
    case "meshy":
      return new MeshyGenerator();
  }
}

export function getImageGenerator(name: "flux-schnell"): ImageGenerator {
  switch (name) {
    case "flux-schnell":
      return new FluxSchnellGenerator();
  }
}

/**
 * Default provider selection based on environment config.
 *
 * MESH_PREVIEW_PROVIDER controls which engine powers live-preview 3D.
 * MESH_HERO_PROVIDER controls the final hero assets.
 *
 * Defaults:
 *   - Preview: TripoSR (fast, MIT, free of territory restrictions)
 *   - Hero:    Hunyuan3D (best quality, Tencent license)
 *
 * Switch MESH_HERO_PROVIDER=trellis for EU compliance.
 */
export function getDefaultPreviewProvider(): MeshGenerator {
  const name =
    (process.env.MESH_PREVIEW_PROVIDER as
      | "triposr"
      | "trellis"
      | "hunyuan3d") || "triposr";
  return getMeshGenerator(name);
}

export function getDefaultHeroProvider(): MeshGenerator {
  const name =
    (process.env.MESH_HERO_PROVIDER as
      | "hunyuan3d"
      | "trellis"
      | "step1x3d") || "hunyuan3d";
  return getMeshGenerator(name);
}
