"use client";

import { useThree } from "@react-three/fiber";
import { useLayoutEffect, useRef } from "react";
import { useStore } from "@/lib/store";
import { EYE_HEIGHT } from "@/lib/constants";

export function FrameRoomCamera() {
  const cameraMode = useStore((s) => s.cameraMode);
  const roomMeta = useStore((s) => s.roomMeta);
  const tourActive = useStore((s) => s.tourActive);
  const camera = useThree((s) => s.camera);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const lastBoundsKeyRef = useRef("");
  const orbitDidFrameRef = useRef(false);
  const walkDidPlaceRef = useRef(false);

  const boundsKey = roomMeta
    ? [roomMeta.minX, roomMeta.maxX, roomMeta.minZ, roomMeta.maxZ]
        .map((n) => Number(n.toPrecision(8)))
        .join("|")
    : "";

  useLayoutEffect(() => {
    if (tourActive || !roomMeta) return;
    const cam = cameraRef.current;

    if (boundsKey !== lastBoundsKeyRef.current) {
      lastBoundsKeyRef.current = boundsKey;
      orbitDidFrameRef.current = false;
      walkDidPlaceRef.current = false;
    }

    if (cameraMode !== "orbit") orbitDidFrameRef.current = false;
    if (cameraMode !== "walk") walkDidPlaceRef.current = false;

    if (cameraMode === "orbit") {
      if (orbitDidFrameRef.current) return;
      orbitDidFrameRef.current = true;
      const size = Math.max(roomMeta.width, roomMeta.depth);
      const cx = (roomMeta.minX + roomMeta.maxX) / 2;
      const cz = (roomMeta.minZ + roomMeta.maxZ) / 2;
      cam.position.set(cx + size * 0.8, size * 0.7, cz + size * 0.8);
      cam.lookAt(cx, 1, cz);
      return;
    }

    if (cameraMode === "walk") {
      if (walkDidPlaceRef.current) return;
      walkDidPlaceRef.current = true;
      const cx = (roomMeta.minX + roomMeta.maxX) / 2;
      const cz = (roomMeta.minZ + roomMeta.maxZ) / 2;
      const target = useStore.getState().walkTeleportTarget;
      const px = target?.x ?? cx;
      const pz = target?.z ?? cz;
      cam.position.set(px, EYE_HEIGHT, pz);
      const dx = cx - px;
      const dz = cz - pz;
      if (Math.hypot(dx, dz) > 0.2) {
        cam.lookAt(cx, EYE_HEIGHT, cz);
      } else {
        const facingX = roomMeta.width >= roomMeta.depth;
        cam.lookAt(
          facingX ? roomMeta.maxX : cx,
          EYE_HEIGHT,
          facingX ? cz : roomMeta.maxZ,
        );
      }
      const st = useStore.getState();
      if (st.walkTeleportTarget != null) st.setWalkTeleportTarget(null);
    }
  }, [boundsKey, cameraMode, tourActive]);

  return null;
}
