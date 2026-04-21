// Scoring — produces 0–100 scores across dimensions that can be
// computed honestly from the current geometry. Each dimension has a
// pure function and a one-line description the UI shows on hover.
//
// Deliberately conservative: only ship dimensions we can actually
// defend. Light Access, Storage Access, and Balance are not here yet;
// they need additional metadata (window positions, reach zones,
// visual-mass model) before they can avoid being fake.

import type {
  FurnitureItem,
  Opening,
  WallSegment,
  RoomMeta,
} from "@/lib/store/types";
import { getAABB } from "@/lib/collision/aabb";
import { boundsFromRoomMeta } from "@/lib/collision/room-bounds";
import { buildOccupancyGrid } from "@/lib/tour/pathfinding";
import { checkWalkability } from "@/lib/tour/walkability";

export interface ScoreDimension {
  key: string;
  label: string;
  score: number; // 0..100
  detail: string;
  active: boolean; // false for dimensions not yet implementable
}

export interface ScoreBreakdown {
  overall: number; // 0..100 weighted aggregate
  dimensions: ScoreDimension[];
}

export interface ScoreInput {
  furniture: readonly FurnitureItem[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
  roomMeta: RoomMeta | null;
  /** Optional priority weights (0..100). When provided, the overall
   *  score is a weighted blend rather than a simple average of the
   *  active dimensions. */
  priorities?: {
    /** 0 = all-Flow, 100 = all-Storage. */
    flowVsStorage?: number;
    /** 0 = all-Open (more space efficiency), 100 = all-Cozy. */
    opennessVsCozy?: number;
  };
}

// ─── Dimension: Walkability ────────────────────────────────────────────

function scoreWalkability(input: ScoreInput): ScoreDimension {
  const r = checkWalkability(
    input.furniture,
    input.walls,
    input.openings,
    input.roomMeta,
  );
  // coverage is already 0..1, map directly to 0..100.
  const score = Math.round(r.coverage * 100);
  return {
    key: "walkability",
    label: "Walkability",
    score,
    detail: `${r.reachable}/${r.total} free cells reachable from doors`,
    active: true,
  };
}

// ─── Dimension: Flow ───────────────────────────────────────────────────
//
// "Flow" = how unobstructed is the main circulation? Measured as the
// ratio of free cells that have at least one free neighbour on each
// side (i.e. cells that sit in spacious passages, not pinched ones).
// High when the walkable area is wide and continuous; low when it's
// chopped into narrow slivers.

function scoreFlow(input: ScoreInput): ScoreDimension {
  const bounds = boundsFromRoomMeta(input.roomMeta);
  if (!bounds) {
    return {
      key: "flow",
      label: "Flow",
      score: 0,
      detail: "Room bounds unknown",
      active: true,
    };
  }
  const grid = buildOccupancyGrid(
    input.furniture,
    bounds,
    input.walls,
    input.openings,
  );
  const { cols, rows, blocked } = grid;

  let free = 0;
  let spacious = 0;
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const idx = r * cols + c;
      if (blocked[idx]) continue;
      free++;
      const left = !blocked[r * cols + (c - 1)];
      const right = !blocked[r * cols + (c + 1)];
      const up = !blocked[(r - 1) * cols + c];
      const down = !blocked[(r + 1) * cols + c];
      // Spacious = not pinched along either axis
      if ((left && right) || (up && down)) spacious++;
    }
  }
  const score =
    free === 0 ? 0 : Math.round((spacious / free) * 100);
  return {
    key: "flow",
    label: "Flow",
    score,
    detail: `${spacious}/${free} free cells sit in spacious passages`,
    active: true,
  };
}

// ─── Dimension: Space Efficiency ───────────────────────────────────────
//
// How well is the room's area utilised? Penalises both empty rooms
// (under-furnished) and over-stuffed rooms. The peak of the curve is
// at ~35% furniture coverage, which reads as "comfortably lived-in."

