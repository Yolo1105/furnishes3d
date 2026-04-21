import type { FurnitureItem } from "@/lib/store/types";

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Rotation-aware axis-aligned bounding box. Swaps width/depth at 90°/270°. */
export function getAABB(
  item: Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotation">,
): AABB {
  const rot = ((item.rotation % 360) + 360) % 360;
  const isRotated = rot === 90 || rot === 270;
  const w = isRotated ? item.depth : item.width;
  const d = isRotated ? item.width : item.depth;
  const hw = w / 2;
  const hd = d / 2;
  return {
    minX: item.x - hw,
    maxX: item.x + hw,
    minZ: item.z - hd,
    maxZ: item.z + hd,
  };
}

/** Two AABBs overlap iff their projections on both axes overlap. */
export function aabbsOverlap(a: AABB, b: AABB, margin = 0): boolean {
  return (
    a.minX - margin < b.maxX &&
    a.maxX + margin > b.minX &&
    a.minZ - margin < b.maxZ &&
    a.maxZ + margin > b.minZ
  );
}
