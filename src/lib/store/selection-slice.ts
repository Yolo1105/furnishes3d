import type { InteractionState } from "./types";
import type { StoreState } from "./use-store";

export interface SelectionSlice {
  selectedId: string | null;
  hoveredId: string | null;
  interactionState: InteractionState;
  selectItem: (id: string | null) => void;
  setHoveredId: (id: string | null) => void;
  setInteractionState: (s: InteractionState) => void;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

export const createSelectionSlice = (set: Set, get: Get): SelectionSlice => ({
  selectedId: null,
  hoveredId: null,
  interactionState: "idle",
  selectItem: (id) => {
    const prev = get().selectedId;
    set({ selectedId: prev === id ? null : id, interactionState: id ? "selected" : "idle" });
  },
  setHoveredId: (id) => set({ hoveredId: id }),
  setInteractionState: (s) => set({ interactionState: s }),
});
