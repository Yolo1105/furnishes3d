import type { StoreState } from "./use-store";
import { INITIAL_PROJECT_NAME } from "./initial-state";

export interface ProjectsSlice {
  currentProjectId: string | null;
  currentProjectName: string;
  currentProjectCreatedAt: number | null;
  setCurrentProjectId: (id: string | null) => void;
  setCurrentProject: (id: string | null, name: string, createdAt: number | null) => void;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

export const createProjectsSlice = (set: Set, _get: Get): ProjectsSlice => ({
  currentProjectId: null,
  currentProjectName: INITIAL_PROJECT_NAME,
  currentProjectCreatedAt: null,
  setCurrentProjectId: (id) => set({ currentProjectId: id }),
  setCurrentProject: (id, name, createdAt) =>
    set({ currentProjectId: id, currentProjectName: name, currentProjectCreatedAt: createdAt }),
});
