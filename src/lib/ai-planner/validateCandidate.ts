// Server-side validation of AI-proposed candidates.
//
// The AI often returns candidates that look plausible but violate basic
// constraints — items outside room bounds, overlapping each other,
// moving nonexistent items, etc. We filter these out before showing
// anything to the user.

import type {
  FurnitureItem,
  Opening,
  RoomMeta,
  WallSegment,
} from "@/lib/store/types";
import { getAABB, aabbsOverlap } from "@/lib/collision/aabb";
import { boundsFromRoomMeta } from "@/lib/collision/room-bounds";
import type { Candidate, CandidateMove } from "./schema";

export interface ValidateCandidateInput {
  candidate: Candidate;
  furniture: readonly FurnitureItem[];
  walls: readonly WallSegment[];
  openings: readonly Opening[];
  roomMeta: RoomMeta | null;
}

export interface ValidationOutcome {
  valid: boolean;
  /** The candidate with invalid moves stripped and moves normalised. */
  cleaned: Candidate;
  /** Human-readable reasons if invalid. Informational. */
  reasons: string[];
}

/** Apply a candidate's moves to a snapshot, producing the hypothetical
 *  post-apply furniture list. Items not mentioned stay put. */
function applyMoves(
  furniture: readonly FurnitureItem[],
  moves: CandidateMove[],
): FurnitureItem[] {
  const byId = new Map(moves.map((m) => [m.id, m]));
  return furniture.map((f) => {
    const m = byId.get(f.id);
    if (!m) return f;
    return {
      ...f,
      x: m.x,
      z: m.z,
      rotation: m.rotation ?? f.rotation,
    };
  });
}

export function validateCandidate(
  input: ValidateCandidateInput,
): ValidationOutcome {
  const { candidate, furniture, roomMeta } = input;
  const reasons: string[] = [];

  // Drop moves referencing unknown IDs or hidden items.
  const validIds = new Set(
    furniture.filter((f) => f.visible && !f.isHidden).map((f) => f.id),
  );
  const cleanedMoves = candidate.moves.filter((m) => {
    if (!validIds.has(m.id)) {
      reasons.push(`Drop move for unknown/hidden item: ${m.id}`);
      return false;
    }
    return true;
  });

  // Drop moves that put the item outside room bounds (with margin).
  const bounds = boundsFromRoomMeta(roomMeta);
  const boundedMoves = cleanedMoves.filter((m) => {
    if (!bounds) return true;
    const item = furniture.find((f) => f.id === m.id);
    if (!item) return false;
    const box = getAABB({ ...item, x: m.x, z: m.z, rotation: m.rotation ?? item.rotation });
    const margin = 0.05;
    const insideX = box.minX >= bounds.minX - margin && box.maxX <= bounds.maxX + margin;
    const insideZ = box.minZ >= bounds.minZ - margin && box.maxZ <= bounds.maxZ + margin;
    if (!insideX || !insideZ) {
      reasons.push(`Drop out-of-bounds move for ${m.id}`);
      return false;
    }
    return true;
  });

  // Simulate applying remaining moves and reject if they cause overlaps
  // among themselves or with non-moved items. (One overlap pair is
  // allowed-but-warned; more than that is rejected.)
  const simulated = applyMoves(furniture, boundedMoves);
  let overlaps = 0;
  const visible = simulated.filter((f) => f.visible && !f.isHidden);
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      const a = visible[i];
      const b = visible[j];
      if (aabbsOverlap(getAABB(a), getAABB(b), -0.05)) {
        overlaps++;
      }
    }
  }
  if (overlaps > 3) {
    reasons.push(
      `Candidate has ${overlaps} overlaps after applying — rejecting`,
    );
    return {
      valid: false,
      cleaned: { ...candidate, moves: boundedMoves },
      reasons,
    };
  }
  if (overlaps > 0) {
    reasons.push(
      `Candidate has ${overlaps} overlap${overlaps === 1 ? "" : "s"} after applying`,
    );
  }

  return {
    valid: true,
    cleaned: { ...candidate, moves: boundedMoves },
    reasons,
  };
}

/** De-duplicate near-identical candidates. Two candidates are
 *  considered duplicates if every move has a counterpart within 0.15m. */
export function dedupeCandidates(candidates: Candidate[]): Candidate[] {
  const result: Candidate[] = [];
  for (const c of candidates) {
    const duplicate = result.some((prev) => {
      if (prev.moves.length !== c.moves.length) return false;
      const cMap = new Map(c.moves.map((m) => [m.id, m]));
      return prev.moves.every((pm) => {
        const cm = cMap.get(pm.id);
        if (!cm) return false;
        const dx = Math.abs(pm.x - cm.x);
        const dz = Math.abs(pm.z - cm.z);
        return dx < 0.15 && dz < 0.15;
      });
    });
    if (!duplicate) result.push(c);
  }
  return result;
}
