import type { ApartmentSummary } from "./types";
import type { StoreState } from "./use-store";

export interface ApartmentsSlice {
  apartments: ApartmentSummary[];
  activeApartmentId: string | null;
  setApartments: (list: ApartmentSummary[]) => void;
  setActiveApartmentId: (id: string | null) => void;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

export const createApartmentsSlice = (set: Set, _get: Get): ApartmentsSlice => ({
  apartments: [],
  activeApartmentId: null,
  setApartments: (list) => set({ apartments: list }),
  setActiveApartmentId: (id) => set({ activeApartmentId: id }),
});
