// Phase 5 — architectural symbol generators for the 2D floor plan.

import type { WallSegment, Opening } from "@/lib/store/types";

function wallGeom(w: WallSegment) {
  const dx = w.x2 - w.x1;
  const dz = w.z2 - w.z1;
  const len = Math.hypot(dx, dz);
  const ux = len > 0 ? dx / len : 1;
  const uz = len > 0 ? dz / len : 0;
  const nx = -uz;
  const nz = ux;
  return { dx, dz, len, ux, uz, nx, nz };
}

function openingParams(opening: Opening, wall: WallSegment) {
  const { len, ux, uz } = wallGeom(wall);
  const mx = (opening.x1 + opening.x2) / 2;
  const mz = (opening.z1 + opening.z2) / 2;
  const rel = len > 0 ? ((mx - wall.x1) * ux + (mz - wall.z1) * uz) / len : 0;
  const width = Math.hypot(opening.x2 - opening.x1, opening.z2 - opening.z1);
  return { mx, mz, rel, width };
}

export function doorArcPath(wall: WallSegment | undefined, opening: Opening): string {
  if (!wall) return "";
  const { ux, uz, nx, nz } = wallGeom(wall);
  const { mx, mz, width } = openingParams(opening, wall);
  const hingeSide = opening.swing === "right" ? 1 : -1;
  const hx = mx + ux * width * 0.5 * hingeSide;
  const hz = mz + uz * width * 0.5 * hingeSide;
  const closedX = mx - ux * width * 0.5 * hingeSide;
  const closedZ = mz - uz * width * 0.5 * hingeSide;
  const openX = hx + nx * width;
  const openZ = hz + nz * width;
  const sweep = opening.swing === "right" ? 0 : 1;
  return `M ${closedX} ${closedZ} A ${width} ${width} 0 0 ${sweep} ${openX} ${openZ} L ${hx} ${hz} Z`;
}

export function windowLines(
  opening: Opening,
  wall: WallSegment | undefined
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  if (!wall) return [];
  const { ux, uz, nx, nz } = wallGeom(wall);
  const mx = (opening.x1 + opening.x2) / 2;
  const mz = (opening.z1 + opening.z2) / 2;
  const width = Math.hypot(opening.x2 - opening.x1, opening.z2 - opening.z1);
  const halfW = width / 2;
  const offset = 0.06;
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (const side of [-1, 1]) {
    lines.push({
      x1: mx - ux * halfW + nx * offset * side,
      y1: mz - uz * halfW + nz * offset * side,
      x2: mx + ux * halfW + nx * offset * side,
      y2: mz + uz * halfW + nz * offset * side,
    });
  }
  return lines;
}

export function wallFragments(
  wall: WallSegment,
  openings: readonly Opening[]
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const { len, ux, uz } = wallGeom(wall);
  if (len === 0) return [];
  const related = openings
    .filter((o) => o.wallId === wall.id)
    .map((o) => {
      const p = openingParams(o, wall);
      return { start: Math.max(0, p.rel - (p.width / 2) / len), end: Math.min(1, p.rel + (p.width / 2) / len) };
    })
    .sort((a, b) => a.start - b.start);

  const frags: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  let cursor = 0;
  for (const r of related) {
    if (r.start > cursor) {
      frags.push({
        x1: wall.x1 + ux * len * cursor,
        y1: wall.z1 + uz * len * cursor,
        x2: wall.x1 + ux * len * r.start,
        y2: wall.z1 + uz * len * r.start,
      });
    }
    cursor = Math.max(cursor, r.end);
  }
  if (cursor < 1) {
    frags.push({
      x1: wall.x1 + ux * len * cursor,
      y1: wall.z1 + uz * len * cursor,
      x2: wall.x2,
      y2: wall.z2,
    });
  }
  return frags;
}

/** Compatibility wrapper matching earlier call shape windowGeometry(wall, opening)
 * that returns two named lines. Preferred new API: windowLines(opening, wall). */
export function windowGeometry(wall: WallSegment, opening: Opening) {
  const [a, b] = windowLines(opening, wall);
  return {
    line1: { x1: a.x1, z1: a.y1, x2: a.x2, z2: a.y2 },
    line2: { x1: b.x1, z1: b.y1, x2: b.x2, z2: b.y2 },
  };
}
