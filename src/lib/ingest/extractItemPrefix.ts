import { FURNITURE_PREFIXES, EXCLUDE_ITEMS } from "@/lib/constants";
import type { FurnitureShape } from "@/lib/store/types";

/** Check if a mesh name belongs to a furniture layer. */
export function isFurnitureName(name: string): boolean {
  return FURNITURE_PREFIXES.some((p) => name.startsWith(p));
}

/** Check if an item prefix is in the exclude list. */
export function isExcludedItem(prefix: string): boolean {
  return EXCLUDE_ITEMS.some((ex) => prefix === ex || prefix.startsWith(ex + "_"));
}

/**
 * Extract the item prefix from a mesh name.
 *
 * Mesh names follow: {layer}_{ItemName}_{layer}_{MaterialName}_{index}
 * Examples:
 *   "4_TV_4_TV Black+Logo Samsung_0"        → "4_TV"
 *   "4_Lamp_Pedestal_4_Metal_Black_Glossy_0" → "4_Lamp_Pedestal"
 *   "4_Kitchen_Freezer_4_Metal_Stainless_0"  → "4_Kitchen_Freezer"
 *   "4_Bathroom_Trash Can_4_Metal_Chrome_0"  → "4_Bathroom_Trash Can"
 *
 * Strategy: find the layer digit from the start, then find "_{layer}_"
 * after the initial prefix. Everything before it is the item name.
 */
export function extractItemPrefix(meshName: string): string {
  const layerMatch = meshName.match(/^(\d+)_/);
  if (!layerMatch) return meshName;
  const layer = layerMatch[1];
  const separator = `_${layer}_`;
  const searchStart = layerMatch[0].length;
  const idx = meshName.indexOf(separator, searchStart);
  if (idx > 0) return meshName.substring(0, idx);
  // Fallback: strip trailing _digit
  const trailMatch = meshName.match(/^(.+?)_\d+$/);
  if (trailMatch) return trailMatch[1];
  return meshName;
}

/** Turn "4_Lamp_Pedestal" into "Lamp Pedestal". */
export function makeLabel(prefix: string): string {
  let s = prefix.replace(/^\d+_/, "");
  s = s.replace(/_/g, " ");
  return s.trim() || prefix;
}

/** Classify item shape from name and dimensions. */
export function classifyShape(
  prefix: string,
  width: number,
  depth: number,
): FurnitureShape {
  const name = prefix.toLowerCase();

  if (
    name.includes("lamp") || name.includes("abajour") ||
    name.includes("vegetation") || name.includes("palm") ||
    name.includes("plant") || name.includes("trash") ||
    name.includes("vase") || name.includes("clock")
  ) return "circle";

  if (
    name.includes("picture") || name.includes("mirror") ||
    name.includes("tv") || name.includes("frame")
  ) return "thin-rect";

  if (name.includes("sofa") || name.includes("couch")) return "l-shape";

  const aspect = Math.max(width, depth) / Math.max(Math.min(width, depth), 0.01);
  if (aspect > 4 && Math.min(width, depth) < 0.15) return "thin-rect";
  if (Math.abs(width - depth) < 0.1 && width < 0.4) return "circle";

  return "rect";
}
