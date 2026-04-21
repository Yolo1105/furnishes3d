import type { FurnitureItem } from "@/lib/store/types";
import { getAABB, aabbsOverlap, type AABB } from "./aabb";
import { COLLISION_EPSILON } from "@/lib/constants";

export { getAABB, aabbsOverlap, type AABB } from "./aabb";
export { boundsFromRoomMeta, type XZBounds } from "./room-bounds";
export { doorInsideCells } from "./openings";
export { itemCollidesWithWalls, pointCollidesWithWalls } from "./walls";
export { findOverlappingIds } from "./overlap";

// Backwards-compatible aliases
export type XZRect = AABB;

export function itemRect(item: FurnitureItem, x = item.x, z = item.z): XZRect {
  return getAABB({ ...item, x, z });
}

export function rectsOverlap(a: XZRect, b: XZRect, epsilon = COLLISION_EPSILON): boolean {
  return (
    a.maxX - epsilon > b.minX &&
    b.maxX - epsilon > a.minX &&
    a.maxZ - epsilon > b.minZ &&
    b.maxZ - epsilon > a.minZ
  );
}

/** Returns the id of the first visible item that would collide with the
 *  proposed position, or null if the move is clear. */
export function findCollision(
  movingId: string,
  targetX: number,
  targetZ: number,
  items: readonly FurnitureItem[],
): string | null {
  const moving = items.find((i) => i.id === movingId);
  if (!moving) return null;
  const probe = itemRect(moving, targetX, targetZ);
  for (const other of items) {
    if (other.id === movingId) continue;
    if (!other.visible || other.isHidden) continue;
    if (rectsOverlap(probe, itemRect(other))) return other.id;
  }
  return null;
}
