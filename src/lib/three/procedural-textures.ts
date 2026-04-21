/**
 * Procedural PBR textures.
 *
 * The original build plan called for bundling 5-8 PBR textures (oak,
 * walnut, pine, concrete, stone). Real PBR texture sets are 2-4MB each,
 * which would bloat the app bundle.
 *
 * Instead, we generate textures procedurally in a <canvas>, then wrap
 * them in a Three.js CanvasTexture. Results are lower-fidelity than real
 * PBR maps but dramatically better than flat colors — and they adapt
 * their tint to the style bible's palette.
 *
 * Textures are memoized in a module-level Map so the same seed + tint
 * combo reuses the same texture across frames.
 */

import * as THREE from "three";

const TEXTURE_CACHE = new Map<string, THREE.CanvasTexture>();

type TextureKind =
  | "oak"
  | "walnut"
  | "pine"
  | "concrete"
  | "stone"
  | "fabric"
  | "plaster";

type Opts = {
  /** Base tint hex, e.g. "#a08060". Multiplied with the pattern. */
  tintHex: string;
  /** Texture resolution (square). 256-512 is plenty for interiors. */
  size?: number;
  /** How much texture repeats across the surface. Higher = smaller pattern. */
  repeat?: number;
};

export function getProceduralTexture(
  kind: TextureKind,
  opts: Opts
): THREE.CanvasTexture {
  const size = opts.size ?? 256;
  const repeat = opts.repeat ?? 4;
  const key = `${kind}:${opts.tintHex}:${size}:${repeat}`;
  const cached = TEXTURE_CACHE.get(key);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not get 2D canvas context for procedural texture");
  }

  const [r, g, b] = hexToRgb(opts.tintHex);

  switch (kind) {
    case "oak":
      drawWood(ctx, size, r, g, b, { grainFreq: 0.018, veinWidth: 2, brightness: 1.0 });
      break;
    case "walnut":
      drawWood(ctx, size, r, g, b, { grainFreq: 0.022, veinWidth: 3, brightness: 0.85 });
      break;
    case "pine":
      drawWood(ctx, size, r, g, b, { grainFreq: 0.014, veinWidth: 1, brightness: 1.1 });
      break;
    case "concrete":
      drawConcrete(ctx, size, r, g, b);
      break;
    case "stone":
      drawStone(ctx, size, r, g, b);
      break;
    case "fabric":
      drawFabric(ctx, size, r, g, b);
      break;
    case "plaster":
      drawPlaster(ctx, size, r, g, b);
      break;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  TEXTURE_CACHE.set(key, tex);
  return tex;
}

// =====================================================================
// Pattern generators
// =====================================================================

function drawWood(
  ctx: CanvasRenderingContext2D,
  size: number,
  r: number,
  g: number,
  b: number,
  opts: { grainFreq: number; veinWidth: number; brightness: number }
) {
  // Base tint
  ctx.fillStyle = `rgb(${Math.round(r * opts.brightness)},${Math.round(g * opts.brightness)},${Math.round(b * opts.brightness)})`;
  ctx.fillRect(0, 0, size, size);

  // Horizontal wood grain lines with sinusoidal warp
  const img = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Simulate wood grain via sine + value noise
      const warp = Math.sin(y * opts.grainFreq + x * 0.008) * 6;
      const grain = Math.sin((x + warp) * 0.18) * 0.5 + 0.5;
      const noise = valueNoise(x, y) * 0.4;
      const veinFactor = Math.max(0, grain - noise) * 0.35;
      img.data[idx] = Math.max(0, Math.min(255, img.data[idx] - veinFactor * 70));
      img.data[idx + 1] = Math.max(0, Math.min(255, img.data[idx + 1] - veinFactor * 55));
      img.data[idx + 2] = Math.max(0, Math.min(255, img.data[idx + 2] - veinFactor * 40));
    }
  }
  ctx.putImageData(img, 0, 0);
}

