// Smart tour generation: entrance → rooms → entrance round-trip.
// Falls back to bounding-box spread if no doors detected.

import type { Vec2 } from "./pathfinding";
import type { FurnitureItem, Opening, RoomMeta } from "@/lib/store/types";
import { kMeansXZ } from "@/lib/utils/clustering";

/** Find the entrance door — closest to room perimeter edge. */
function findEntrance(
  openings: readonly Opening[],
  roomMeta: RoomMeta | null,
): Vec2 | null {
  const doors = openings.filter((o) => o.kind === "door");
  if (doors.length === 0 || !roomMeta) return null;

  let best: Opening | null = null;
  let bestDist = Infinity;
  for (const d of doors) {
    const cx = (d.x1 + d.x2) / 2;
    const cz = (d.z1 + d.z2) / 2;
    // Distance to nearest room edge — entrance is closest to perimeter
    const distToEdge = Math.min(
      cx - roomMeta.minX, roomMeta.maxX - cx,
      cz - roomMeta.minZ, roomMeta.maxZ - cz,
    );
    if (distToEdge < bestDist) { bestDist = distToEdge; best = d; }
  }
  if (!best) return null;
  // Step slightly inside from door center
  const cx = (best.x1 + best.x2) / 2;
  const cz = (best.z1 + best.z2) / 2;
  const roomCx = roomMeta ? (roomMeta.minX + roomMeta.maxX) / 2 : cx;
  const roomCz = roomMeta ? (roomMeta.minZ + roomMeta.maxZ) / 2 : cz;
  const dx = roomCx - cx, dz = roomCz - cz;
  const len = Math.hypot(dx, dz) || 1;
  return { x: cx + (dx / len) * 0.6, z: cz + (dz / len) * 0.6 };
}

/** Cluster furniture into room regions using k-means. */
function clusterRooms(items: readonly FurnitureItem[]): Vec2[] {
  const visible = items.filter((f) => f.visible && !f.isHidden);
  if (visible.length === 0) return [];

  const k = Math.min(6, Math.max(2, Math.ceil(visible.length / 4)));
  const clusters = kMeansXZ(visible, k, (f) => ({ x: f.x, z: f.z }));

  // Compute centroid of each non-empty cluster
  const centers: Vec2[] = [];
  for (const cluster of clusters) {
    if (cluster.length === 0) continue;
    let sx = 0, sz = 0;
    for (const f of cluster) { sx += f.x; sz += f.z; }
    centers.push({ x: sx / cluster.length, z: sz / cluster.length });
  }
  return centers;
}

/** Order stops by nearest-neighbor from start. */
function orderByNearest(start: Vec2, stops: Vec2[]): Vec2[] {
  const remaining = [...stops];
  const ordered: Vec2[] = [];
  let current = start;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = Math.hypot(remaining[i].x - current.x, remaining[i].z - current.z);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    current = remaining.splice(bestIdx, 1)[0];
    ordered.push(current);
  }
  return ordered;
}

/** Generate a smart round-trip tour: entrance → rooms → entrance. */
export function generateSmartTour(
  items: readonly FurnitureItem[],
  openings: readonly Opening[],
  roomMeta: RoomMeta | null,
): Vec2[] {
  const entrance = findEntrance(openings, roomMeta);
  const roomCenters = clusterRooms(items);

  if (roomCenters.length === 0) return generateDefaultWaypoints(items);

  if (entrance) {
    // Filter out room centers too close to entrance
    const filtered = roomCenters.filter(
      (r) => Math.hypot(r.x - entrance.x, r.z - entrance.z) > 1.0
    );
    const ordered = orderByNearest(entrance, filtered.length > 0 ? filtered : roomCenters);
    // Round-trip: entrance → rooms → entrance
    return [entrance, ...ordered, entrance];
  }

  // No entrance detected — just order rooms and loop back
  const ordered = orderByNearest(roomCenters[0], roomCenters.slice(1));
  return [roomCenters[0], ...ordered, roomCenters[0]];
}

/** Legacy fallback: 5-point spread from furniture bounds. */
export function generateDefaultWaypoints(items: readonly FurnitureItem[]): Vec2[] {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const f of items) {
    if (!f.visible) continue;
    minX = Math.min(minX, f.x); maxX = Math.max(maxX, f.x);
    minZ = Math.min(minZ, f.z); maxZ = Math.max(maxZ, f.z);
  }
  if (!isFinite(minX)) return [];
  const w = maxX - minX, d = maxZ - minZ;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  return [
    { x: minX - 0.5, z: cz },
    { x: cx - w * 0.15, z: cz - d * 0.25 },
    { x: cx + w * 0.15, z: cz + d * 0.25 },
    { x: cx + w * 0.3, z: cz - d * 0.3 },
    { x: cx, z: cz },
  ];
}
