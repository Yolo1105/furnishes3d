// Starter kits — named bundles of furniture placed in one click.
//
// Kits use a CATEGORY-SLOT matching approach rather than hard-coded
// catalog item IDs, so they work with whatever catalog the user has
// loaded in /public/catalog/index.json. Each slot declares which
// categories (and optionally which label patterns) satisfy it. At
// placement time we look up real catalog items that match.
//
// If the user's catalog is missing items for some slots, the kit
// places as many as it can and tells the user which were skipped.

import { toast } from "sonner";
import { useStore } from "@/lib/store";
import {
  loadCatalog,
  spawnFromCatalog,
  findDropPosition,
  type CatalogItem,
} from "@/lib/catalog/catalogLoader";

// ─── Types ─────────────────────────────────────────────────────────────

export interface KitSlot {
  /** User-facing hint, e.g. "a queen bed". Shown in "Preview". */
  hint: string;
  /** Any of these category substrings (case-insensitive, both directions)
   *  makes an item a candidate for this slot. */
  categories: string[];
  /** Optional regex list further narrowing by label. An item passes if
   *  any pattern matches the label, OR if no patterns are specified. */
  labelPatterns?: RegExp[];
  /** When multiple items satisfy a slot, this breaks the tie. */
  sizePreference?: "largest" | "smallest" | "any";
}

export interface Kit {
  id: string;
  name: string;
  description: string;
  slots: KitSlot[];
  /** Displayed "est. $X – $Y" — purely indicative, actual value comes
   *  from the live pricing of whatever spawns. */
  priceMin: number;
  priceMax: number;
}

// ─── Kit catalog ───────────────────────────────────────────────────────

export const KITS: Kit[] = [
  {
    id: "modern-calm-starter",
    name: "Modern Calm Starter",
    description: "Balanced bedroom set with storage, workspace, and warm light.",
    priceMin: 2400,
    priceMax: 3200,
    slots: [
      {
        hint: "a queen bed",
        categories: ["bed"],
        labelPatterns: [/^(?!.*side).*bed/i, /^bed$/i],
        sizePreference: "largest",
      },
      {
        hint: "a nightstand",
        categories: ["nightstand", "side table", "bedside"],
        sizePreference: "smallest",
      },
      { hint: "a wardrobe", categories: ["wardrobe", "closet", "dresser"] },
      {
        hint: "a compact desk",
        categories: ["desk", "table"],
        labelPatterns: [/desk/i],
        sizePreference: "smallest",
      },
      {
        hint: "a desk chair",
        categories: ["chair", "stool"],
        labelPatterns: [/chair|stool/i],
      },
      {
        hint: "a floor lamp",
        categories: ["lamp", "light"],
      },
      { hint: "an area rug", categories: ["rug", "carpet"] },
    ],
  },
  {
    id: "small-space-essential",
    name: "Small Space Essential",
    description: "Minimal kit for studios — just the essentials, nothing extra.",
    priceMin: 1800,
    priceMax: 2400,
    slots: [
      {
        hint: "a bed",
        categories: ["bed"],
        sizePreference: "smallest",
      },
      { hint: "a wardrobe", categories: ["wardrobe", "closet"] },
      {
        hint: "a small desk",
        categories: ["desk", "table"],
        labelPatterns: [/desk/i],
        sizePreference: "smallest",
      },
      { hint: "a chair", categories: ["chair"] },
      { hint: "a floor lamp", categories: ["lamp", "light"] },
    ],
  },
  {
    id: "cozy-reset",
    name: "Cozy Reset",
    description: "Warm living-room vibe with seating, rug, and soft light.",
    priceMin: 2800,
    priceMax: 3600,
    slots: [
      {
        hint: "a sofa",
        categories: ["sofa", "couch", "sectional"],
        sizePreference: "largest",
      },
      {
        hint: "a coffee table",
        categories: ["table", "coffee"],
        labelPatterns: [/coffee|center/i],
        sizePreference: "smallest",
      },
      { hint: "an area rug", categories: ["rug", "carpet"] },
      { hint: "a floor lamp", categories: ["lamp", "light"] },
      { hint: "a bookshelf", categories: ["shelf", "bookshelf", "bookcase"] },
      {
        hint: "an armchair",
        categories: ["chair", "armchair"],
        labelPatterns: [/chair|arm/i],
      },
      { hint: "a plant", categories: ["plant", "pot", "vegetation"] },
    ],
  },
  {
    id: "focus-work-zone",
    name: "Focus Work Zone",
    description: "Dedicated desk setup for working from home.",
    priceMin: 2200,
    priceMax: 2900,
    slots: [
      {
        hint: "a spacious desk",
        categories: ["desk", "table"],
        labelPatterns: [/desk/i],
        sizePreference: "largest",
      },
      {
        hint: "a desk chair",
        categories: ["chair"],
        sizePreference: "any",
      },
      { hint: "a bookshelf", categories: ["shelf", "bookshelf", "bookcase"] },
      {
        hint: "a desk lamp",
        categories: ["lamp", "light"],
        sizePreference: "smallest",
      },
      { hint: "a plant", categories: ["plant", "pot", "vegetation"] },
    ],
  },
];

