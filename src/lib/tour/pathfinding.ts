// Phase 4 — walk tour pathfinding.
// Builds an XZ occupancy grid from furniture AABBs, runs A* between
// consecutive waypoints, simplifies the result with Douglas-Peucker.
// All inputs/outputs are in world-space meters; Y is ignored.

import type { FurnitureItem } from "@/lib/store/types";
import { CELL_SIZE, PATH_BODY_RADIUS as BODY_RADIUS } from "@/lib/constants";


export interface Vec2 { x: number; z: number; }
export interface GridConfig {
  cellSize: number;
  minX: number; minZ: number;
  cols: number;  rows: number;
  blocked: Uint8Array; // 1 = blocked, 0 = free
}



export function buildOccupancyGrid(
  items: readonly FurnitureItem[],
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  walls?: readonly import("@/lib/store/types").WallSegment[],
  openings?: readonly import("@/lib/store/types").Opening[]
): GridConfig {
  const cols = Math.ceil((bounds.maxX - bounds.minX) / CELL_SIZE) + 2;
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / CELL_SIZE) + 2;
  const blocked = new Uint8Array(cols * rows);

  // Pass 1: block furniture AABBs
  for (const f of items) {
    if (!f.visible) continue;
    const hw = f.width / 2 + BODY_RADIUS;
    const hd = f.depth / 2 + BODY_RADIUS;
    const x0 = Math.floor((f.x - hw - bounds.minX) / CELL_SIZE);
    const x1 = Math.ceil((f.x + hw - bounds.minX) / CELL_SIZE);
    const z0 = Math.floor((f.z - hd - bounds.minZ) / CELL_SIZE);
    const z1 = Math.ceil((f.z + hd - bounds.minZ) / CELL_SIZE);
    for (let r = Math.max(0, z0); r <= Math.min(rows - 1, z1); r++) {
      for (let c = Math.max(0, x0); c <= Math.min(cols - 1, x1); c++) {
        blocked[r * cols + c] = 1;
      }
    }
  }

  // Pass 2: rasterize walls. We walk each wall at quarter-cell steps and
  // mark a thickened neighbourhood (1-cell radius) as blocked.
  if (walls && walls.length > 0) {
    const step = CELL_SIZE * 0.25;
    for (const w of walls) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const len = Math.hypot(dx, dz);
      if (len < 1e-6) continue;
      const steps = Math.ceil(len / step);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const wx = w.x1 + dx * t;
        const wz = w.z1 + dz * t;
        const c = Math.floor((wx - bounds.minX) / CELL_SIZE);
        const r = Math.floor((wz - bounds.minZ) / CELL_SIZE);
        // Mark a 3x3 block around the line point for wall thickness
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const cc = c + dc, rr = r + dr;
            if (cc >= 0 && cc < cols && rr >= 0 && rr < rows) {
              blocked[rr * cols + cc] = 1;
            }
          }
        }
      }
    }
  }

  // Pass 3: cut out doors/arches so A* can pass through. Windows stay blocked
  // (you can't walk through a window). We walk the opening segment and clear
  // a 1-cell-radius tunnel along it.
  if (openings && openings.length > 0) {
    const step = CELL_SIZE * 0.25;
    for (const o of openings) {
      if (o.kind === "window") continue;
      const dx = o.x2 - o.x1;
      const dz = o.z2 - o.z1;
      const len = Math.hypot(dx, dz);
      if (len < 1e-6) continue;
      const steps = Math.ceil(len / step);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const ox = o.x1 + dx * t;
        const oz = o.z1 + dz * t;
        const c = Math.floor((ox - bounds.minX) / CELL_SIZE);
        const r = Math.floor((oz - bounds.minZ) / CELL_SIZE);
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const cc = c + dc, rr = r + dr;
            if (cc >= 0 && cc < cols && rr >= 0 && rr < rows) {
              blocked[rr * cols + cc] = 0;
            }
          }
        }
      }
    }
  }

  return { cellSize: CELL_SIZE, minX: bounds.minX, minZ: bounds.minZ, cols, rows, blocked };
}

function worldToCell(p: Vec2, g: GridConfig): { c: number; r: number } {
  return {
    c: Math.floor((p.x - g.minX) / g.cellSize),
    r: Math.floor((p.z - g.minZ) / g.cellSize),
  };
}
function cellToWorld(c: number, r: number, g: GridConfig): Vec2 {
  return { x: g.minX + (c + 0.5) * g.cellSize, z: g.minZ + (r + 0.5) * g.cellSize };
}

/** A* on the 8-connected grid. Returns world-space path including endpoints,
 * or null if unreachable. Start/end cells are forced walkable (user trusts
 * authored waypoints even if they clip furniture). */
