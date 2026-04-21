import type { RoomMeta } from "@/lib/store/types";

export interface XZBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function boundsFromRoomMeta(roomMeta: RoomMeta | null): XZBounds | null {
  if (!roomMeta) return null;
  return {
    minX: roomMeta.minX,
    maxX: roomMeta.maxX,
    minZ: roomMeta.minZ,
    maxZ: roomMeta.maxZ,
  };
}