// ─── Matching ──────────────────────────────────────────────────────────

function matchesCategory(item: CatalogItem, cats: string[]): boolean {
  const itemCat = (item.category || "").toLowerCase();
  const itemLabel = (item.label || "").toLowerCase();
  return cats.some((c) => {
    const needle = c.toLowerCase();
    // Match both "cat contains needle" and "needle contains cat"
    if (itemCat.includes(needle) || needle.includes(itemCat)) return true;
    // Fall back to label substring so items with sparse category metadata
    // still get matched (common in user-authored catalogs).
    if (itemLabel.includes(needle)) return true;
    return false;
  });
}

function matchesLabel(item: CatalogItem, patterns?: RegExp[]): boolean {
  if (!patterns || patterns.length === 0) return true;
  return patterns.some((p) => p.test(item.label || ""));
}

function itemVolume(i: CatalogItem): number {
  return Math.max(0.001, i.width * i.depth * (i.height || 1));
}

export function findSlotMatch(
  items: CatalogItem[],
  slot: KitSlot,
  excludeIds: Set<string>
): CatalogItem | null {
  const candidates = items.filter(
    (i) =>
      !excludeIds.has(i.id) &&
      matchesCategory(i, slot.categories) &&
      matchesLabel(i, slot.labelPatterns)
  );
  if (candidates.length === 0) return null;
  if (slot.sizePreference === "largest") {
    return [...candidates].sort((a, b) => itemVolume(b) - itemVolume(a))[0];
  }
  if (slot.sizePreference === "smallest") {
    return [...candidates].sort((a, b) => itemVolume(a) - itemVolume(b))[0];
  }
  // "any" or undefined — first match (catalog order). Deterministic.
  return candidates[0];
}

// ─── Placement ─────────────────────────────────────────────────────────

export interface KitPlacementResult {
  kitName: string;
  placed: number;
  attempted: number;
  missing: string[];
}

/** Place every slot of the kit into the room. Uses a single history
 *  snapshot so Undo reverts the whole kit in one step. Graceful about
 *  catalog gaps: reports what couldn't be placed. */
export async function placeKit(kit: Kit): Promise<KitPlacementResult> {
  const snapshot = useStore.getState();
  if (!snapshot.apartmentRoot) {
    toast.error("Scene not ready");
    return {
      kitName: kit.name,
      placed: 0,
      attempted: kit.slots.length,
      missing: kit.slots.map((s) => s.hint),
    };
  }
  if (!snapshot.roomMeta) {
    toast.error("Room bounds not ready");
    return {
      kitName: kit.name,
      placed: 0,
      attempted: kit.slots.length,
      missing: kit.slots.map((s) => s.hint),
    };
  }

  let catalog;
  try {
    catalog = await loadCatalog();
  } catch {
    toast.error("Could not load catalog");
    return {
      kitName: kit.name,
      placed: 0,
      attempted: kit.slots.length,
      missing: kit.slots.map((s) => s.hint),
    };
  }

  const cx = (snapshot.roomMeta.minX + snapshot.roomMeta.maxX) / 2;
  const cz = (snapshot.roomMeta.minZ + snapshot.roomMeta.maxZ) / 2;

  // One history entry for the whole kit. Undo reverts all placements.
  useStore.getState().pushSnapshot();

  const usedIds = new Set<string>();
  const missing: string[] = [];
  let placed = 0;

  for (const slot of kit.slots) {
    const entry = findSlotMatch(catalog.items, slot, usedIds);
    if (!entry) {
      missing.push(slot.hint);
      continue;
    }
    usedIds.add(entry.id);

    // Refresh furniture each iteration so newly placed items are
    // considered when computing drop position for later items.
    const current = useStore.getState();
    if (!current.apartmentRoot) break;
    const pos = findDropPosition(
      { x: cx, z: cz },
      entry.width,
      entry.depth,
      current.furniture
    );
    const item = spawnFromCatalog(
      entry,
      current.apartmentRoot,
      current.apartmentRoot,
      pos
    );
    if (!item) {
      missing.push(slot.hint);
      continue;
    }
    useStore.getState().addFurniture(item);
    placed++;
  }

  if (placed === 0) {
    toast.error(`${kit.name}: no matching items in your catalog`);
  } else if (missing.length > 0) {
    toast.success(
      `${kit.name}: placed ${placed}/${kit.slots.length} (skipped ${missing.length})`
    );
  } else {
    toast.success(`${kit.name}: placed all ${placed} items`);
  }

  return {
    kitName: kit.name,
    placed,
    attempted: kit.slots.length,
    missing,
  };
}
