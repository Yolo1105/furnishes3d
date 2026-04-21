"use client";

// Planner-only UI flags + requirements. Kept in a SEPARATE Zustand store
// so we never have to modify the main store's ui-flags-slice. Both
// stores are module-level singletons; they coexist without interference.

import { create } from "zustand";
import {
  createRequirementsSlice,
  type RequirementsSlice,
} from "./requirements-slice";
import {
  createArrangementsSlice,
  type ArrangementsSlice,
} from "./arrangements-slice";

export interface PlannerUiState {
  // Top-bar visualization toggles
  showDimensions: boolean;
  showClearance: boolean;
  showWalkability: boolean;
  setShowDimensions: (v: boolean) => void;
  setShowClearance: (v: boolean) => void;
  setShowWalkability: (v: boolean) => void;
  toggleDimensions: () => void;
  toggleClearance: () => void;
  toggleWalkability: () => void;
}

export type PlannerStoreState = PlannerUiState &
  RequirementsSlice &
  ArrangementsSlice;

export const usePlannerStore = create<PlannerStoreState>((set) => ({
  // UI flags
  showDimensions: false,
  showClearance: false,
  showWalkability: false,
  setShowDimensions: (v) => set({ showDimensions: v }),
  setShowClearance: (v) => set({ showClearance: v }),
  setShowWalkability: (v) => set({ showWalkability: v }),
  toggleDimensions: () => set((s) => ({ showDimensions: !s.showDimensions })),
  toggleClearance: () => set((s) => ({ showClearance: !s.showClearance })),
  toggleWalkability: () =>
    set((s) => ({ showWalkability: !s.showWalkability })),

  // Requirements
  ...createRequirementsSlice(set),

  // Arrangements
  ...createArrangementsSlice(set),
}));
