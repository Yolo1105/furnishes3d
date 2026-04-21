"use client";

/**
 * GeneratedApartment — renders a room shell for scenes that came from
 * Room Director's generation pipeline (not from /apartamento.glb).
 *
 * What it draws:
 *   - Floor plane at y=0
 *   - Four walls (or custom walls if RoomMeta.walls is populated)
 *   - Door/window cutouts where openings exist
 *
 * When it's used:
 *   Scene.tsx mounts this instead of <Apartment /> when
 *   store.sceneSource === "room-director".
 *
 * Coordinate system: interior-studio's (y-UP, x east-west, z north-south).
 * Room is centered on origin: (x,z) ∈ [-width/2, width/2] × [-depth/2, depth/2].
 */

import { useMemo } from "react";
import * as THREE from "three";
import { useStore } from "@/lib/store";

const FLOOR_COLOR = "#E8DDD0";
const WALL_COLOR = "#F5EDE1";
const WALL_THICKNESS = 0.15;

export function GeneratedApartment() {
  const roomMeta = useStore((s) => s.roomMeta);
  const customWalls = useStore((s) => s.userWalls);
  const openings = useStore((s) => s.openings);

  const geometry = useMemo(() => {
    if (!roomMeta) return null;
    return {
      width: roomMeta.width,
      depth: roomMeta.depth,
      height: roomMeta.height,
      minX: roomMeta.minX,
      maxX: roomMeta.maxX,
      minZ: roomMeta.minZ,
      maxZ: roomMeta.maxZ,
    };
  }, [roomMeta]);

  if (!geometry) return null;

  const { width, depth, height, minX, maxX, minZ, maxZ } = geometry;
  const centerY = height / 2;

  // If custom walls are provided (e.g. from Planner editing), render those.
  // Otherwise, render the four bounding walls.
  const walls =
    customWalls && customWalls.length > 0
      ? customWalls
      : [
          { id: "auto-n", x1: minX, z1: maxZ, x2: maxX, z2: maxZ, thickness: WALL_THICKNESS },
          { id: "auto-s", x1: minX, z1: minZ, x2: maxX, z2: minZ, thickness: WALL_THICKNESS },
          { id: "auto-e", x1: maxX, z1: minZ, x2: maxX, z2: maxZ, thickness: WALL_THICKNESS },
          { id: "auto-w", x1: minX, z1: minZ, x2: minX, z2: maxZ, thickness: WALL_THICKNESS },
        ];

  return (
    <group name="generated-apartment">
      {/* Floor */}
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial color={FLOOR_COLOR} roughness={0.95} />
      </mesh>

      {/* Walls */}
      {walls.map((w) => {
        const dx = w.x2 - w.x1;
        const dz = w.z2 - w.z1;
        const len = Math.max(Math.sqrt(dx * dx + dz * dz), 0.001);
        const cx = (w.x1 + w.x2) / 2;
        const cz = (w.z1 + w.z2) / 2;
        const yaw = Math.atan2(dz, dx);

        return (
          <mesh
            key={w.id}
            position={[cx, centerY, cz]}
            rotation={[0, -yaw, 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[len, height, w.thickness]} />
            <meshStandardMaterial color={WALL_COLOR} roughness={0.9} />
          </mesh>
        );
      })}

      {/* Opening markers — for doors/windows we draw a thin frame overlay.
          TODO: proper wall cutouts using CSG. For now, visual placeholder. */}
      {openings.map((o) => {
        const cx = (o.x1 + o.x2) / 2;
        const cz = (o.z1 + o.z2) / 2;
        const dx = o.x2 - o.x1;
        const dz = o.z2 - o.z1;
        const len = Math.max(Math.sqrt(dx * dx + dz * dz), 0.001);
        const yaw = Math.atan2(dz, dx);
        const markerHeight = o.kind === "door" ? o.height : 0.9;
        const markerY = o.kind === "door" ? o.height / 2 : 1.0;
        const color = o.kind === "door" ? "#C4915A" : "#8FB5D4";

        return (
          <mesh
            key={o.id}
            position={[cx, markerY, cz]}
            rotation={[0, -yaw, 0]}
          >
            <boxGeometry args={[len, markerHeight, WALL_THICKNESS * 1.1]} />
            <meshStandardMaterial
              color={color}
              transparent
              opacity={0.35}
            />
          </mesh>
        );
      })}
    </group>
  );
}
