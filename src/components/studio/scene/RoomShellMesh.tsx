/**
 * RoomShell — procedural walls, floor, ceiling, and lighting.
 *
 * Takes a RoomShell + StyleBible and produces a complete container
 * for placed pieces to live in.
 *
 * Design choices:
 *   - Walls are MeshStandardMaterial with palette.walls tint.
 *   - Floor is textured if a floor_tint is provided (fallback: plain color).
 *   - Lighting preset drives both ambient and directional intensity.
 *   - No skybox — outside-the-room darkness keeps focus on the interior.
 *   - ContactShadows under pieces live in SceneViewer, not here.
 */

"use client";

import type { RoomShell, StyleBible } from "@/lib/director/rd-native-schema";
import { useMemo } from "react";
import * as THREE from "three";
import {
  getProceduralTexture,
  pickFloorTexture,
  pickWallTexture,
} from "@/lib/three/procedural-textures";

type Props = {
  room: RoomShell;
  style: StyleBible;
};

export function RoomShellMesh({ room, style }: Props) {
  const wallColor = style.palette.walls;
  const floorColor = style.palette.floor_tint ?? "#c8b79a";

  // Procedural PBR-ish textures. We generate one texture per surface
  // kind, tinted by the style bible's palette, so different rooms
  // get different materials without any PNG downloads.
  const floorTexture = useMemo(() => {
    if (typeof document === "undefined") return null; // SSR guard
    try {
      return getProceduralTexture(pickFloorTexture(style.name), {
        tintHex: floorColor,
        repeat: Math.max(2, Math.round(Math.max(room.width_m, room.depth_m))),
      });
    } catch {
      return null;
    }
  }, [style.name, floorColor, room.width_m, room.depth_m]);

  const wallTexture = useMemo(() => {
    if (typeof document === "undefined") return null;
    try {
      return getProceduralTexture(pickWallTexture(style.name), {
        tintHex: wallColor,
        repeat: 3,
      });
    } catch {
      return null;
    }
  }, [style.name, wallColor]);

  // Lighting intensities per preset — tuned by eye for believable indoor feel
  const lightingConfig = useMemo(() => {
    switch (style.lighting) {
      case "warm-soft":
        return {
          ambientColor: "#ffe8c4",
          ambientIntensity: 0.4,
          keyColor: "#ffd9a8",
          keyIntensity: 1.2,
          fillIntensity: 0.3,
        };
      case "cool-bright":
        return {
          ambientColor: "#e8f0ff",
          ambientIntensity: 0.5,
          keyColor: "#ffffff",
          keyIntensity: 1.5,
          fillIntensity: 0.5,
        };
      case "dramatic":
        return {
          ambientColor: "#1a1a22",
          ambientIntensity: 0.15,
          keyColor: "#fff4dc",
          keyIntensity: 2.0,
          fillIntensity: 0.1,
        };
      case "neutral":
      default:
        return {
          ambientColor: "#ffffff",
          ambientIntensity: 0.45,
          keyColor: "#ffffff",
          keyIntensity: 1.0,
          fillIntensity: 0.4,
        };
    }
  }, [style.lighting]);

  // Wall positions — room centered at (width/2, depth/2, 0)
  const cx = room.width_m / 2;
  const cy = room.depth_m / 2;
  const wallT = 0.1; // wall thickness

  return (
    <group>
      {/* === Lighting === */}
      <ambientLight
        color={lightingConfig.ambientColor}
        intensity={lightingConfig.ambientIntensity}
      />
      <directionalLight
        color={lightingConfig.keyColor}
        intensity={lightingConfig.keyIntensity}
        position={[cx + 2, cy + 3, room.height_m * 1.5]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-room.width_m}
        shadow-camera-right={room.width_m}
        shadow-camera-top={room.depth_m}
        shadow-camera-bottom={-room.depth_m}
        shadow-camera-near={0.1}
        shadow-camera-far={room.height_m * 4}
      />
      <directionalLight
        color="#fff"
        intensity={lightingConfig.fillIntensity}
        position={[cx - 2, cy - 3, room.height_m]}
      />

      {/* === Floor === */}
      <mesh
        position={[cx, cy, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[room.width_m, room.depth_m]} />
        <meshStandardMaterial
          color={floorColor}
          map={floorTexture ?? undefined}
          roughness={0.8}
          metalness={0.05}
        />
      </mesh>

      {/* === Ceiling (subtle) === */}
      <mesh
        position={[cx, cy, room.height_m]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[room.width_m, room.depth_m]} />
        <meshStandardMaterial
          color={wallColor}
          roughness={0.95}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* === Walls === */}
      {/* South wall (y = 0) */}
      <mesh
        position={[cx, -wallT / 2, room.height_m / 2]}
        receiveShadow
      >
        <boxGeometry args={[room.width_m, wallT, room.height_m]} />
        <meshStandardMaterial color={wallColor} map={wallTexture ?? undefined} roughness={0.9} />
      </mesh>

      {/* North wall (y = depth) — back wall from default camera */}
      <mesh
        position={[cx, room.depth_m + wallT / 2, room.height_m / 2]}
        receiveShadow
      >
        <boxGeometry args={[room.width_m, wallT, room.height_m]} />
        <meshStandardMaterial color={wallColor} map={wallTexture ?? undefined} roughness={0.9} />
      </mesh>

      {/* West wall (x = 0) */}
      <mesh
        position={[-wallT / 2, cy, room.height_m / 2]}
        receiveShadow
      >
        <boxGeometry args={[wallT, room.depth_m, room.height_m]} />
        <meshStandardMaterial color={wallColor} map={wallTexture ?? undefined} roughness={0.9} />
      </mesh>

      {/* East wall (x = width) */}
      <mesh
        position={[room.width_m + wallT / 2, cy, room.height_m / 2]}
        receiveShadow
      >
        <boxGeometry args={[wallT, room.depth_m, room.height_m]} />
        <meshStandardMaterial color={wallColor} map={wallTexture ?? undefined} roughness={0.9} />
      </mesh>
    </group>
  );
}
