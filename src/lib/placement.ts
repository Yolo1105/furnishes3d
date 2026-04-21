import type { FurnitureItem, Opening, WallSegment } from "@/lib/store/types";
import { getAABB, aabbsOverlap } from "@/lib/collision/aabb";
import { itemCollidesWithWalls } from "@/lib/collision/walls";
import type { XZBounds } from "@/lib/collision/room-bounds";

const OVERLAP_MARGIN = 0.08;

/** Axis-aligned bounds that contain all visible placed items (union of XZ AABBs). */
export function boundsFromFurniture(furniture: readonly FurnitureItem[]): XZBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const f of furniture) {
    if (!f.visible || f.isHidden) continue;
    const box = getAABB(f);
    minX = Math.min(minX, box.minX);
    maxX = Math.max(maxX, box.maxX);
    minZ = Math.min(minZ, box.minZ);
    maxZ = Math.max(maxZ, box.maxZ);
  }
  if (!Number.isFinite(minX)) {
    const f = furniture[0];
    const box = getAABB(f);
    return { minX: box.minX, maxX: box.maxX, minZ: box.minZ, maxZ: box.maxZ };
  }
  return { minX, maxX, minZ, maxZ };
}

/** Wall segments used for placement; openings reserved for future doorway-aware layouts. */
export function classifyWalls(
  userWalls: readonly WallSegment[],
  _openings: readonly Opening[],
): WallSegment[] {
  return [...userWalls];
}

function halfExtents(item: Pick<FurnitureItem, "width" | "depth" | "rotation">): { hw: number; hd: number } {
  const rot = ((item.rotation % 360) + 360) % 360;
  const isRotated = rot === 90 || rot === 270;
  const w = isRotated ? item.depth : item.width;
  const d = isRotated ? item.width : item.depth;
  return { hw: w / 2, hd: d / 2 };
}

function tryRandomPlacement(
  item: FurnitureItem,
  bounds: XZBounds,
  walls: readonly WallSegment[],
  placed: readonly FurnitureItem[],
): { x: number; z: number } | null {
  const { hw, hd } = halfExtents(item);
  const margin = 0.05;
  const minX = bounds.minX + hw + margin;
  const maxX = bounds.maxX - hw - margin;
  const minZ = bounds.minZ + hd + margin;
  const maxZ = bounds.maxZ - hd - margin;
  if (minX >= maxX || minZ >= maxZ) return null;

  const x = minX + Math.random() * (maxX - minX);
  const z = minZ + Math.random() * (maxZ - minZ);
  if (itemCollidesWithWalls(x, z, hw, hd, walls)) return null;

  const trial = { ...item, x, z };
  const boxA = getAABB(trial);
  for (const p of placed) {
    if (aabbsOverlap(boxA, getAABB(p), OVERLAP_MARGIN)) return null;
  }
  return { x, z };
}

export interface ConstraintShuffleOptions {
  bounds: XZBounds;
  walls: readonly WallSegment[];
  maxAttempts: number;
}

/** Randomizes positions while respecting room bounds, wall collision, and item overlap. */
export function constraintAwareShuffle(
  furniture: FurnitureItem[],
  opts: ConstraintShuffleOptions,
): FurnitureItem[] {
  const { bounds, walls, maxAttempts } = opts;
  const order = furniture.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  const next: FurnitureItem[] = furniture.map((f) => ({ ...f }));
  const placed: FurnitureItem[] = [];

  for (const idx of order) {
    const item = next[idx];
    let placedPos: { x: number; z: number } | null = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      placedPos = tryRandomPlacement(item, bounds, walls, placed);
      if (placedPos) break;
    }
    if (placedPos) {
      item.x = placedPos.x;
      item.z = placedPos.z;
    }
    placed.push(item);
  }

  return next;
}
