// Validator — runs every health rule in one pass and returns chips +
// issues + overall status. Composes the engine's existing collision and
// walkability modules; adds door-swing-blocked, narrow-walkway, and
// bed-against-wall detection as new rules.
//
// This function is PURE — give it a snapshot of state, get back a report.
// It does not mutate the store.

import type {
  FurnitureItem,
  Opening,
  WallSegment,
  RoomMeta,
} from "@/lib/store/types";
import { getAABB, aabbsOverlap } from "@/lib/collision/aabb";
import { findOverlapPairs } from "@/lib/collision/overlap";
import { boundsFromRoomMeta } from "@/lib/collision/room-bounds";
import { buildOccupancyGrid } from "@/lib/tour/pathfinding";
import { checkWalkability } from "@/lib/tour/walkability";
import {
  deriveOverall,
  type Issue,
  type ValidationChip,
  type ValidationReport,
} from "./issues";
import { WALKABILITY_THRESHOLD } from "@/lib/constants";

// Default walkway minimum used when the caller doesn't pass settings.
// 0.75m ≈ 30".
export const DEFAULT_WALKWAY_MIN_M = 0.75;

// Default door clearance radius. Matches the visual overlay's reach.
export const DOOR_CLEARANCE_RADIUS_M = 0.9;

// Distance threshold for "bed is against a wall" — within this many
// metres of a wall edge counts as against.
const WALL_PROXIMITY_M = 0.2;

// Categories whose labels we treat as beds for the bed-against-wall
// rule. Conservative pattern.
const BED_LABEL_PATTERN = /\bbed\b(?!side)/i;

// ─── Settings ──────────────────────────────────────────────────────────

/** Subset of requirements the validator actually consults.
 *
 *  Optional: when `undefined`, the validator falls back to defaults
 *  equivalent to "all checks on, 75cm walkway". Keeping the type
 *  structural (rather than re-importing RequirementsState) avoids a
 *  circular dep and lets callers pass whatever shape is convenient.
 */
export interface ValidationSettings {
  walkwayMinCm?: number;
  doorClearance?: boolean;
  windowAccess?: boolean;
  bedAgainstWall?: "prefer" | "required" | "off";
}

const DEFAULT_SETTINGS: Required<ValidationSettings> = {
  walkwayMinCm: DEFAULT_WALKWAY_MIN_M * 100,
  doorClearance: true,
  windowAccess: true,
  bedAgainstWall: "prefer",
};

function resolve(
  settings: ValidationSettings | undefined,
): Required<ValidationSettings> {
  return { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
}

// ─── Rule 1: no overlaps ──────────────────────────────────────────────

function detectOverlaps(furniture: readonly FurnitureItem[]): Issue[] {
  const pairs = findOverlapPairs(furniture);
  return pairs.map((p) => ({
    id: `overlap:${p.a}:${p.b}`,
    kind: "overlap" as const,
    severity: "blocked" as const,
    title: "Overlapping items",
    description: `${p.aLabel} overlaps ${p.bLabel}.`,
    affectedItemIds: [p.a, p.b],
    fixId: "nudge-apart",
  }));
}

// ─── Rule 2: door swing clearance ─────────────────────────────────────

function doorSwingZoneAABB(d: Opening) {
  const cx = (d.x1 + d.x2) / 2;
  const cz = (d.z1 + d.z2) / 2;
  return {
    minX: cx - DOOR_CLEARANCE_RADIUS_M,
    maxX: cx + DOOR_CLEARANCE_RADIUS_M,
    minZ: cz - DOOR_CLEARANCE_RADIUS_M,
    maxZ: cz + DOOR_CLEARANCE_RADIUS_M,
  };
}

function detectDoorSwing(
  furniture: readonly FurnitureItem[],
  openings: readonly Opening[],
): Issue[] {
  const doors = openings.filter((o) => o.kind === "door");
  if (doors.length === 0) return [];

  const issues: Issue[] = [];
  for (const d of doors) {
    const doorBox = doorSwingZoneAABB(d);
    for (const f of furniture) {
      if (!f.visible || f.isHidden) continue;
      const itemBox = getAABB(f);
      if (aabbsOverlap(itemBox, doorBox)) {
        issues.push({
          id: `door-swing:${d.id}:${f.id}`,
          kind: "door-swing-blocked",
          severity: "warning",
          title: "Door swing blocked",
          description: `${f.label} sits in the door's clearance zone.`,
          affectedItemIds: [f.id],
          fixId: "move-away-from-door",
        });
      }
    }
  }
  return issues;
}

// ─── Rule 3: walkability coverage ─────────────────────────────────────

function detectWalkability(
  furniture: readonly FurnitureItem[],
  walls: readonly WallSegment[],
  openings: readonly Opening[],
  roomMeta: RoomMeta | null,
): Issue[] {
  const r = checkWalkability(furniture, walls, openings, roomMeta);
  if (r.walkable) return [];
  const pct = Math.round(r.coverage * 100);
  return [
    {
      id: "walkability-low",
      kind: "walkability-low",
      severity: "warning",
      title: "Low walkability",
      description: `Only ${pct}% of free floor is reachable from doors (target ${Math.round(
        WALKABILITY_THRESHOLD * 100,
      )}%).`,
      affectedItemIds: [],
    },
  ];
}

// ─── Rule 4: narrow walkway detection (user-configurable min) ─────────

function detectNarrowWalkways(
  furniture: readonly FurnitureItem[],
  walls: readonly WallSegment[],
  openings: readonly Opening[],
  roomMeta: RoomMeta | null,
  walkwayMinM: number,
): Issue[] {
  const bounds = boundsFromRoomMeta(roomMeta);
  if (!bounds) return [];
  const grid = buildOccupancyGrid(furniture, bounds, walls, openings);
  const { cols, rows, blocked, cellSize } = grid;

  const minCells = Math.max(1, Math.ceil(walkwayMinM / cellSize));
  if (minCells <= 1) return [];

  let narrowCount = 0;
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const idx = r * cols + c;
      if (blocked[idx]) continue;
      let left = 0,
        right = 0;
      for (let k = c - 1; k >= 0 && !blocked[r * cols + k]; k--) left++;
      for (let k = c + 1; k < cols && !blocked[r * cols + k]; k++) right++;
      let up = 0,
        down = 0;
      for (let k = r - 1; k >= 0 && !blocked[k * cols + c]; k--) up++;
      for (let k = r + 1; k < rows && !blocked[k * cols + c]; k++) down++;
      const hSpan = left + right + 1;
      const vSpan = up + down + 1;
      if (
        (hSpan < minCells && vSpan < minCells) ||
        hSpan === 1 ||
        vSpan === 1
      ) {
        narrowCount++;
      }
    }
  }

  if (narrowCount === 0) return [];
  return [
    {
      id: "narrow-walkway",
      kind: "narrow-walkway",
      severity: "warning",
      title: "Narrow walkway",
      description: `Found ${narrowCount} pinch point${
        narrowCount > 1 ? "s" : ""
      } under ${(walkwayMinM * 100).toFixed(0)} cm wide.`,
      affectedItemIds: [],
    },
  ];
}

