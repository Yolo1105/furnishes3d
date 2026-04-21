/**
 * TypeScript constraint solver — Holodeck-style pipe DSL layout resolver.
 *
 * This solver is a FALLBACK and a VALIDATOR:
 *
 *   1. Fallback: if the Python service is down, the frontend can still
 *      produce a plausible layout so the UI doesn't break.
 *
 *   2. Validator: after Python returns a layout, we sanity-check
 *      physical constraints (collisions, within-room, floor contact).
 *      If something's off, we know before handing to R3F.
 *
 * This is NOT the primary solver — v2 is. v2's rule engine handles
 * hundreds of furniture-specific edge cases this TS version doesn't.
 * But for a 6-piece bedroom layout, this is good enough.
 *
 * Algorithm (from Holodeck + I-Design):
 *   1. Topologically sort pieces by relation dependencies.
 *      Place independent pieces (no dependencies) first.
 *   2. For each piece, compute bounding box of legal positions
 *      from its constraints (intersection of bounds per relation).
 *   3. Within the legal box, pick a position that doesn't collide
 *      with already-placed pieces.
 *   4. If no position works, relax constraints by distance and retry.
 *      If still nothing, emit warning and place at room center.
 */

import type {
  AssembledScene,
  Dimensions,
  Piece,
  PlacedPiece,
  Position,
  RoomShell,
  SceneGraph,
  SpatialRelation,
} from "../director/rd-native-schema";

// ======================================================================
// AABB utilities
// ======================================================================

type Box = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

/**
 * Axis-aligned bounding box of a piece at a given position.
 * Rotations are ignored here — good enough for a validator.
 */
function pieceBox(
  position: Position,
  dims: Dimensions,
  rotationDeg = 0
): Box {
  // If rotated 90° or 270°, swap length and width
  const normalized = ((rotationDeg % 360) + 360) % 360;
  const swap = normalized === 90 || normalized === 270;
  const halfL = (swap ? dims.width : dims.length) / 2;
  const halfW = (swap ? dims.length : dims.width) / 2;
  return {
    minX: position.x - halfL,
    maxX: position.x + halfL,
    minY: position.y - halfW,
    maxY: position.y + halfW,
  };
}

function boxesOverlap(a: Box, b: Box): boolean {
  return !(
    a.maxX <= b.minX ||
    a.minX >= b.maxX ||
    a.maxY <= b.minY ||
    a.minY >= b.maxY
  );
}

function boxInsideRoom(box: Box, room: RoomShell): boolean {
  return (
    box.minX >= 0 &&
    box.maxX <= room.width_m &&
    box.minY >= 0 &&
    box.maxY <= room.depth_m
  );
}

// ======================================================================
// Topological sort
// ======================================================================

/**
 * Order pieces so that each piece is placed after all pieces it
 * depends on. Walls come first implicitly since they're not in the
 * piece list.
 */
function topoSort(
  pieces: Piece[],
  relations: SpatialRelation[]
): Piece[] {
  const pieceMap = new Map(pieces.map((p) => [p.id, p]));
  const dependsOn = new Map<string, Set<string>>();

  for (const p of pieces) {
    dependsOn.set(p.id, new Set());
  }

  for (const r of relations) {
    // Only depend on other pieces, not walls
    if (!r.object.startsWith("wall:") && pieceMap.has(r.object)) {
      dependsOn.get(r.subject)?.add(r.object);
    }
  }

  const sorted: Piece[] = [];
  const placed = new Set<string>();

  while (sorted.length < pieces.length) {
    const ready = pieces.filter(
      (p) =>
        !placed.has(p.id) &&
        Array.from(dependsOn.get(p.id) ?? []).every((d) => placed.has(d))
    );

    if (ready.length === 0) {
      // Cycle — just add remaining in input order
      for (const p of pieces) {
        if (!placed.has(p.id)) {
          sorted.push(p);
          placed.add(p.id);
        }
      }
      break;
    }

    // Largest first (Holodeck guidance: "Place larger objects first")
    ready.sort((a, b) => {
      const areaA = a.dimensions_hint.length * a.dimensions_hint.width;
      const areaB = b.dimensions_hint.length * b.dimensions_hint.width;
      return areaB - areaA;
    });

    for (const p of ready) {
      sorted.push(p);
      placed.add(p.id);
    }
  }

  return sorted;
}

// ======================================================================
// Position candidate generation
// ======================================================================

