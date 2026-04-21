import { GRID_STEP } from "@/lib/constants";

export function snapToGrid(v: number, enabled: boolean, step = GRID_STEP): number {
  if (!enabled) return v;
  return Math.round(v / step) * step;
}

/** Un-rotate a screen-space drag delta back into the item's local frame.
 *  For 90° step rotations this is a cheap swap-and-sign op. */
export function unrotateDelta(dx: number, dz: number, rotationDeg: number): [number, number] {
  const r = ((rotationDeg % 360) + 360) % 360;
  switch (r) {
    case 0:   return [dx, dz];
    case 90:  return [dz, -dx];
    case 180: return [-dx, -dz];
    case 270: return [-dz, dx];
    default:  return [dx, dz];
  }
}

export function nextRotation90(r: number): 0 | 90 | 180 | 270 {
  const n = (((r + 90) % 360) + 360) % 360;
  return (n === 0 || n === 90 || n === 180 || n === 270 ? n : 0) as 0 | 90 | 180 | 270;
}
