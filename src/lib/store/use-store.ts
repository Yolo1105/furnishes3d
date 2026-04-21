"use client";

import { create } from "zustand";

import { createApartmentsSlice, type ApartmentsSlice } from "./apartments-slice";
import { createRoomsSlice, type RoomsSlice } from "./rooms-slice";
import { createProjectsSlice, type ProjectsSlice } from "./projects-slice";
import { createFurnitureSlice, type FurnitureSlice } from "./furniture-slice";
import { createOpeningsSlice, type OpeningsSlice } from "./openings-slice";
import { createWallsSlice, type WallsSlice } from "./walls-slice";
import { createSelectionSlice, type SelectionSlice } from "./selection-slice";
import { createHistorySlice, type HistorySlice } from "./history-slice";
import { createUiFlagsSlice, type UiFlagsSlice } from "./ui-flags-slice";
import { createTourSlice, type TourSlice } from "./tour-slice";
import { createAiSlice, type AiSlice } from "./ai-slice";
import { createGenerationSlice, type GenerationSlice } from "./generation-slice";

export type StoreState =
  & ApartmentsSlice
  & RoomsSlice
  & ProjectsSlice
  & FurnitureSlice
  & OpeningsSlice
  & WallsSlice
  & SelectionSlice
  & HistorySlice
  & UiFlagsSlice
  & TourSlice
  & AiSlice
  & GenerationSlice;

export const useStore = create<StoreState>((set, get) => ({
  ...createApartmentsSlice(set, get),
  ...createRoomsSlice(set, get),
  ...createProjectsSlice(set, get),
  ...createFurnitureSlice(set, get),
  ...createOpeningsSlice(set, get),
  ...createWallsSlice(set, get),
  ...createSelectionSlice(set, get),
  ...createHistorySlice(set, get),
  ...createUiFlagsSlice(set, get),
  ...createTourSlice(set, get),
  ...createAiSlice(set, get),
  ...createGenerationSlice(set, get),
}));
