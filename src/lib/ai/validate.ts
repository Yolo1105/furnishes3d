// Server-side-trust-but-verify for AI actions. Before applying, we check:
//   - the referenced item id exists in current store state
//   - positions aren't absurdly far from the apartment (> 50m)
//   - duplicate source exists
// Invalid actions are dropped and logged; the rest apply.

import type { AIAction } from "./schema";
import type { FurnitureItem } from "@/lib/store/types";

const MAX_COORD = 50;

export interface ValidationResult {
  valid: AIAction[];
  rejected: Array<{ action: AIAction; reason: string }>;
}

export function validateActions(
  actions: AIAction[],
  items: readonly FurnitureItem[]
): ValidationResult {
  const byId = new Map(items.map((f) => [f.id, f]));
  const valid: AIAction[] = [];
  const rejected: Array<{ action: AIAction; reason: string }> = [];

  for (const a of actions) {
    if (a.type !== "duplicate" && a.type !== "delete" && a.type !== "setVisibility") {
      // move, rotate — must reference an existing item
      if (!byId.has(a.id)) {
        rejected.push({ action: a, reason: `Unknown item id: ${a.id}` });
        continue;
      }
    }
    if (a.type === "move") {
      if (Math.abs(a.x) > MAX_COORD || Math.abs(a.z) > MAX_COORD) {
        rejected.push({ action: a, reason: `Position out of bounds: (${a.x}, ${a.z})` });
        continue;
      }
    }
    if (a.type === "delete" || a.type === "duplicate" || a.type === "setVisibility") {
      if (!byId.has(a.id)) {
        rejected.push({ action: a, reason: `Unknown item id: ${a.id}` });
        continue;
      }
    }
    valid.push(a);
  }
  return { valid, rejected };
}

/** Build a compact context payload describing current scene state to the
 * AI. Each item = ~30 tokens; 65 items ~= 2k tokens. Well within budget. */
export function buildSceneContext(
  items: readonly FurnitureItem[],
  selectedId: string | null,
  roomMeta?: { minX: number; maxX: number; minZ: number; maxZ: number } | null,
): string {
  const lines = items.map((f) =>
    `${f.id}: label="${f.label}" shape=${f.shape} pos=(${f.x.toFixed(1)},${f.z.toFixed(1)}) size=${f.width.toFixed(1)}x${f.depth.toFixed(1)}m rot=${f.rotation}° ${f.visible ? "" : "hidden"}`
  );
  const selected = selectedId ? `Currently selected: ${selectedId}` : "No item selected.";
  const bounds = roomMeta
    ? `\nRoom bounds: X=[${roomMeta.minX.toFixed(1)}, ${roomMeta.maxX.toFixed(1)}] Z=[${roomMeta.minZ.toFixed(1)}, ${roomMeta.maxZ.toFixed(1)}]\n  "left wall" = minX (${roomMeta.minX.toFixed(1)}), "right wall" = maxX (${roomMeta.maxX.toFixed(1)})\n  "back wall" = minZ (${roomMeta.minZ.toFixed(1)}), "front wall" = maxZ (${roomMeta.maxZ.toFixed(1)})`
    : "";
  return `${selected}${bounds}\n\nItems (${items.length}):\n${lines.join("\n")}`;
}
