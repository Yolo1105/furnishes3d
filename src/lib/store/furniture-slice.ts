import type { FurnitureItem } from "./types";
import type { StoreState } from "./use-store";
import { findOverlappingIds } from "@/lib/collision/overlap";

/** Only create a new Set if the overlapping IDs actually changed.
 *  This prevents cascading re-renders when furniture moves but
 *  overlap status stays the same. */
function stableOverlap(prev: Set<string>, items: FurnitureItem[]): Set<string> {
  const next = findOverlappingIds(items);
  if (next.size !== prev.size) return next;
  for (const id of next) { if (!prev.has(id)) return next; }
  return prev; // same contents → same reference → no re-render
}

export interface FurnitureSlice {
  furniture: FurnitureItem[];
  /** Set of item IDs currently overlapping another item. */
  overlappingIds: Set<string>;
  setFurniture: (items: FurnitureItem[]) => void;
  resetLayout: () => void;
  randomizeLayout: () => void;
  originalLayout: Array<{ id: string; x: number; z: number; rotation: 0 | 90 | 180 | 270 }>;
  addFurniture: (item: FurnitureItem) => void;
  updateFurniture: (id: string, patch: Partial<FurnitureItem>) => void;
  /** Fast path for drag: moves wrapper directly, mutates item in-place.
   *  Avoids creating new array → no full React re-render of sidebars. */
  dragItemPosition: (id: string, x: number, z: number) => void;
  /** Call on drag end to commit the mutated position into a fresh array
   *  so React picks up the final position for sidebar display. */
  commitDrag: (id: string) => void;
  removeFurniture: (id: string) => void;
  restoreFurniture: (id: string) => void;
  duplicateFurniture: (id: string) => void;
  clearAllFurniture: () => void;
  applyLayoutTemplate: (templateId: string) => void;
}

type StoreSet = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

/** Sync a wrapper group's 3D transform to match the store item's values.
 *  Does NOT call updateMatrixWorld — Three.js handles that before render. */
function syncWrapper(item: FurnitureItem) {
  if (!item.wrapperGroup) return;
  item.wrapperGroup.position.set(item.x, item.y, item.z);
  item.wrapperGroup.rotation.y = (item.rotation * Math.PI) / 180;
  item.wrapperGroup.visible = item.visible && !item.isHidden;
}

