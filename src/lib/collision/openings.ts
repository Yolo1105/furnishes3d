import type { Opening } from "@/lib/store/types";
import { DOOR_INSET } from "@/lib/constants";
import type { XZBounds } from "./room-bounds";

/** Grid cell indices immediately inside every door opening.
 *  Used as flood-fill seeds for walkability checks. */
export function doorInsideCells(
  openings: readonly Opening[],
  bounds: XZBounds,
  blocked: Uint8Array,
  cellSize: number,
  cols: number,
  rows: number,
): number[] {
  const starts: number[] = [];
  for (const d of openings) {
    if (d.kind !== "door") continue;
    const mx = (d.x1 + d.x2) / 2;
    const mz = (d.z1 + d.z2) / 2;
    const dx = d.x2 - d.x1;
    const dz = d.z2 - d.z1;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (const sign of [+1, -1]) {
      const px = mx + nx * sign * DOOR_INSET;
      const pz = mz + nz * sign * DOOR_INSET;
      const c = Math.floor((px - bounds.minX) / cellSize);
      const r = Math.floor((pz - bounds.minZ) / cellSize);
      if (c >= 0 && c < cols && r >= 0 && r < rows && !blocked[r * cols + c]) {
        starts.push(r * cols + c);
      }
    }
  }
  return starts;
}
