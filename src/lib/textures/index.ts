// Procedural texture generators. Each material family ships canvas-based
// textures keyed by variant + size; once generated, textures are cached
// and shared. Call disposeAllTextures on app teardown if needed.
//
// These are intentionally simple — grain lines for wood, weave dots for
// fabric, brushed-pattern for metal — enough to read as the right
// material at editor-camera distance without paying for downloads.

import * as THREE from "three";

const cache = new Map<string, THREE.CanvasTexture>();

function makeCanvasTexture(
  key: string,
  size: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const cached = cache.get(key);
  if (cached) return cached;
  if (typeof document === "undefined") {
    // SSR fallback: a dummy 1x1 texture
    const t = new THREE.CanvasTexture(new OffscreenCanvas(1, 1) as unknown as HTMLCanvasElement);
    cache.set(key, t);
    return t;
  }
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d ctx unavailable");
  draw(ctx, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, tex);
  return tex;
}

/** Wood grain — base color + horizontal grain streaks. */
export function getWoodTexture(hex: string, size = 256): THREE.CanvasTexture {
  return makeCanvasTexture(`wood:${hex}:${size}`, size, (ctx, w, h) => {
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(0,0,0,0.10)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 40; i++) {
      const y = (i / 40) * h + Math.random() * 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= w; x += 20) ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 3);
      ctx.stroke();
    }
    // Subtle highlights
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    for (let i = 0; i < 20; i++) {
      const y = Math.random() * h;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + Math.random() * 6 - 3); ctx.stroke();
    }
  });
}

/** Fabric — base color + tiny weave dots. */
export function getFabricTexture(hex: string, size = 256): THREE.CanvasTexture {
  return makeCanvasTexture(`fabric:${hex}:${size}`, size, (ctx, w, h) => {
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(0,0,0,0.10)";
    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w; x += 4) {
        if ((x + y) % 8 === 0) ctx.fillRect(x, y, 1, 1);
      }
    }
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    for (let y = 2; y < h; y += 4) {
      for (let x = 2; x < w; x += 4) {
        if ((x + y) % 8 === 0) ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

/** Metal — base color + vertical brushed lines. */
export function getMetalTexture(hex: string, size = 256): THREE.CanvasTexture {
  return makeCanvasTexture(`metal:${hex}:${size}`, size, (ctx, w, h) => {
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 1 + Math.floor(Math.random() * 3)) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    ctx.strokeStyle = "rgba(0,0,0,0.08)";
    for (let x = 1; x < w; x += 2 + Math.floor(Math.random() * 4)) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
  });
}

/** Marble — base color + faint vein lines. */
export function getMarbleTexture(hex: string, size = 256): THREE.CanvasTexture {
  return makeCanvasTexture(`marble:${hex}:${size}`, size, (ctx, w, h) => {
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(0,0,0,0.08)";
    ctx.lineWidth = 0.7;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      const x0 = Math.random() * w;
      const y0 = Math.random() * h;
      ctx.moveTo(x0, y0);
      let cx = x0, cy = y0;
      for (let s = 0; s < 30; s++) {
        cx += (Math.random() - 0.5) * 18;
        cy += (Math.random() - 0.5) * 18;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  });
}

/** Leather — base color + soft pebble grain. */
export function getLeatherTexture(hex: string, size = 256): THREE.CanvasTexture {
  return makeCanvasTexture(`leather:${hex}:${size}`, size, (ctx, w, h) => {
    ctx.fillStyle = hex;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1200; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},${0.04 + Math.random() * 0.05})`;
      ctx.beginPath();
      ctx.arc(x, y, 0.8 + Math.random() * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

import type { MaterialFamily } from "@/lib/catalog/materials";

/** Dispatch helper: get the right texture generator by family + hex. */
export function getMaterialTexture(family: MaterialFamily, hex: string): THREE.CanvasTexture {
  switch (family) {
    case "wood": return getWoodTexture(hex);
    case "fabric": return getFabricTexture(hex);
    case "metal": return getMetalTexture(hex);
    case "marble": return getMarbleTexture(hex);
    case "leather": return getLeatherTexture(hex);
  }
}

/** Free all cached textures. Call on hot-reload or app teardown. */
export function disposeAllTextures() {
  for (const t of cache.values()) t.dispose();
  cache.clear();
}