export function findPath(start: Vec2, end: Vec2, g: GridConfig): Vec2[] | null {
  const s = worldToCell(start, g);
  const e = worldToCell(end, g);
  if (s.c < 0 || s.c >= g.cols || s.r < 0 || s.r >= g.rows) return null;
  if (e.c < 0 || e.c >= g.cols || e.r < 0 || e.r >= g.rows) return null;
  const idx = (c: number, r: number) => r * g.cols + c;

  const open = new Map<number, { c: number; r: number; g: number; f: number; parent: number }>();
  const closed = new Set<number>();
  open.set(idx(s.c, s.r), { c: s.c, r: s.r, g: 0, f: heuristic(s, e), parent: -1 });

  const NEIGHBORS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414],
  ];

  const recordParent = new Map<number, number>();

  while (open.size > 0) {
    // Pop node with smallest f.
    let bestKey = -1; let bestF = Infinity;
    for (const [k, n] of open) { if (n.f < bestF) { bestF = n.f; bestKey = k; } }
    const cur = open.get(bestKey)!;
    open.delete(bestKey);
    closed.add(bestKey);

    if (cur.c === e.c && cur.r === e.r) {
      // Reconstruct path.
      const path: Vec2[] = [end];
      let k = bestKey;
      while (recordParent.has(k)) {
        k = recordParent.get(k)!;
        const r = Math.floor(k / g.cols), c = k % g.cols;
        path.push(cellToWorld(c, r, g));
      }
      path.reverse();
      path[0] = start;
      return path;
    }

    for (const [dc, dr, cost] of NEIGHBORS) {
      const nc = cur.c + dc, nr = cur.r + dr;
      if (nc < 0 || nc >= g.cols || nr < 0 || nr >= g.rows) continue;
      const nkey = idx(nc, nr);
      if (closed.has(nkey)) continue;
      // Block intermediate cells, but always allow the final goal cell.
      if (g.blocked[nkey] && !(nc === e.c && nr === e.r)) continue;
      const ng = cur.g + cost;
      const existing = open.get(nkey);
      if (existing && existing.g <= ng) continue;
      open.set(nkey, { c: nc, r: nr, g: ng, f: ng + heuristic({ c: nc, r: nr }, e), parent: bestKey });
      recordParent.set(nkey, bestKey);
    }
  }
  return null;
}

function heuristic(a: { c: number; r: number }, b: { c: number; r: number }): number {
  const dx = Math.abs(a.c - b.c), dz = Math.abs(a.r - b.r);
  return (dx + dz) + (1.414 - 2) * Math.min(dx, dz);
}

/** Douglas-Peucker: simplify a path by recursively keeping only points
 * whose perpendicular distance from the current chord exceeds `tol`. */
export function simplifyPath(points: Vec2[], tol = 0.2): Vec2[] {
  if (points.length <= 2) return points.slice();
  const keep = new Array(points.length).fill(false);
  keep[0] = true; keep[points.length - 1] = true;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop()!;
    let maxD = 0, maxI = -1;
    const a = points[lo], b = points[hi];
    for (let i = lo + 1; i < hi; i++) {
      const d = perpDist(points[i], a, b);
      if (d > maxD) { maxD = d; maxI = i; }
    }
    if (maxI >= 0 && maxD > tol) {
      keep[maxI] = true;
      stack.push([lo, maxI]); stack.push([maxI, hi]);
    }
  }
  const out: Vec2[] = [];
  for (let i = 0; i < points.length; i++) if (keep[i]) out.push(points[i]);
  return out;
}
function perpDist(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-9) return Math.hypot(p.x - a.x, p.z - a.z);
  const t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / lenSq;
  const projX = a.x + Math.max(0, Math.min(1, t)) * dx;
  const projZ = a.z + Math.max(0, Math.min(1, t)) * dz;
  return Math.hypot(p.x - projX, p.z - projZ);
}

/** Compute full tour path through a sequence of waypoints. A* each segment;
 * on failure use a straight line so the tour always completes. */
export function computeTourPath(
  waypoints: Vec2[],
  items: readonly FurnitureItem[],
  walls?: readonly import("@/lib/store/types").WallSegment[],
  openings?: readonly import("@/lib/store/types").Opening[]
): Vec2[] {
  if (waypoints.length < 2) return waypoints.slice();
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
  // Also ensure walls fit in the bounds
  if (walls) for (const w of walls) {
    minX = Math.min(minX, w.x1, w.x2); maxX = Math.max(maxX, w.x1, w.x2);
    minZ = Math.min(minZ, w.z1, w.z2); maxZ = Math.max(maxZ, w.z1, w.z2);
  }
  if (!isFinite(minX)) return waypoints.slice();
  const grid = buildOccupancyGrid(items, { minX, maxX, minZ, maxZ }, walls, openings);

  const full: Vec2[] = [waypoints[0]];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const seg = findPath(waypoints[i], waypoints[i + 1], grid);
    const pts = seg ? simplifyPath(seg, 0.25) : [waypoints[i], waypoints[i + 1]];
    for (let j = 1; j < pts.length; j++) full.push(pts[j]);
  }
  return full;
}

/** Phase C — like computeTourPath but also returns path-index markers
 * for each original waypoint (so the caller can build a schedule). */
export function computeTourPathWithMarkers(
  waypoints: Vec2[],
  items: readonly FurnitureItem[],
  walls?: readonly import("@/lib/store/types").WallSegment[],
  openings?: readonly import("@/lib/store/types").Opening[]
): { path: Vec2[]; waypointPathIndices: number[] } {
  if (waypoints.length < 2) {
    return { path: waypoints.slice(), waypointPathIndices: waypoints.map((_, i) => i) };
  }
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
    return { path: waypoints.slice(), waypointPathIndices: waypoints.map((_, i) => i) };
  }
  const grid = buildOccupancyGrid(items, { minX, maxX, minZ, maxZ }, walls, openings);

  const full: Vec2[] = [waypoints[0]];
  const idx: number[] = [0];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const seg = findPath(waypoints[i], waypoints[i + 1], grid);
    const pts = seg ? simplifyPath(seg, 0.25) : [waypoints[i], waypoints[i + 1]];
    for (let j = 1; j < pts.length; j++) full.push(pts[j]);
    idx.push(full.length - 1);
  }
  return { path: full, waypointPathIndices: idx };
}
