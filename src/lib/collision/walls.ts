import type { WallSegment } from "@/lib/store/types";
import { WALL_HALF_THICKNESS } from "@/lib/constants";

/** Squared distance from point (px,pz) to closest point on segment. */
function pointToSegmentDistSq(
  px: number, pz: number,
  x1: number, z1: number,
  x2: number, z2: number,
): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-10) {
    const ex = px - x1;
    const ez = pz - z1;
    return ex * ex + ez * ez;
  }
  let t = ((px - x1) * dx + (pz - z1) * dz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cz = z1 + t * dz;
  const ex = px - cx;
  const ez = pz - cz;
  return ex * ex + ez * ez;
}

/** Check if a rectangular item at (cx,cz) with half-extents (hw,hd)
 *  collides with any wall segment. Tests 8 points on the item perimeter. */
export function itemCollidesWithWalls(
  cx: number, cz: number,
  hw: number, hd: number,
  walls: readonly WallSegment[],
): boolean {
  const testPoints = [
    [cx - hw, cz - hd], [cx + hw, cz - hd],
    [cx - hw, cz + hd], [cx + hw, cz + hd],
    [cx, cz - hd], [cx, cz + hd],
    [cx - hw, cz], [cx + hw, cz],
  ];
  const thresholdSq = WALL_HALF_THICKNESS * WALL_HALF_THICKNESS;
  for (const [px, pz] of testPoints) {
    for (const seg of walls) {
      if (pointToSegmentDistSq(px, pz, seg.x1, seg.z1, seg.x2, seg.z2) < thresholdSq) {
        return true;
      }
    }
  }
  return false;
}

/** Check if a point (walk mode body) is too close to any wall. */
export function pointCollidesWithWalls(
  px: number, pz: number,
  radius: number,
  walls: readonly WallSegment[],
): boolean {
  const thresholdSq = (radius + WALL_HALF_THICKNESS) * (radius + WALL_HALF_THICKNESS);
  for (const seg of walls) {
    if (pointToSegmentDistSq(px, pz, seg.x1, seg.z1, seg.x2, seg.z2) < thresholdSq) {
      return true;
    }
  }
  return false;
}
