// Walkability diagnostic. Given the apartment's current furniture + walls
// + openings, flood-fills the occupancy grid from every door's inside
// cells and reports what fraction of free cells are reachable. A layout
// is "walkable" if >= 85% of free cells can be reached from at least one
// door. This is a DIAGNOSTIC — it does not produce a path.

import type { FurnitureItem, WallSegment, Opening, RoomMeta } from "@/lib/store/types";
import { buildOccupancyGrid } from "@/lib/tour/pathfinding";
import { boundsFromRoomMeta, doorInsideCells } from "@/lib/collision";
import { WALKABILITY_THRESHOLD } from "@/lib/constants";

export interface WalkabilityResult {
  walkable: boolean;
  reachable: number;
  total: number;
  coverage: number; // 0..1
}

export function checkWalkability(
  furniture: readonly FurnitureItem[],
  walls: readonly WallSegment[],
  openings: readonly Opening[],
  roomMeta: RoomMeta | null,
): WalkabilityResult {
  const bounds = boundsFromRoomMeta(roomMeta);
  if (!bounds) return { walkable: true, reachable: 0, total: 0, coverage: 1 };

  const grid = buildOccupancyGrid(furniture, bounds, walls, openings);
  const { cols, rows, blocked, cellSize } = grid;

  // Door-inside cells: for each door, the cell DOOR_INSET meters into the
  // room along the inward normal (whichever side lands on a free cell).
  const starts = doorInsideCells(openings, bounds, blocked, cellSize, cols, rows);

  if (starts.length === 0) {
    // No doors parsed — treat entire unblocked area as reachable (vacuous truth)
    let free = 0;
    for (let i = 0; i < blocked.length; i++) if (!blocked[i]) free++;
    return { walkable: true, reachable: free, total: free, coverage: 1 };
  }

  // BFS flood fill
  const visited = new Uint8Array(cols * rows);
  const queue: number[] = [];
  for (const s of starts) { visited[s] = 1; queue.push(s); }
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const r = Math.floor(idx / cols);
    const c = idx - r * cols;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const ni = nr * cols + nc;
      if (visited[ni] || blocked[ni]) continue;
      visited[ni] = 1;
      queue.push(ni);
    }
  }

  let total = 0, reachable = 0;
  for (let i = 0; i < blocked.length; i++) {
    if (!blocked[i]) {
      total++;
      if (visited[i]) reachable++;
    }
  }
  const coverage = total > 0 ? reachable / total : 1;
  return {
    walkable: coverage >= WALKABILITY_THRESHOLD,
    reachable, total, coverage,
  };
}
