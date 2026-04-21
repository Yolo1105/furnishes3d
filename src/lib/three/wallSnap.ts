import type { WallSegment } from "@/lib/store/types";
import { WALL_SNAP_THRESHOLD } from "@/lib/constants";

export interface SnapResult {
  x: number;
  z: number;
  rotation: 0 | 90 | 180 | 270;
  snappedToWallId: string | null;
}

interface Vec2 { x: number; z: number }

function closestPointOnWall(wall: WallSegment, p: Vec2): { x: number; z: number; t: number } {
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-9) return { x: wall.x1, z: wall.z1, t: 0 };
  const t = Math.max(0, Math.min(1, ((p.x - wall.x1) * dx + (p.z - wall.z1) * dz) / lenSq));
  return { x: wall.x1 + dx * t, z: wall.z1 + dz * t, t };
}

function wallAngleDeg(wall: WallSegment): number {
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const rad = Math.atan2(dz, dx);
  let deg = (rad * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

function snapRotation(wallDeg: number): 0 | 90 | 180 | 270 {
  const snapped = Math.round(wallDeg / 90) * 90;
  return (((snapped % 360) + 360) % 360) as 0 | 90 | 180 | 270;
}

export function snapToNearestWall(
  proposed: Vec2,
  itemWidth: number,
  itemDepth: number,
  currentRotation: 0 | 90 | 180 | 270,
  walls: readonly WallSegment[],
  threshold = WALL_SNAP_THRESHOLD,
): SnapResult {
  if (walls.length === 0) {
    return { x: proposed.x, z: proposed.z, rotation: currentRotation, snappedToWallId: null };
  }

  const halfSmall = Math.min(itemWidth, itemDepth) / 2;
  let bestWall: WallSegment | null = null;
  let bestDist = Infinity;
  let bestClosest = { x: proposed.x, z: proposed.z, t: 0 };

  for (const wall of walls) {
    const cp = closestPointOnWall(wall, proposed);
    const d = Math.hypot(proposed.x - cp.x, proposed.z - cp.z);
    const effectiveDist = d - halfSmall;
    if (effectiveDist < bestDist && effectiveDist < threshold) {
      bestDist = effectiveDist;
      bestWall = wall;
      bestClosest = cp;
    }
  }

  if (!bestWall) {
    return { x: proposed.x, z: proposed.z, rotation: currentRotation, snappedToWallId: null };
  }

  const dx = bestWall.x2 - bestWall.x1;
  const dz = bestWall.z2 - bestWall.z1;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) {
    return { x: proposed.x, z: proposed.z, rotation: currentRotation, snappedToWallId: null };
  }

  let nx = -dz / len;
  let nz = dx / len;
  const sideDot = (proposed.x - bestClosest.x) * nx + (proposed.z - bestClosest.z) * nz;
  if (sideDot < 0) { nx = -nx; nz = -nz; }

  const gap = 0.01;
  const snappedX = bestClosest.x + nx * (halfSmall + gap);
  const snappedZ = bestClosest.z + nz * (halfSmall + gap);
  const rotation = snapRotation(wallAngleDeg(bestWall));

  return { x: snappedX, z: snappedZ, rotation, snappedToWallId: bestWall.id };
}
