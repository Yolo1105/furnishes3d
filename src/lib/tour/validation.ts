// Phase B — Reachability validation.
// Runs A* between every consecutive waypoint pair and classifies each segment
// as: clean (A* succeeded, path followed), fallback (A* failed, straight line
// used), or in-furniture (waypoint itself is inside a furniture AABB).
//
// Called from WaypointsPanel in a useMemo so validation is live on drag.

import type { FurnitureItem, Waypoint } from "@/lib/store/types";
import { buildOccupancyGrid, findPath, type Vec2 } from "./pathfinding";

export type SegmentStatus = "clean" | "fallback" | "unreachable";

export interface SegmentValidation {
  fromId: string;
  toId: string;
  status: SegmentStatus;
  pathLength: number;                   // meters along A* path (or euclidean)
  usedFallback: boolean;                // true when A* failed; straight line
  clippedItems: Array<{ id: string; label: string }>;
  fromInsideItem?: string;              // label of item the from-waypoint is inside
  toInsideItem?: string;
}

export interface RouteValidation {
  segments: SegmentValidation[];
  totalLength: number;
  waypointInside: Map<string, { id: string; label: string }>; // wp.id → item
  hasProblems: boolean;
}

/** Check whether a world-space point falls inside any visible furniture AABB. */
function pointInsideFurniture(
  p: Vec2,
  items: readonly FurnitureItem[]
): { id: string; label: string } | null {
  for (const f of items) {
    if (!f.visible) continue;
    const hx = f.width / 2;
    const hz = f.depth / 2;
    if (p.x >= f.x - hx && p.x <= f.x + hx && p.z >= f.z - hz && p.z <= f.z + hz) {
      return { id: f.id, label: f.label };
    }
  }
  return null;
}

/** Sample a line segment at small intervals and check whether any sample hits
 * a furniture AABB. Used to list what items a fallback line crosses. */
function itemsOnStraightLine(
  a: Vec2, b: Vec2,
  items: readonly FurnitureItem[]
): Array<{ id: string; label: string }> {
  const hits = new Map<string, { id: string; label: string }>();
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz);
  const steps = Math.max(4, Math.ceil(len / 0.2)); // 20cm sampling
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = { x: a.x + dx * t, z: a.z + dz * t };
    const hit = pointInsideFurniture(p, items);
    if (hit) hits.set(hit.id, hit);
  }
  return Array.from(hits.values());
}

function pathLength(points: Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }
  return total;
}

export function validateRoute(
  waypoints: readonly Waypoint[],
  items: readonly FurnitureItem[],
  walls?: readonly import("@/lib/store/types").WallSegment[],
  openings?: readonly import("@/lib/store/types").Opening[]
): RouteValidation {
  const waypointInside = new Map<string, { id: string; label: string }>();
  for (const w of waypoints) {
    const hit = pointInsideFurniture({ x: w.x, z: w.z }, items);
    if (hit) waypointInside.set(w.id, hit);
  }

  const segments: SegmentValidation[] = [];
  if (waypoints.length < 2) {
    return { segments: [], totalLength: 0, waypointInside, hasProblems: waypointInside.size > 0 };
  }

  // Build a grid that spans all waypoints + all furniture, with 1m margin.
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const f of items) {
    if (!f.visible) continue;
    minX = Math.min(minX, f.x - f.width); maxX = Math.max(maxX, f.x + f.width);
    minZ = Math.min(minZ, f.z - f.depth); maxZ = Math.max(maxZ, f.z + f.depth);
  }
  for (const w of waypoints) {
    minX = Math.min(minX, w.x - 1); maxX = Math.max(maxX, w.x + 1);
    minZ = Math.min(minZ, w.z - 1); maxZ = Math.max(maxZ, w.z + 1);
  }
  if (walls) for (const w of walls) {
    minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
    minZ = Math.min(minZ, w.z1, w.z2); maxZ = Math.max(maxZ, w.z1, w.z2);
  }
  if (!isFinite(minX)) {
    // Degenerate scene; mark everything as unreachable.
    for (let i = 0; i < waypoints.length - 1; i++) {
      segments.push({
        fromId: waypoints[i].id, toId: waypoints[i + 1].id,
        status: "unreachable", pathLength: 0, usedFallback: true, clippedItems: [],
      });
    }
    return { segments, totalLength: 0, waypointInside, hasProblems: true };
  }
  const grid = buildOccupancyGrid(items, { minX, maxX, minZ, maxZ }, walls, openings);

  let total = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i], b = waypoints[i + 1];
    const start = { x: a.x, z: a.z };
    const end = { x: b.x, z: b.z };
    const path = findPath(start, end, grid);
    const fromInside = waypointInside.get(a.id);
    const toInside = waypointInside.get(b.id);

    if (path) {
      const len = pathLength(path);
      total += len;
      segments.push({
        fromId: a.id, toId: b.id,
        status: (fromInside || toInside) ? "unreachable" : "clean",
        pathLength: len,
        usedFallback: false,
        clippedItems: [],
        fromInsideItem: fromInside?.label,
        toInsideItem: toInside?.label,
      });
    } else {
      const clipped = itemsOnStraightLine(start, end, items);
      const len = Math.hypot(end.x - start.x, end.z - start.z);
      total += len;
      segments.push({
        fromId: a.id, toId: b.id,
        status: "fallback",
        pathLength: len,
        usedFallback: true,
        clippedItems: clipped,
        fromInsideItem: fromInside?.label,
        toInsideItem: toInside?.label,
      });
    }
  }

  const hasProblems =
    waypointInside.size > 0 || segments.some((s) => s.status !== "clean");
  return { segments, totalLength: total, waypointInside, hasProblems };
}