// ─── Rule 5: bed against wall (settings-driven severity) ──────────────
//
// Identifies beds by label pattern. A bed is "against a wall" if any
// edge of its AABB lies within WALL_PROXIMITY_M of the corresponding
// room bound. When `bedAgainstWall === "required"` a miss is a blocked
// issue; "prefer" makes it a warning; "off" disables the rule.

function detectBedAgainstWall(
  furniture: readonly FurnitureItem[],
  roomMeta: RoomMeta | null,
  mode: "prefer" | "required" | "off",
): Issue[] {
  if (mode === "off" || !roomMeta) return [];
  const beds = furniture.filter(
    (f) => !f.isHidden && f.visible && BED_LABEL_PATTERN.test(f.label),
  );
  if (beds.length === 0) return [];

  const issues: Issue[] = [];
  for (const bed of beds) {
    const box = getAABB(bed);
    const distLeft = box.minX - roomMeta.minX;
    const distRight = roomMeta.maxX - box.maxX;
    const distFront = box.minZ - roomMeta.minZ;
    const distBack = roomMeta.maxZ - box.maxZ;
    const minDist = Math.min(distLeft, distRight, distFront, distBack);
    if (minDist <= WALL_PROXIMITY_M) continue;

    issues.push({
      id: `bed-wall:${bed.id}`,
      kind: "too-close-to-wall",
      severity: mode === "required" ? "blocked" : "warning",
      title:
        mode === "required"
          ? "Bed must be against a wall"
          : "Bed not against a wall",
      description: `${bed.label} is ${minDist.toFixed(
        2,
      )} m from the nearest wall.`,
      affectedItemIds: [bed.id],
    });
  }
  return issues;
}

// ─── Entry point ─────────────────────────────────────────────────────

export interface ValidateInput {
  furniture: readonly FurnitureItem[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
  roomMeta: RoomMeta | null;
  settings?: ValidationSettings;
}

export function validate(input: ValidateInput): ValidationReport {
  const { furniture, walls, openings, roomMeta } = input;
  const s = resolve(input.settings);
  const walkwayMinM = s.walkwayMinCm / 100;

  const overlapIssues = detectOverlaps(furniture);
  const doorIssues = s.doorClearance
    ? detectDoorSwing(furniture, openings)
    : [];
  const walkIssues = detectWalkability(furniture, walls, openings, roomMeta);
  const narrowIssues = detectNarrowWalkways(
    furniture,
    walls,
    openings,
    roomMeta,
    walkwayMinM,
  );
  const bedIssues = detectBedAgainstWall(
    furniture,
    roomMeta,
    s.bedAgainstWall,
  );

  const issues = [
    ...overlapIssues,
    ...doorIssues,
    ...walkIssues,
    ...narrowIssues,
    ...bedIssues,
  ];

  const chips: ValidationChip[] = [
    {
      label: "No overlaps",
      status: overlapIssues.length === 0 ? "ok" : "blocked",
    },
    {
      label: s.doorClearance ? "Door clearance" : "Door clearance (off)",
      status: !s.doorClearance
        ? "ok"
        : doorIssues.length === 0
          ? "ok"
          : "warning",
    },
    {
      label: "Walkability",
      status: walkIssues.length === 0 ? "ok" : "warning",
    },
    {
      label: "Walkways",
      status: narrowIssues.length === 0 ? "ok" : "warning",
    },
    {
      label: s.bedAgainstWall === "off" ? "Bed wall (off)" : "Bed wall",
      status:
        s.bedAgainstWall === "off"
          ? "ok"
          : bedIssues.length === 0
            ? "ok"
            : bedIssues.some((i) => i.severity === "blocked")
              ? "blocked"
              : "warning",
    },
    {
      label: "Room bounds",
      status: roomMeta ? "ok" : "warning",
    },
  ];

  return {
    overall: deriveOverall(issues),
    chips,
    issues,
  };
}
