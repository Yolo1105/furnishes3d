import type { Room, RoomMeta } from "./types";
import type { StoreState } from "./use-store";

export interface RoomsSlice {
  rooms: Room[];
  activeRoomId: string | null;
  roomMeta: RoomMeta | null;
  setRoomMeta: (m: RoomMeta | null) => void;
}

type Set = (p: Partial<StoreState> | ((s: StoreState) => Partial<StoreState>)) => void;
type Get = () => StoreState;

export const createRoomsSlice = (set: Set, _get: Get): RoomsSlice => ({
  rooms: [],
  activeRoomId: null,
  roomMeta: null,
  setRoomMeta: (m) => set({ roomMeta: m }),
});
