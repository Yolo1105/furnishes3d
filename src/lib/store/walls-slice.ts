import type { WallSegment } from "./types";
import type { StoreState } from "./use-store";

export interface WallsSlice {
  /** Wall segments — populated by cross-section extraction at runtime.
   *  Named `userWalls` for compatibility with old code (pathfinding,
   *  walkability, placement, FloorPlan2D all reference this field). */
  userWalls: WallSegment[];
  setUserWalls: (w: WallSegment[]) => void;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

export const createWallsSlice = (set: Set, _get: Get): WallsSlice => ({
  userWalls: [],
  setUserWalls: (w) => set({ userWalls: w }),
});
