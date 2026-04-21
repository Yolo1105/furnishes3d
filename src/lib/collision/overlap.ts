import type { FurnitureItem } from "@/lib/store/types";
import { getAABB } from "./aabb";

const OVERLAP_TOLERANCE = 0.08;

export interface OverlapPair {
  a: string;
  b: string;
  aLabel: string;
  bLabel: string;
}

function itemsOverlap(a: FurnitureItem, b: FurnitureItem): boolean {
  const tol = OVERLAP_TOLERANCE;
  const aBox = getAABB(a);
  const bBox = getAABB(b);

  const xzOverlap =
    aBox.minX + tol < bBox.maxX &&
    aBox.maxX - tol > bBox.minX &&
    aBox.minZ + tol < bBox.maxZ &&
    aBox.maxZ - tol > bBox.minZ;

  if (!xzOverlap) return false;

  const aMinY = a.y + tol;
  const aMaxY = a.y + a.height - tol;
  const bMinY = b.y + tol;
  const bMaxY = b.y + b.height - tol;

  return aMinY < bMaxY && aMaxY > bMinY;
}

export function findOverlappingIds(furniture: readonly FurnitureItem[]): Set<string> {
  const result = new Set<string>();
  const visible = furniture.filter((f) => f.visible && !f.isHidden);
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      if (itemsOverlap(visible[i], visible[j])) {
        result.add(visible[i].id);
        result.add(visible[j].id);
      }
    }
  }
  return result;
}

export function findOverlapPairs(furniture: readonly FurnitureItem[]): OverlapPair[] {
  const pairs: OverlapPair[] = [];
  const visible = furniture.filter((f) => f.visible && !f.isHidden);
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      if (itemsOverlap(visible[i], visible[j])) {
        pairs.push({
          a: visible[i].id, b: visible[j].id,
          aLabel: visible[i].label, bLabel: visible[j].label,
        });
      }
    }
  }
  return pairs;
}