function drawConcrete(
  ctx: CanvasRenderingContext2D,
  size: number,
  r: number,
  g: number,
  b: number
) {
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Fine speckle + broad mottling
      const speckle = (Math.random() - 0.5) * 18;
      const mottle = (valueNoise(x * 0.5, y * 0.5) - 0.5) * 25;
      const d = speckle + mottle;
      img.data[idx] = Math.max(0, Math.min(255, img.data[idx] + d));
      img.data[idx + 1] = Math.max(0, Math.min(255, img.data[idx + 1] + d));
      img.data[idx + 2] = Math.max(0, Math.min(255, img.data[idx + 2] + d));
    }
  }
  ctx.putImageData(img, 0, 0);
}

function drawStone(
  ctx: CanvasRenderingContext2D,
  size: number,
  r: number,
  g: number,
  b: number
) {
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, size, size);
  // Veining
  const img = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const v = valueNoise(x * 0.04, y * 0.04);
      const vein = Math.pow(v, 4) * 0.6;
      img.data[idx] = Math.max(0, Math.min(255, img.data[idx] - vein * 40));
      img.data[idx + 1] = Math.max(0, Math.min(255, img.data[idx + 1] - vein * 40));
      img.data[idx + 2] = Math.max(0, Math.min(255, img.data[idx + 2] - vein * 30));
    }
  }
  ctx.putImageData(img, 0, 0);
}

function drawFabric(
  ctx: CanvasRenderingContext2D,
  size: number,
  r: number,
  g: number,
  b: number
) {
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      // Cross-weave
      const w = Math.sin(x * 0.7) * Math.cos(y * 0.7) * 10;
      img.data[idx] = Math.max(0, Math.min(255, img.data[idx] + w));
      img.data[idx + 1] = Math.max(0, Math.min(255, img.data[idx + 1] + w));
      img.data[idx + 2] = Math.max(0, Math.min(255, img.data[idx + 2] + w));
    }
  }
  ctx.putImageData(img, 0, 0);
}

function drawPlaster(
  ctx: CanvasRenderingContext2D,
  size: number,
  r: number,
  g: number,
  b: number
) {
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const s = (Math.random() - 0.5) * 6;
      img.data[idx] = Math.max(0, Math.min(255, img.data[idx] + s));
      img.data[idx + 1] = Math.max(0, Math.min(255, img.data[idx + 1] + s));
      img.data[idx + 2] = Math.max(0, Math.min(255, img.data[idx + 2] + s));
    }
  }
  ctx.putImageData(img, 0, 0);
}

// =====================================================================
// Helpers
// =====================================================================

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

// Cheap 2D value noise with integer coordinate hashing
function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const a = hash2d(ix, iy);
  const b = hash2d(ix + 1, iy);
  const c = hash2d(ix, iy + 1);
  const d = hash2d(ix + 1, iy + 1);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  return (
    a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy
  );
}

function hash2d(x: number, y: number): number {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  h = h ^ (h >> 16);
  return ((h & 0xffffff) / 0xffffff + 1) / 2; // 0-1
}

/**
 * Choose a sensible texture kind from a style bible hint.
 * Different styles prefer different floor + wall materials.
 */
export function pickFloorTexture(styleName: string | undefined): TextureKind {
  const s = (styleName ?? "").toLowerCase();
  if (s.includes("scandinavian") || s.includes("japanese") || s.includes("mid-century")) {
    return "oak";
  }
  if (s.includes("industrial") || s.includes("loft") || s.includes("brutalist")) {
    return "concrete";
  }
  if (s.includes("luxury") || s.includes("classical") || s.includes("marble")) {
    return "stone";
  }
  if (s.includes("rustic") || s.includes("farmhouse") || s.includes("cabin")) {
    return "pine";
  }
  if (s.includes("traditional") || s.includes("victorian")) {
    return "walnut";
  }
  return "oak"; // default
}

export function pickWallTexture(styleName: string | undefined): TextureKind {
  const s = (styleName ?? "").toLowerCase();
  if (s.includes("industrial") || s.includes("loft")) return "concrete";
  if (s.includes("rustic") || s.includes("farmhouse")) return "plaster";
  return "plaster"; // default walls are subtly textured plaster
}