function scoreSpaceEfficiency(input: ScoreInput): ScoreDimension {
  const bounds = boundsFromRoomMeta(input.roomMeta);
  if (!bounds) {
    return {
      key: "space",
      label: "Space efficiency",
      score: 0,
      detail: "Room bounds unknown",
      active: true,
    };
  }
  const roomArea =
    (bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ);
  if (roomArea <= 0) {
    return {
      key: "space",
      label: "Space efficiency",
      score: 0,
      detail: "Room area is zero",
      active: true,
    };
  }

  let furnitureArea = 0;
  for (const f of input.furniture) {
    if (!f.visible || f.isHidden) continue;
    const box = getAABB(f);
    furnitureArea += (box.maxX - box.minX) * (box.maxZ - box.minZ);
  }
  const coverage = Math.min(1, furnitureArea / roomArea);

  // Triangular curve peaking at 0.35 coverage:
  //   coverage 0    → score 0
  //   coverage 0.35 → score 100
  //   coverage 0.7+ → score drops to 0
  const peak = 0.35;
  const rawScore =
    coverage <= peak
      ? coverage / peak
      : Math.max(0, 1 - (coverage - peak) / peak);
  const score = Math.round(rawScore * 100);

  return {
    key: "space",
    label: "Space efficiency",
    score,
    detail: `${Math.round(coverage * 100)}% of floor covered by furniture`,
    active: true,
  };
}

// ─── Not-yet-implemented dimensions ───────────────────────────────────

function inactiveDimension(
  key: string,
  label: string,
  reason: string,
): ScoreDimension {
  return {
    key,
    label,
    score: 0,
    detail: reason,
    active: false,
  };
}

// ─── Aggregate ─────────────────────────────────────────────────────────

export function computeScores(input: ScoreInput): ScoreBreakdown {
  const dimensions: ScoreDimension[] = [
    scoreFlow(input),
    scoreWalkability(input),
    scoreSpaceEfficiency(input),
    inactiveDimension(
      "light",
      "Light access",
      "Needs window-position metadata",
    ),
    inactiveDimension(
      "storage",
      "Storage access",
      "Needs reach-zone model",
    ),
    inactiveDimension("balance", "Balance", "Needs visual-mass model"),
  ];

  // Weighted average over active dimensions. Weights default to 1 per
  // dimension (simple average); priorities (0..100) shift the mix.
  const weights: Record<string, number> = {
    flow: 1,
    walkability: 1,
    space: 1,
    light: 1,
    storage: 1,
    balance: 1,
  };

  if (input.priorities) {
    const fvs = clamp01to100(input.priorities.flowVsStorage ?? 50);
    const ovc = clamp01to100(input.priorities.opennessVsCozy ?? 50);

    // flowVsStorage: 0 => flow weight 2.0, storage weight 0.5.
    //                100 => flow weight 0.5, storage weight 2.0.
    //                50 => both 1.0.
    const flowWeight = 2 - (fvs / 100) * 1.5;
    const storageWeight = 0.5 + (fvs / 100) * 1.5;
    weights.flow = flowWeight;
    weights.walkability = flowWeight; // walkability pairs with flow
    weights.storage = storageWeight;

    // opennessVsCozy: 0 => space-efficiency weight 2.0 (openness),
    //                 100 => balance weight 2.0 (cozy), space 0.5.
    //                 50 => both 1.0.
    const openWeight = 2 - (ovc / 100) * 1.5;
    const cozyWeight = 0.5 + (ovc / 100) * 1.5;
    weights.space = openWeight;
    weights.balance = cozyWeight;
  }

  // Only count active dimensions in the overall.
  const active = dimensions.filter((d) => d.active);
  const totalWeight = active.reduce(
    (sum, d) => sum + (weights[d.key] ?? 1),
    0,
  );
  const overall =
    totalWeight === 0
      ? 0
      : Math.round(
          active.reduce(
            (sum, d) => sum + d.score * (weights[d.key] ?? 1),
            0,
          ) / totalWeight,
        );

  return { overall, dimensions };
}

function clamp01to100(v: number): number {
  if (!Number.isFinite(v)) return 50;
  return Math.max(0, Math.min(100, v));
}
