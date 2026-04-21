import type { Opening } from "./types";
import type { StoreState } from "./use-store";

export interface OpeningsSlice {
  openings: Opening[];
  setOpenings: (o: Opening[]) => void;
  addOpening: (o: Opening) => void;
  updateOpening: (id: string, patch: Partial<Opening>) => void;
  removeOpening: (id: string) => void;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

export const createOpeningsSlice = (set: Set, _get: Get): OpeningsSlice => ({
  openings: [],
  setOpenings: (o) => set({ openings: o }),
  addOpening: (o) => set((s) => ({ openings: [...s.openings, o] })),
  updateOpening: (id, patch) =>
    set((s) => ({ openings: s.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)) })),
  removeOpening: (id) => set((s) => ({ openings: s.openings.filter((o) => o.id !== id) })),
});
