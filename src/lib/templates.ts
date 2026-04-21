import type { FurnitureItem } from "@/lib/store/types";
import type { XZBounds } from "@/lib/collision/room-bounds";

const MARGIN = 0.35;

function safeBounds(bounds: XZBounds): XZBounds {
  const w = bounds.maxX - bounds.minX;
  const d = bounds.maxZ - bounds.minZ;
  if (w < 0.2 || d < 0.2) {
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;
    return { minX: cx - 2.5, maxX: cx + 2.5, minZ: cz - 2.5, maxZ: cz + 2.5 };
  }
  return bounds;
}

function innerRect(bounds: XZBounds): XZBounds {
  const b = safeBounds(bounds);
  return {
    minX: b.minX + MARGIN,
    maxX: b.maxX - MARGIN,
    minZ: b.minZ + MARGIN,
    maxZ: b.maxZ - MARGIN,
  };
}

function layoutGrid(items: FurnitureItem[], bounds: XZBounds): FurnitureItem[] {
  const inner = innerRect(bounds);
  const n = items.length;
  if (n === 0) return items;
  const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
  const rows = Math.max(1, Math.ceil(n / cols));
  const w = inner.maxX - inner.minX;
  const d = inner.maxZ - inner.minZ;
  const cellW = w / cols;
  const cellD = d / rows;

  return items.map((item, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = inner.minX + (col + 0.5) * cellW;
    const cz = inner.minZ + (row + 0.5) * cellD;
    return { ...item, x: cx, z: cz };
  });
}

function layoutLine(items: FurnitureItem[], bounds: XZBounds): FurnitureItem[] {
  const inner = innerRect(bounds);
  const n = items.length;
  if (n === 0) return items;
  const cz = (inner.minZ + inner.maxZ) / 2;
  const spacing: number[] = [];
  let total = 0;
  for (const it of items) {
    const rot = ((it.rotation % 360) + 360) % 360;
    const isRotated = rot === 90 || rot === 270;
    const w = isRotated ? it.depth : it.width;
    spacing.push(w);
    total += w;
  }
  const gap = Math.max(0.15, (inner.maxX - inner.minX - total) / Math.max(1, n + 1));
  let x = inner.minX + gap;
  return items.map((item) => {
    const rot = ((item.rotation % 360) + 360) % 360;
    const isRotated = rot === 90 || rot === 270;
    const w = isRotated ? item.depth : item.width;
    const cx = x + w / 2;
    x += w + gap;
    return { ...item, x: cx, z: cz };
  });
}

function layoutPerimeter(items: FurnitureItem[], bounds: XZBounds): FurnitureItem[] {
  const inner = innerRect(bounds);
  const n = items.length;
  if (n === 0) return items;
  const w = inner.maxX - inner.minX;
  const h = inner.maxZ - inner.minZ;
  const perimeter = 2 * (w + h);
  const step = perimeter / n;

  return items.map((item, i) => {
    let dist = (i + 0.5) * step;
    const e1 = w;
    const e2 = w + h;
    const e3 = 2 * w + h;
    let x = inner.minX;
    let z = inner.minZ;
    if (dist <= e1) {
      x = inner.minX + dist;
      z = inner.minZ;
    } else if (dist <= e2) {
      x = inner.maxX;
      z = inner.minZ + (dist - e1);
    } else if (dist <= e3) {
      x = inner.maxX - (dist - e2);
      z = inner.maxZ;
    } else {
      x = inner.minX;
      z = inner.maxZ - (dist - e3);
    }
    return { ...item, x, z };
  });
}

function layoutCluster(items: FurnitureItem[], bounds: XZBounds): FurnitureItem[] {
  const inner = innerRect(bounds);
  const cx = (inner.minX + inner.maxX) / 2;
  const cz = (inner.minZ + inner.maxZ) / 2;
  const n = items.length;
  if (n === 0) return items;
  const ring = 0.45;
  return items.map((item, i) => {
    const angle = (i / Math.max(n, 1)) * Math.PI * 2;
    const r = ring * Math.sqrt(i + 1);
    return { ...item, x: cx + Math.cos(angle) * r * 0.5, z: cz + Math.sin(angle) * r * 0.5 };
  });
}

/**
 * Applies a named layout template inside the given XZ bounds.
 * Unknown ids fall back to a grid arrangement.
 */
export function applyTemplate(
  templateId: string,
  furniture: readonly FurnitureItem[],
  bounds: XZBounds,
): FurnitureItem[] {
  const items = furniture.map((f) => ({ ...f }));
  switch (templateId) {
    case "grid":
      return layoutGrid(items, bounds);
    case "line":
    case "row":
      return layoutLine(items, bounds);
    case "perimeter":
    case "edges":
      return layoutPerimeter(items, bounds);
    case "cluster":
    case "center":
      return layoutCluster(items, bounds);
    default:
      return layoutGrid(items, bounds);
  }
}
