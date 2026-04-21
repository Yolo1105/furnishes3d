import type { FurnitureItem, Opening } from "./types";
import type { StoreState } from "./use-store";
import { MAX_UNDO_DEPTH as MAX_UNDO } from "@/lib/constants";

interface HistorySnapshot {
  furniture: FurnitureItem[];
  openings: Opening[];
}

export interface HistorySlice {
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];
  pushSnapshot: () => void;
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

/** Fix #1: After restoring a snapshot, sync every wrapper's 3D transform
 *  to match the restored store values. Without this, undo changes the
 *  store positions but leaves the 3D meshes at their pre-undo locations. */
function syncAllWrappers(items: FurnitureItem[]) {
  for (const f of items) {
    if (!f.wrapperGroup) continue;
    f.wrapperGroup.position.set(f.x, f.y, f.z);
    f.wrapperGroup.rotation.y = (f.rotation * Math.PI) / 180;
    f.wrapperGroup.visible = f.visible && !f.isHidden;
  }
}

export const createHistorySlice = (set: Set, get: Get): HistorySlice => ({
  undoStack: [],
  redoStack: [],

  pushSnapshot: () => {
    const { furniture, openings } = get();
    set((s) => {
      const snap: HistorySnapshot = {
        furniture: furniture.map((f) => ({ ...f })),
        openings: openings.map((o) => ({ ...o })),
      };
      const next = [...s.undoStack, snap];
      if (next.length > MAX_UNDO) next.shift();
      return { undoStack: next, redoStack: [] };
    });
  },

  undo: () => {
    const { undoStack, furniture, openings } = get();
    const snap = undoStack[undoStack.length - 1];
    if (!snap) return;
    // Save current state to redo stack
    const redoSnap: HistorySnapshot = {
      furniture: furniture.map((f) => ({ ...f })),
      openings: openings.map((o) => ({ ...o })),
    };
    set((s) => ({
      furniture: snap.furniture,
      openings: snap.openings,
      undoStack: s.undoStack.slice(0, -1),
      redoStack: [...s.redoStack, redoSnap],
      selectedId: null,
    }));
    // Sync 3D wrappers to restored positions
    syncAllWrappers(snap.furniture);
  },

  redo: () => {
    const { redoStack, furniture, openings } = get();
    const snap = redoStack[redoStack.length - 1];
    if (!snap) return;
    const undoSnap: HistorySnapshot = {
      furniture: furniture.map((f) => ({ ...f })),
      openings: openings.map((o) => ({ ...o })),
    };
    set((s) => ({
      furniture: snap.furniture,
      openings: snap.openings,
      redoStack: s.redoStack.slice(0, -1),
      undoStack: [...s.undoStack, undoSnap],
      selectedId: null,
    }));
    syncAllWrappers(snap.furniture);
  },

  canUndo: () => get().undoStack.length > 0,
  canRedo: () => get().redoStack.length > 0,
});
