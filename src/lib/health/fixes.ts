// Fix registry — auto-fix routines keyed by fixId.
//
// Each routine takes the current state + issue and returns a FixResult.
// The caller (HealthTab's Apply button) checks `valid` before applying
// and only calls the move dispatcher if the fix doesn't create new
// blocking issues.

import type {
  FurnitureItem,
  Opening,
  WallSegment,
  RoomMeta,
} from "@/lib/store/types";
import { getAABB, aabbsOverlap } from "@/lib/collision/aabb";
import { boundsFromRoomMeta } from "@/lib/collision/room-bounds";
import { validate, DOOR_CLEARANCE_RADIUS_M } from "./validator";
import type { Issue } from "./issues";
import { BODY_RADIUS } from "@/lib/constants";

export interface FurnitureMove {
  id: string;
  x?: number;
  z?: number;
  rotation?: 0 | 90 | 180 | 270;
}

export interface FixInput {
  issue: Issue;
  furniture: readonly FurnitureItem[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
  roomMeta: RoomMeta | null;
}

export interface FixResult {
  moves: FurnitureMove[];
  /** True if applying this fix leaves the layout in a valid or
   *  strictly-better state (fewer blocking issues). */
  valid: boolean;
  /** Copy explaining what the fix does. Shown in the UI. */
  description: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────

function clampInsideRoom(
  x: number,
  z: number,
  item: FurnitureItem,
  roomMeta: RoomMeta | null,
): { x: number; z: number } {
  const bounds = boundsFromRoomMeta(roomMeta);
  if (!bounds) return { x, z };
  const hw = item.width / 2 + BODY_RADIUS;
  const hd = item.depth / 2 + BODY_RADIUS;
  return {
    x: Math.min(Math.max(x, bounds.minX + hw), bounds.maxX - hw),
    z: Math.min(Math.max(z, bounds.minZ + hd), bounds.maxZ - hd),
  };
}

/** Apply a proposed move to a furniture list, returning a NEW list
 *  with the items updated. Used to simulate the fix for re-validation. */
function applyMovesToSnapshot(
  furniture: readonly FurnitureItem[],
  moves: FurnitureMove[],
): FurnitureItem[] {
  const byId = new Map(moves.map((m) => [m.id, m]));
  return furniture.map((f) => {
    const m = byId.get(f.id);
    if (!m) return f;
    return {
      ...f,
      x: m.x ?? f.x,
      z: m.z ?? f.z,
      rotation: m.rotation ?? f.rotation,
    };
  });
}

function countBlocking(issues: Issue[]): number {
  return issues.filter((i) => i.severity === "blocked").length;
}

function countWarnings(issues: Issue[]): number {
  return issues.filter((i) => i.severity === "warning").length;
}

/** Does the fix strictly improve things? We allow a fix even if it
 *  leaves warnings, as long as it clears the specific issue it targets
 *  and doesn't introduce new blocking issues. */
function isImprovement(
  before: Issue[],
  after: Issue[],
  targetId: string,
): boolean {
  const afterBlocking = countBlocking(after);
  const beforeBlocking = countBlocking(before);
  if (afterBlocking > beforeBlocking) return false;
  // The specific issue we were fixing must be gone.
  if (after.some((i) => i.id === targetId)) return false;
  return true;
}

// ─── Fix 1: nudge-apart (for overlap) ─────────────────────────────────
//
// Two items overlap. Move the smaller of the two outward along the vector
// between the items' centers until they no longer overlap.

function fixNudgeApart(input: FixInput): FixResult {
  const { issue, furniture, walls, openings, roomMeta } = input;
  const [aId, bId] = issue.affectedItemIds;
  const a = furniture.find((f) => f.id === aId);
  const b = furniture.find((f) => f.id === bId);
  if (!a || !b) {
    return {
      moves: [],
      valid: false,
      description: "Items no longer present.",
    };
  }

  // Move the smaller item (by footprint).
  const aArea = a.width * a.depth;
  const bArea = b.width * b.depth;
  const mover = aArea <= bArea ? a : b;
  const anchor = aArea <= bArea ? b : a;

  const dx = mover.x - anchor.x;
  const dz = mover.z - anchor.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const nx = dx / dist;
  const nz = dz / dist;

  // Separation = halfwidths + small margin along each axis.
  const anchorBox = getAABB(anchor);
  const moverBox = getAABB(mover);
  const xSep = (anchorBox.maxX - anchorBox.minX + moverBox.maxX - moverBox.minX) / 2 + 0.12;
  const zSep = (anchorBox.maxZ - anchorBox.minZ + moverBox.maxZ - moverBox.minZ) / 2 + 0.12;
  // Take the larger needed step along the dominant axis.
  const step = Math.max(Math.abs(nx) * xSep, Math.abs(nz) * zSep);

  const targetX = anchor.x + nx * step;
  const targetZ = anchor.z + nz * step;
  const clamped = clampInsideRoom(targetX, targetZ, mover, roomMeta);

  const moves: FurnitureMove[] = [
    { id: mover.id, x: clamped.x, z: clamped.z },
  ];
  const after = validate({
    furniture: applyMovesToSnapshot(furniture, moves),
    walls,
    openings,
    roomMeta,
  });
  const before = validate({ furniture, walls, openings, roomMeta });

  return {
    moves,
    valid: isImprovement(before.issues, after.issues, issue.id),
    description: `Move ${mover.label} away from ${anchor.label}`,
  };
}

// ─── Fix 2: move-away-from-door (for door-swing-blocked) ──────────────
//
// Find the nearest door to the affected item, then push the item out of
// the door's clearance zone along the perpendicular (away from the door).

function fixMoveAwayFromDoor(input: FixInput): FixResult {
  const { issue, furniture, walls, openings, roomMeta } = input;
  const itemId = issue.affectedItemIds[0];
  const item = furniture.find((f) => f.id === itemId);
  if (!item) {
    return { moves: [], valid: false, description: "Item no longer present." };
  }

  const doors = openings.filter((o) => o.kind === "door");
  if (doors.length === 0) {
    return { moves: [], valid: false, description: "No doors to push away from." };
  }

  // Nearest door to the item.
  let nearest = doors[0];
  let nearestDist = Infinity;
  for (const d of doors) {
    const cx = (d.x1 + d.x2) / 2;
    const cz = (d.z1 + d.z2) / 2;
    const dist = Math.hypot(item.x - cx, item.z - cz);
    if (dist < nearestDist) {
      nearest = d;
      nearestDist = dist;
    }
  }

  const cx = (nearest.x1 + nearest.x2) / 2;
  const cz = (nearest.z1 + nearest.z2) / 2;
  const dx = item.x - cx;
  const dz = item.z - cz;
  const len = Math.hypot(dx, dz) || 0.001;
  // Push so that item center sits just outside clearance radius, plus
  // the item's half-extent along the push direction.
  const halfExtent =
    (Math.abs(dx) / len) * (item.width / 2) +
    (Math.abs(dz) / len) * (item.depth / 2);
  const targetDist = DOOR_CLEARANCE_RADIUS_M + halfExtent + 0.1;

  const targetX = cx + (dx / len) * targetDist;
  const targetZ = cz + (dz / len) * targetDist;
  const clamped = clampInsideRoom(targetX, targetZ, item, roomMeta);

  const moves: FurnitureMove[] = [{ id: item.id, x: clamped.x, z: clamped.z }];
  const after = validate({
    furniture: applyMovesToSnapshot(furniture, moves),
    walls,
    openings,
    roomMeta,
  });
  const before = validate({ furniture, walls, openings, roomMeta });

  return {
    moves,
    valid: isImprovement(before.issues, after.issues, issue.id),
    description: `Move ${item.label} out of the door's clearance zone`,
  };
}

// ─── Registry ─────────────────────────────────────────────────────────

type FixFn = (input: FixInput) => FixResult;

export const FIX_REGISTRY: Record<string, FixFn> = {
  "nudge-apart": fixNudgeApart,
  "move-away-from-door": fixMoveAwayFromDoor,
};

export function computeFix(input: FixInput): FixResult | null {
  const { issue } = input;
  if (!issue.fixId) return null;
  const fn = FIX_REGISTRY[issue.fixId];
  if (!fn) return null;
  return fn(input);
}
