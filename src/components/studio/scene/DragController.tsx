/**
 * DragController — attaches to the currently-selected piece and lets the
 * user drag it along the floor plane. Wall-aware clamping keeps pieces
 * inside the room.
 *
 * Design notes:
 *   - Only one piece is draggable at a time (the selected one). Keeps
 *     render cheap — no DragControls listeners on unselected meshes.
 *   - Drag plane = floor (z = piece.position.z). We project the pointer
 *     ray onto that plane and update the piece's (x, y).
 *   - Collision with walls: clamp to the room AABB minus half the piece's
 *     plan footprint. Collision with other pieces is NOT enforced here
 *     (cheap to add later; v2's solver does it on refine calls).
 *   - We commit to the store only on pointer-up — dragging just updates
 *     the local ref, so React doesn't re-render hundreds of times per drag.
 *
 * Matches the pattern blueprint3d uses: validate on drop, not during drag.
 */

"use client";

import { useCallback, useMemo, useRef } from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import type { PlacedPiece, RoomShell } from "@/lib/director/rd-native-schema";
import { useDirectorSceneStore } from "@/lib/store/director-scene-store";

type Props = {
  piece: PlacedPiece;
  room: RoomShell;
};

export function DragController({ piece, room }: Props) {
  const updatePiecePosition = useDirectorSceneStore((s) => s.updatePiecePosition);
  const { gl } = useThree();

  // Refs for drag state — outside React so we don't re-render on pointer moves
  const isDraggingRef = useRef(false);
  const dragPlaneRef = useRef<THREE.Plane>(
    new THREE.Plane(new THREE.Vector3(0, 0, 1), -piece.position.z)
  );
  const dragOffsetRef = useRef(new THREE.Vector3());
  const pendingPosRef = useRef<{ x: number; y: number }>({
    x: piece.position.x,
    y: piece.position.y,
  });

  // Keep the drag plane in sync with the piece's z
  dragPlaneRef.current.constant = -piece.position.z;

  // Clamp bounds so the piece's AABB stays inside the room
  const bounds = useMemo(() => {
    const halfLen = piece.dimensions.length / 2;
    const halfWid = piece.dimensions.width / 2;
    return {
      minX: halfLen,
      maxX: room.width_m - halfLen,
      minY: halfWid,
      maxY: room.depth_m - halfWid,
    };
  }, [
    piece.dimensions.length,
    piece.dimensions.width,
    room.width_m,
    room.depth_m,
  ]);

  const clamp = useCallback(
    (x: number, y: number) => ({
      x: Math.min(Math.max(x, bounds.minX), bounds.maxX),
      y: Math.min(Math.max(y, bounds.minY), bounds.maxY),
    }),
    [bounds]
  );

  const onPointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      isDraggingRef.current = true;
      pendingPosRef.current = { x: piece.position.x, y: piece.position.y };

      // Compute grab offset: where on the piece did the pointer hit, vs its center?
      const hit = new THREE.Vector3();
      e.ray.intersectPlane(dragPlaneRef.current, hit);
      dragOffsetRef.current.set(
        hit.x - piece.position.x,
        hit.y - piece.position.y,
        0
      );

      gl.domElement.style.cursor = "grabbing";
      (e.target as HTMLElement)?.setPointerCapture?.(e.pointerId);
    },
    [piece.position.x, piece.position.y, gl]
  );

  const onPointerMove = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!isDraggingRef.current) return;
      e.stopPropagation();

      const hit = new THREE.Vector3();
      const ok = e.ray.intersectPlane(dragPlaneRef.current, hit);
      if (!ok) return;

      const rawX = hit.x - dragOffsetRef.current.x;
      const rawY = hit.y - dragOffsetRef.current.y;
      const { x, y } = clamp(rawX, rawY);
      pendingPosRef.current = { x, y };

      // Move the group imperatively — no React re-render needed
      const parent = (e.object.parent as THREE.Group) ?? null;
      if (parent) {
        parent.position.set(x, y, piece.position.z);
      }
    },
    [clamp, piece.position.z]
  );

  const onPointerUp = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      e.stopPropagation();
      gl.domElement.style.cursor = "";
      (e.target as HTMLElement)?.releasePointerCapture?.(e.pointerId);

      // Commit to store (this IS a React re-render)
      const { x, y } = pendingPosRef.current;
      if (x !== piece.position.x || y !== piece.position.y) {
        updatePiecePosition(piece.id, x, y);
      }
    },
    [gl, piece.id, piece.position.x, piece.position.y, updatePiecePosition]
  );

  // Invisible grab handle centered on the piece at knee height.
  // Sized to the piece footprint so wide pieces catch wide pointers.
  return (
    <mesh
      position={[0, 0, piece.dimensions.height / 2]}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerOver={() => {
        if (!isDraggingRef.current) {
          gl.domElement.style.cursor = "grab";
        }
      }}
      onPointerOut={() => {
        if (!isDraggingRef.current) {
          gl.domElement.style.cursor = "";
        }
      }}
    >
      <boxGeometry
        args={[
          piece.dimensions.length,
          piece.dimensions.width,
          piece.dimensions.height,
        ]}
      />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}