/**
 * Given a piece's relations and already-placed pieces, generate a list
 * of candidate positions. Try each until one doesn't collide.
 */
function generateCandidates(
  piece: Piece,
  relations: SpatialRelation[],
  placed: Map<string, PlacedPiece>,
  room: RoomShell
): { position: Position; rotation: number }[] {
  const myRelations = relations.filter((r) => r.subject === piece.id);
  const candidates: { position: Position; rotation: number }[] = [];

  // If no relations, try a grid of positions
  if (myRelations.length === 0) {
    return generateGridCandidates(piece, room);
  }

  // Seed position: center of room
  let seed: Position = {
    x: room.width_m / 2,
    y: room.depth_m / 2,
    z: 0,
  };

  // Apply each relation to narrow down the position
  for (const rel of myRelations) {
    const rotated = applyRelation(rel, piece, placed, room, seed);
    if (rotated) {
      candidates.push(rotated);
      seed = rotated.position;
    }
  }

  // Also add a few jittered variants
  for (const c of [...candidates]) {
    for (const dx of [-0.5, 0.5]) {
      for (const dy of [-0.5, 0.5]) {
        candidates.push({
          position: {
            x: c.position.x + dx,
            y: c.position.y + dy,
            z: c.position.z,
          },
          rotation: c.rotation,
        });
      }
    }
  }

  return candidates.length > 0 ? candidates : generateGridCandidates(piece, room);
}

function generateGridCandidates(
  piece: Piece,
  room: RoomShell
): { position: Position; rotation: number }[] {
  const halfL = piece.dimensions_hint.length / 2;
  const halfW = piece.dimensions_hint.width / 2;
  const marg = 0.2;
  const candidates: { position: Position; rotation: number }[] = [];
  const steps = 5;

  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const x =
        halfL + marg + ((room.width_m - halfL * 2 - marg * 2) * i) / (steps - 1);
      const y =
        halfW + marg + ((room.depth_m - halfW * 2 - marg * 2) * j) / (steps - 1);
      candidates.push({ position: { x, y, z: 0 }, rotation: 0 });
    }
  }
  return candidates;
}

function applyRelation(
  rel: SpatialRelation,
  piece: Piece,
  placed: Map<string, PlacedPiece>,
  room: RoomShell,
  seed: Position
): { position: Position; rotation: number } | null {
  const distance = rel.distance_m ?? 0.5;

  // Wall relations
  if (rel.object.startsWith("wall:")) {
    const side = rel.object.split(":")[1] as "north" | "south" | "east" | "west";
    return positionAgainstWall(piece, side, room);
  }

  // Object relations
  const other = placed.get(rel.object);
  if (!other) return null;

  const otherPos = other.position;
  const halfMyL = piece.dimensions_hint.length / 2;
  const halfMyW = piece.dimensions_hint.width / 2;
  const halfOtherL = other.dimensions.length / 2;
  const halfOtherW = other.dimensions.width / 2;

  let pos: Position;
  let rotation = other.rotation.z_angle;

  switch (rel.relation) {
    case "in_front_of":
      pos = {
        x: otherPos.x,
        y: otherPos.y - halfOtherW - halfMyW - distance,
        z: 0,
      };
      break;
    case "behind":
      pos = {
        x: otherPos.x,
        y: otherPos.y + halfOtherW + halfMyW + distance,
        z: 0,
      };
      break;
    case "left_of":
      pos = {
        x: otherPos.x - halfOtherL - halfMyL - distance,
        y: otherPos.y,
        z: 0,
      };
      break;
    case "right_of":
      pos = {
        x: otherPos.x + halfOtherL + halfMyL + distance,
        y: otherPos.y,
        z: 0,
      };
      break;
    case "near":
      // Near = pick a spot within 1m that doesn't collide
      pos = {
        x: otherPos.x + halfOtherL + halfMyL + 0.3,
        y: otherPos.y,
        z: 0,
      };
      break;
    case "far":
      // Put on opposite side of room
      pos = {
        x: room.width_m - otherPos.x,
        y: room.depth_m - otherPos.y,
        z: 0,
      };
      break;
    case "facing":
      // Stay at seed position but rotate to face target
      rotation = computeFacingRotation(seed, otherPos);
      pos = seed;
      break;
    case "on_top_of":
      pos = {
        x: otherPos.x,
        y: otherPos.y,
        z: other.dimensions.height, // stack on top
      };
      break;
    case "center_aligned_with":
      pos = {
        x: otherPos.x,
        y: seed.y,
        z: 0,
      };
      break;
    default:
      pos = seed;
  }

  return { position: pos, rotation };
}