export const createFurnitureSlice = (set: StoreSet, get: Get): FurnitureSlice => ({
  furniture: [],
  overlappingIds: new Set<string>(),
  originalLayout: [],

  setFurniture: (items) => set({
    furniture: items,
    originalLayout: items.map((f) => ({ id: f.id, x: f.x, z: f.z, rotation: f.rotation })),
    overlappingIds: stableOverlap(get().overlappingIds, items),
  }),

  resetLayout: () => {
    const { originalLayout, furniture } = get();
    if (!originalLayout || originalLayout.length === 0) return;
    get().pushSnapshot();
    const byId = new Map(originalLayout.map((o) => [o.id, o]));
    const next = furniture.map((f) => {
      const o = byId.get(f.id);
      if (!o) return f;
      const updated = { ...f, x: o.x, z: o.z, rotation: o.rotation };
      syncWrapper(updated);
      return updated;
    });
    set({ furniture: next, overlappingIds: stableOverlap(get().overlappingIds, next) });
  },

  randomizeLayout: () => {
    const { furniture } = get();
    if (furniture.length === 0) return;
    get().pushSnapshot();
    // Lazy import to avoid circular dependency at store creation time
    import("@/lib/placement").then(({ constraintAwareShuffle, boundsFromFurniture, classifyWalls }) => {
      const { furniture: f, userWalls, openings } = get();
      const bounds = boundsFromFurniture(f);
      const walls = classifyWalls(userWalls, openings);
      const next = constraintAwareShuffle(f, { bounds, walls, maxAttempts: 80 });
      next.forEach(syncWrapper);
      set({ furniture: next, overlappingIds: stableOverlap(get().overlappingIds, next) });
    }).catch(() => {});
  },

  applyLayoutTemplate: (templateId) => {
    const { furniture } = get();
    if (furniture.length === 0) return;
    get().pushSnapshot();
    import("@/lib/placement").then(({ boundsFromFurniture }) => {
      import("@/lib/templates").then(({ applyTemplate }) => {
        const bounds = boundsFromFurniture(get().furniture);
        const next = applyTemplate(templateId, get().furniture, bounds);
        next.forEach(syncWrapper);
        set({ furniture: next, overlappingIds: stableOverlap(get().overlappingIds, next) });
      });
    }).catch(() => {});
  },

  addFurniture: (item) => {
    get().pushSnapshot();
    set((s) => ({ furniture: [...s.furniture, item] }));
  },

  // Fix #2: sync wrapper when position/rotation/visible changes
  // Fix #6: simplified — no unnecessary change detection loop
  updateFurniture: (id, patch) => {
    set((s) => {
      const idx = s.furniture.findIndex((f) => f.id === id);
      if (idx < 0) return s;
      const updated = { ...s.furniture[idx], ...patch };
      syncWrapper(updated);
      const next = [...s.furniture];
      next[idx] = updated;
      return { furniture: next, overlappingIds: stableOverlap(get().overlappingIds, next) };
    });
  },

  // Fast drag path: mutate in-place + move wrapper. No new array = no re-render.
  dragItemPosition: (id, x, z) => {
    const { furniture } = get();
    const item = furniture.find((f) => f.id === id);
    if (!item) return;
    // Mutate in-place (intentional — avoids 60 array allocations/sec during drag)
    (item as any).x = x;
    (item as any).z = z;
    // Move wrapper directly
    if (item.wrapperGroup) {
      item.wrapperGroup.position.x = x;
      item.wrapperGroup.position.z = z;
    }
  },

  // On drag end: create fresh array so React sees the final position
  commitDrag: (id) => {
    set((s) => {
      const next = s.furniture.map((f) => (f.id === id ? { ...f } : f));
      return { furniture: next, overlappingIds: stableOverlap(get().overlappingIds, next) };
    });
  },

  removeFurniture: (id) => {
    const item = get().furniture.find((f) => f.id === id);
    if (!item) return;
    get().pushSnapshot();
    // GLB-origin items get soft-deleted (isHidden=true).
    // Catalog items are truly deleted.
    const isGlbOrigin = !item.catalogAssetId;
    if (isGlbOrigin) {
      if (item.wrapperGroup) item.wrapperGroup.visible = false;
      set((s) => ({
        furniture: s.furniture.map((f) =>
          f.id === id ? { ...f, isHidden: true } : f,
        ),
        selectedId: s.selectedId === id ? null : s.selectedId,
      }));
    } else {
      if (item.wrapperGroup?.parent) {
        item.wrapperGroup.parent.remove(item.wrapperGroup);
      }
      set((s) => ({
        furniture: s.furniture.filter((f) => f.id !== id),
        selectedId: s.selectedId === id ? null : s.selectedId,
      }));
    }
  },

  restoreFurniture: (id) => {
    const item = get().furniture.find((f) => f.id === id);
    if (!item) return;
    get().pushSnapshot();
    if (item.wrapperGroup) item.wrapperGroup.visible = item.visible;
    set((s) => ({
      furniture: s.furniture.map((f) =>
        f.id === id ? { ...f, isHidden: false } : f,
      ),
    }));
  },

  duplicateFurniture: (id) => {
    const item = get().furniture.find((f) => f.id === id);
    if (!item) return;
    get().pushSnapshot();
    let clonedWrapper: typeof item.wrapperGroup = undefined;
    if (item.wrapperGroup && typeof window !== "undefined") {
      const src = item.wrapperGroup as unknown as { clone: (recursive: boolean) => any; parent: any };
      const cloned = src.clone(true);
      cloned.position.set(item.x + 0.3, item.y ?? 0, item.z + 0.3);
      if (src.parent) src.parent.add(cloned);
      clonedWrapper = cloned;
    }
    const clone: FurnitureItem = {
      ...item,
      id: `${item.id}_copy_${Date.now()}`,
      x: item.x + 0.3,
      z: item.z + 0.3,
      wrapperGroup: clonedWrapper,
    };
    set((s) => ({ furniture: [...s.furniture, clone] }));
  },

  clearAllFurniture: () => {
    get().pushSnapshot();
    set({ furniture: [] });
  },
});