function positionAgainstWall(
  piece: Piece,
  side: "north" | "south" | "east" | "west",
  room: RoomShell
): { position: Position; rotation: number } {
  const halfL = piece.dimensions_hint.length / 2;
  const halfW = piece.dimensions_hint.width / 2;

  switch (side) {
    case "south":
      return {
        position: { x: room.width_m / 2, y: halfW, z: 0 },
        rotation: 180, // facing north
      };
    case "north":
      return {
        position: { x: room.width_m / 2, y: room.depth_m - halfW, z: 0 },
        rotation: 0, // facing south
      };
    case "west":
      return {
        position: { x: halfL, y: room.depth_m / 2, z: 0 },
        rotation: 90, // facing east
      };
    case "east":
      return {
        position: { x: room.width_m - halfL, y: room.depth_m / 2, z: 0 },
        rotation: 270, // facing west
      };
  }
}

function computeFacingRotation(from: Position, to: Position): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const radians = Math.atan2(dx, dy);
  return (radians * 180) / Math.PI;
}

// ======================================================================
// Public solver
// ======================================================================

/**
 * Solve a scene graph into placed pieces.
 *
 * Returns the AssembledScene plus any warnings (pieces that couldn't be
 * placed cleanly). Never throws — always returns something renderable.
 */
export function solveLayout(graph: SceneGraph): {
  scene: AssembledScene;
  warnings: string[];
} {
  const warnings: string[] = [];
  const placed = new Map<string, PlacedPiece>();

  const sorted = topoSort(graph.pieces, graph.relations);

  for (const piece of sorted) {
    const candidates = generateCandidates(
      piece,
      graph.relations,
      placed,
      graph.room
    );

    let chosen: { position: Position; rotation: number } | null = null;

    for (const candidate of candidates) {
      const box = pieceBox(
        candidate.position,
        piece.dimensions_hint,
        candidate.rotation
      );
      if (!boxInsideRoom(box, graph.room)) continue;

      const collides = Array.from(placed.values()).some((other) => {
        const otherBox = pieceBox(
          other.position,
          other.dimensions,
          other.rotation.z_angle
        );
        return boxesOverlap(box, otherBox);
      });

      if (!collides) {
        chosen = candidate;
        break;
      }
    }

    if (!chosen) {
      warnings.push(
        `Could not place ${piece.id} without collision — using center fallback`
      );
      chosen = {
        position: {
          x: graph.room.width_m / 2,
          y: graph.room.depth_m / 2,
          z: 0,
        },
        rotation: 0,
      };
    }

    placed.set(piece.id, {
      id: piece.id,
      category: piece.category,
      description: piece.description,
      dimensions: piece.dimensions_hint,
      position: chosen.position,
      rotation: { z_angle: chosen.rotation },
      is_on_floor: chosen.position.z === 0,
      generation_status: "pending",
    });
  }

  return {
    scene: {
      style: graph.style,
      room: graph.room,
      pieces: Array.from(placed.values()),
    },
    warnings,
  };
}

// ======================================================================
// Validation
// ======================================================================

/**
 * Validate an already-placed scene. Returns list of issues found.
 * Run this on every result from the Python service as a sanity check.
 */
export function validateScene(scene: AssembledScene): string[] {
  const issues: string[] = [];

  for (const p of scene.pieces) {
    const box = pieceBox(p.position, p.dimensions, p.rotation.z_angle);
    if (!boxInsideRoom(box, scene.room)) {
      issues.push(`${p.id} is outside room bounds`);
    }
  }

  // Collision check
  for (let i = 0; i < scene.pieces.length; i++) {
    for (let j = i + 1; j < scene.pieces.length; j++) {
      const a = scene.pieces[i];
      const b = scene.pieces[j];
      // Rugs and items on top of things don't count as collisions
      if (a.category === "rug" || b.category === "rug") continue;
      if (!a.is_on_floor || !b.is_on_floor) continue;
      const boxA = pieceBox(a.position, a.dimensions, a.rotation.z_angle);
      const boxB = pieceBox(b.position, b.dimensions, b.rotation.z_angle);
      if (boxesOverlap(boxA, boxB)) {
        issues.push(`${a.id} collides with ${b.id}`);
      }
    }
  }

  return issues;
}
